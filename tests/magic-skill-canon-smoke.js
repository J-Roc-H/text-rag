'use strict';
// 공격 마법의 배율 · 타수 · 시전 · 대기가 레벨마다 원작(rAthena e985006 pre-re)과 같은지: 실제 스킬 코드를 돌려 본다. (2027-01-02)
const assert = require('assert'), fs = require('fs'), { html } = require('./_item-effect-harness'), elementMatrix = JSON.parse(html.match(/id="db-element"[^>]*>([\s\S]*?)<\/script>/)[1]);
const src = fs.readFileSync('source/item-effects.js', 'utf8'), ref = JSON.parse(fs.readFileSync('source/reference/rathena-pre-re/magic-skill.json', 'utf8')).skills;
const DB = { elementMatrix, items: {}, skills: {} }, G = { battles: [], player: {}, cooldowns: {} };
const M = Object.create(Math, { random: { value: () => roll, configurable: true } });
let roll = 0.999, log = [];
const A = new Function('G', 'DB', 'Math', 'log', 'evaluateMonsterAi', src + '\nreturn { ev: code => eval(code), SPELLS, SECOND_CASTS, skillTiming, spellTargets, spellPace, spellTooSlow, spellHit, autoMagicEffective };')(G, DB, M, x => log.push(x), () => ({ canMove: true }));
const skill = name => { const at = html.indexOf('"' + name + '":{ rank:'); assert(at >= 0, name);
  for (let e = html.indexOf('}}', at); ; e = html.indexOf('}}', e + 1)) { try { return A.ev('(' + html.slice(html.indexOf('{', at), e + 2) + ')'); } catch (x) { assert(e - at < 4000, name + x); } } };
const NEUTRAL = Object.fromEntries(Object.entries(ref).map(([n]) => [n, skill(n)]));
const mob = o => ({ name: '적', distance: 1, element: '무속성', elementLv: 1, race: '무형', size: '중형', mdef: 0, int: 0, vit: 0, luk: 50, lv: 1, hp: 1e9, currentHp: 1e9, statusEffects: {}, ...o });
const S = o => ({ matk: 1000, int: 50, luk: 0, aspdDelay: 800, castReduction: 0, itemEffects: null, ...o });
const P = () => ({ baseLv: 50, hp: 100, maxHp: 100, skills: {}, statusEffects: {} });
const run = (name, lv, mobs, s = S(), p = P()) => { G.battles = [].concat(mobs); G.player = p; const r = NEUTRAL[name].effect(p, s, G.battles[0], lv); return { r, p, dealt: G.battles.map(m => 1e9 - m.currentHp) }; };

// ── 1. 레벨마다 원작과 같은 총 피해 ──
const ticks = (e, i) => e.durationMs && e.intervalMs > 0 && e.durationMs[i] > e.intervalMs ? Math.ceil(e.durationMs[i] / (Math.ceil(e.intervalMs / 100) * 100)) : 1;
const own = { '워터 볼': '물 지형 없음', '화이어 월': '따로', '턴 언데드': '따로', '마그누스 엑소르시스무스': '따로' };
for (const [name, e] of Object.entries(ref)) if (!own[name]) e.pct.forEach((pct, i) => {
  const lv = i + 1, waves = name === '스톰 가스트' ? 10 : ticks(e, i), hits = e.hits[i] < 0 ? 1 : e.hits[i];
  const m = mob(name === '스톰 가스트' ? { bossType: '보스형' } : {}), rate = (elementMatrix[1][A.SPELLS[name].elem].무속성 ?? 100) / 100;
  const want = Math.floor(Math.floor(1000 * pct / 100) * rate) * hits * waves;
  assert.strictEqual(run(name, lv, m).dealt[0], want, name + ' Lv.' + lv);
});
// 마법 방어는 타격마다 뺀다: 10타 × ((1000 × 0.8) - (30 + 20))
assert.strictEqual(run('화이어 볼트', 10, mob({ mdef: 20, int: 30, vit: 40 })).dealt[0], 7500);
assert.strictEqual(run('메테오 스톰', 10, mob({ mdef: 20, int: 30, vit: 40 })).dealt[0], 35 * 750);

