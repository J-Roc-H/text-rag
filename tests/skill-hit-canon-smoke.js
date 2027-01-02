'use strict';
// 물리 스킬도 원작(rAthena pre-re is_attack_hitting)처럼 빗나간다: 80 + HIT - FLEE에 스킬·무기 연구 보너스를 곱한다 (2027-01-01)
const assert = require('assert'), fs = require('fs'), { html } = require('./_item-effect-harness');
const src = fs.readFileSync('source/item-effects.js', 'utf8');
const DB = { elementMatrix: JSON.parse(html.match(/id="db-element"[^>]*>([\s\S]*?)<\/script>/)[1]), items: { 방패: { weight: 10 } } }, G = { battles: [] };
const F = new Function('G', 'DB', 'log', 'parseItem', 'renderMonsters', 'evaluateMonsterAi', src + '\nreturn { splashVenom, counterStrike, physicalHitRate, weaponRates, CARD_SPELLS, make: code => eval("(" + code + ")") };')(G, DB, () => {}, k => ({ base: DB.items[k], refine: 0 }), () => {}, () => ({ canMove: true }));
function make(name) {
  if (name === '베넘 스플래셔') return { effect: (p, s, t, lv) => F.splashVenom(p, s, t, lv, DB, () => {}) }; // 피해는 터질 때 난다
  if (name === '오토 카운터') return { effect: (p, s, t, lv) => F.counterStrike({ stance: { lv } }, p, s, t, DB, () => {}) }; // 피해는 되받아칠 때 난다
  const at = html.indexOf('"' + name + '":{ rank:'); assert(at >= 0, name);
  for (let e = html.indexOf('}}', at); ; e = html.indexOf('}}', e + 1)) { try { return F.make(html.slice(html.indexOf('{', at), e + 2)); } catch (err) { if (!(err instanceof SyntaxError)) throw err; } }
}
const mob = o => ({ distance: 1, name: '적', element: '무속성', elementLv: 1, race: '무형', size: '중형', def: 0, softDef: 0, vit: 0, int: 0, luk: 0, agi: 0, flee: 150, lv: 50, maxHp: 1e9, currentHp: 1e9, statusEffects: {}, ...o });
const real = Math.random, stat = { hit: 100, crit: -99, baseAtk: 100, weaponAtk: 0, matk: 100, int: 10, dex: 50, luk: 0, itemEffects: null };
// 명중 주사위가 r일 때 맞는 적 수와 결과
function cast(name, lv, r, { st = {}, pl = {}, mobs = [mob()] } = {}) {
  G.battles = mobs.slice(); Math.random = () => r; let res;
  const p = { baseLv: 50, hp: 1000, maxHp: 1000, sp: 999, zeny: 1e6, inventory: {}, weaponElement: '무속성', equip: { 방패: '방패' }, skills: {}, statusEffects: { spiritSphere: 5, hiding: {} }, ...pl };
  try { res = make(name).effect(p, { ...stat, ...st }, mobs[0], lv); } finally { Math.random = real; }
  return { n: mobs.filter(m => m.currentHp < 1e9).length, res, p, mobs };
}
const all = [...html.matchAll(/^ *,?\s*"([^"\n]+)":\s*\{ rank:\d[^\n]*?damageType:"physical"/gm)].map(m => m[1]);
const sure = ['침투경', '아수라 패황권', '백 스탭', '베넘 스플래셔', '오토 카운터', '해머폴']; // 회피 무시(IgnoreFlee)·항상 크리티컬·피해 없음
const bonus = { 배쉬: 45, 피어스: 45, '매그넘 브레이크': 60, '쉴드 체인': 50 }; // 기본 30%(80+100-150)에 레벨 10 보너스
for (const n of all.filter(n => !sure.includes(n))) {
  const rate = (bonus[n] || 30) / 100;
  assert.strictEqual(cast(n, 10, rate - 0.005).n, 1, `${n} ${rate} 미만이면 맞는다`);
  const miss = cast(n, 10, rate + 0.005); assert.strictEqual(miss.n, 0, `${n} ${rate} 이상이면 빗나간다`); assert.strictEqual(miss.res.type, 'miss', n);
  assert.deepStrictEqual(Object.keys(miss.mobs[0].statusEffects), [], n + ' 빗나가면 상태이상도 없다'); assert.ok(miss.mobs[0].provoked, n + ' 빗나가도 반격한다');
  assert.strictEqual(cast(n, 10, 0.99, { mobs: [mob({ statusEffects: { stun: 5 } })] }).n, 1, n + ' 기절한 적은 피하지 못한다');
}
for (const n of sure.filter(n => n !== '해머폴').concat('애시드 테러')) assert.strictEqual(cast(n, 5, 0.99).n, 1, n + '는 회피를 무시한다');
assert.strictEqual(cast('소닉 블로우', 10, 0.445, { pl: { skills: { '소닉 가속': 1 } } }).n, 1); assert.strictEqual(cast('소닉 블로우', 10, 0.455, { pl: { skills: { '소닉 가속': 1 } } }).n, 0);
// 무기 연구 10: 최종 명중률 ×1.2, 평타에도
assert.strictEqual(cast('매머나이트', 10, 0.355, { st: { researchHitPct: 20 } }).n, 1); assert.strictEqual(cast('매머나이트', 10, 0.365, { st: { researchHitPct: 20 } }).n, 0);
assert.strictEqual(F.weaponRates({ ...stat, researchHitPct: 20 }, mob()).hit, 36); assert.strictEqual(F.physicalHitRate(100, 150, 50, 20), 54); assert.strictEqual(F.physicalHitRate(0, 500, 50), 5); assert.strictEqual(F.physicalHitRate(200, 100, 50), 100);
// 범위 스킬은 적마다 따로 굴린다
{ const r = cast('볼링 배쉬', 10, 0.5, { mobs: [mob(), mob({ flee: 100 }), mob()] }); assert.strictEqual(r.n, 1); assert.match(r.res.msg, /빗나감 2마리/); }
// 빗나가도 비용은 나가고, 그림투스는 계속 숨어 있고, 인티미데이트는 적이 남는다
assert.strictEqual(cast('매머나이트', 10, 0.9).p.zeny, 1e6 - 1000); assert.ok(cast('그림투스', 5, 0.9).p.statusEffects.hiding); cast('인티미데이트', 5, 0.9); assert.strictEqual(G.battles.length, 1);
// 장비가 자동으로 쓰는 물리 스킬
for (const n of ['치명적인 상처', '펄스 스트라이크', '스프레드 어택', '조인트 비트']) for (const [r, want] of [[0.29, true], [0.31, false]]) {
  const m = mob(); G.battles = [m]; Math.random = () => r; try { F.CARD_SPELLS[n]({ baseLv: 50, skills: {}, statusEffects: {}, weaponElement: '무속성' }, stat, m, 3, DB, () => 0); } finally { Math.random = real; }
  assert.strictEqual(m.currentHp < 1e9, want, n); if (!want) assert.deepStrictEqual(Object.keys(m.statusEffects), [], n);
}
// 실제 능력치: 무기 연구는 HIT를 레벨당 2만 올리고, 숨은 보너스는 명중 수치를 올리는 음식 효과(hitPct)와 섞이지 않는다
{
  const H = require('./_item-effect-harness'), db = H.makeDB({ 나이프: { type: '무기', wType: '단검', atk: 17, slots: 0 } });
  const stats = (skills, se) => { const p = H.makePlayer('나이프'); p.skills = skills; p.statusEffects = se; return H.runCalcStats(db, { player: p }); };
  const base = stats({}, {}), learned = stats({ '무기 연구': 10 }, {}), cake = stats({ '무기 연구': 10 }, { noelCake: { turns: 9, v: 3 } });
  assert.strictEqual(learned.hit, base.hit + 20); assert.deepStrictEqual([base.researchHitPct, learned.researchHitPct, cake.researchHitPct], [0, 20, 20]);
  assert.strictEqual(cake.hit, Math.floor((base.hit + 20) * 1.03));
}
console.log('OK - 물리 스킬 명중 판정 원작과 일치');