// ── 2. 대상과 조건 ──
assert.strictEqual(run('소울 스트라이크', 10, mob({ element: '불사속성' })).dealt[0], Math.floor(1500 * elementMatrix[1].염속성.불사속성 / 100) * 5, '불사속성 +50%');
{ const d = run('네이팜 비트', 10, [mob(), mob(), mob({ distance: 4 })]).dealt; assert.strictEqual(d[0], d[1]); assert.strictEqual(d[2], 0, '1칸 밖'); assert.strictEqual(d[0], run('네이팜 비트', 10, mob({}), S({ matk: 500 })).dealt[0], '둘이 나눈다'); }
assert.deepStrictEqual(run('화이어 볼', 10, [mob(), mob({ distance: 2 }), mob({ distance: 3 }), mob({ distance: 4 })]).dealt, [1700, 1700, 1270, 0], '2칸째는 75%');
// 스톰 가스트: 세 번째에 얼고 멈춘다. 이미 언 적은 맞지 않는다. 불사속성과 보스는 열 번
{ const m = mob(); run('스톰 가스트', 10, m, S()); assert.strictEqual(1e9 - m.currentHp, 15000); assert.strictEqual(m.statusEffects.freeze, 12); run('스톰 가스트', 10, m); assert.strictEqual(1e9 - m.currentHp, 15000); }
assert.strictEqual(run('스톰 가스트', 10, mob({ element: '불사속성' })).dealt[0], Math.floor(5000 * elementMatrix[1].수속성.불사속성 / 100) * 10);
{ const m = mob({ currentHp: 4000, hp: 4000 }); run('스톰 가스트', 10, m); assert.ok(m.currentHp <= 0 && !m.statusEffects.freeze); }
// 상태이상은 운석과 번개 줄기마다 굴린다
{ const m = mob(), seq = [0.9, 0.9, 0.9, 0.1]; Object.defineProperty(M, 'random', { configurable: true, value: () => seq.length ? seq.shift() : 0.9 }); run('메테오 스톰', 10, m); assert.ok(m.statusEffects.stun > 0, '네 번째 운석'); assert.strictEqual(seq.length, 0); Object.defineProperty(M, 'random', { configurable: true, value: () => roll }); }
// 화이어 월 · 마그누스: 펼쳐 두고 시간마다
for (let lv = 1; lv <= 10; lv++) { const { p } = run('화이어 월', lv, mob()); assert.deepStrictEqual(p.statusEffects.fireWall, { turns: ref['화이어 월'].durationMs[lv - 1] / 1000, matk: 500 }); }
{ const tick = new Function('G', 'calcStats', 'log', 'SPELLS', 'spellTargets', 'spellHit', 'DB', 'reflectFieldSpell', html.slice(html.indexOf('function tickMagnus(){'), html.indexOf('// 직업 계보 매핑')) + '\nreturn tickMagnus;')(G, () => S({ matk: 1 }), () => {}, A.SPELLS, A.spellTargets, A.spellHit, DB, A.ev('reflectFieldSpell'));
  for (const lv of [1, 2, 5, 10]) { const mobs = [mob({ race: '악마' }), mob({ element: '불사속성' }), mob({ element: '암속성' })], { p, dealt } = run('마그누스 엑소르시스무스', lv, mobs); assert.ok(dealt[0] === 1300 * lv && dealt[1] > dealt[0] && dealt[2] === 0, '불사속성과 악마형만');
    for (const f = p.statusEffects.magnus; f.turns > 0; f.turns--) if (++f.sec % 3 === 0 && f.turns > 1) tick();
    assert.strictEqual(1e9 - mobs[0].currentHp, 1300 * lv * ticks(ref['마그누스 엑소르시스무스'], lv - 1), '차례 수 Lv.' + lv); }
  assert.ok(html.includes('if(se.magnus&&++se.magnus.sec%3===0&&se.magnus.turns>1) tickMagnus();')); }
// 턴 언데드의 일반 피해는 원작도 마법 방어를 무시한다
assert.ok(ref['턴 언데드'].flags.includes('IgnoreDefense')); { const q = P(); G.battles = [mob({ element: '불사속성', mdef: 90, int: 500, bossType: '보스형' })]; const k = A.ev('elemDmg(DB,"성속성",G.battles[0],200)'); NEUTRAL['턴 언데드'].effect(q, S(), G.battles[0], 10); assert.strictEqual(1e9 - G.battles[0].currentHp, k); }

// ── 3. 시전과 대기 ──
for (const [name, e] of Object.entries(ref)) e.castMs.forEach((cast, i) => { assert.deepStrictEqual(A.skillTiming(name, i + 1, {}), { cast, delay: e.delayMs[i] }, name + ' Lv.' + (i + 1)); assert.ok(!NEUTRAL[name].cooldown, name + ': 고정 재사용 대기는 없다'); });
for (const n of Object.keys(A.SPELLS)) assert.ok(ref[n], n);

// ── 4. 자동 사냥: 훨씬 빠른 마법이 있으면 대마법을 외우지 않는다 ──
{ const weak = mob({ hp: 800, currentHp: 800 }), big = ['메테오 스톰', 10], all = [big, ['화이어 볼트', 10], ['유피텔 썬더', 10]]; G.battles = [weak];
  assert.strictEqual(A.spellTooSlow(...big, all, S(), weak, DB), true); assert.strictEqual(A.spellTooSlow('화이어 볼트', 10, all, S(), weak, DB), false); assert.strictEqual(A.spellTooSlow(...big, [big], S(), weak, DB), false, '그것뿐이면 쓴다');
  const pack = Array.from({ length: 6 }, () => mob()); G.battles = pack; assert.strictEqual(A.spellTooSlow(...big, all, S(), pack[0], DB), false, '무리에게는 쓴다');
  const ice = mob({ statusEffects: { freeze: 10 } }); G.battles = [ice]; assert.strictEqual(A.spellTooSlow('스톰 가스트', 10, [], S(), ice, DB), true, '언 적뿐이면 쓰지 않는다'); assert.strictEqual(A.spellTooSlow('배쉬', 10, all, S(), ice, DB), false); }
console.log('OK - 공격 마법', Object.keys(ref).length, '종 원작과 일치');
