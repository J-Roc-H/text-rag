'use strict';
// 제련·별의 조각 공격력은 배율과 방어를 거치지 않고 방어를 뺀 뒤에 더한다(rAthena e985006 pre-re battle_calc_attack_post_defense). (2027-01-02)
// 방치 정산의 가상 시계에서도 몬스터와 내 상태이상 시간이 흐른다.
const assert = require('assert'), fs = require('fs'), { html, extractFunction, runCalcStats, makeDB, elementMatrix } = require('./_item-effect-harness');
const src = fs.readFileSync('source/item-effects.js', 'utf8');
const F = new Function(src + '\nreturn { rolledAttack, skillAttack, noMastery, pierced, afterDefAtk, plainPhysicalDamage, physicalCardDamage, normalWeaponDamage, grandCrossPower, CARD_SPELLS };')();
const mob = o => ({ name: '적', race: '무형', size: '중형', element: '무속성', elementLv: 1, def: 0, softDef: 0, currentHp: 1e9, statusEffects: {}, ...o });
const wear = (lv, refine, over, item) => runCalcStats(makeDB({ 검: { type: '무기', atk: 100, weaponLv: lv, wType: '단검', def: 0, ...item } }), { player: { name: 't', job: '소드맨', baseLv: 60, jobLv: 1, hp: 100, maxHp: 100, sp: 10, maxSp: 10,
  str: 50, agi: 40, vit: 10, int: 10, dex: 40, luk: 10, skills: {}, inventory: {}, equip: { 무기: (refine ? '+' + refine + ' ' : '') + '검' }, statusEffects: {}, ...over } });

// 제련표(db/pre-re/refine.yml): 1단계당 2·3·5·7, 안전 제련을 넘기면 최대 3·5·8·13씩 커지는 난수
for (const [lv, per, safe, step] of [[1, 2, 7, 3], [2, 3, 6, 5], [3, 5, 5, 8], [4, 7, 4, 13]]) for (let r = 0; r <= 10; r++) {
  const s = wear(lv, r); assert.deepStrictEqual([s.refineBonus, s.overRefine], [per * r, Math.max(0, r - safe) * step], lv + '레벨 +' + r);
  assert.strictEqual(s.weaponAtk - wear(lv, 0).weaponAtk, per * r, '공격력 표시에는 그대로 들어간다');
}
assert.strictEqual(wear(4, 10, { statusEffects: { curse: { turns: 9 } } }).refineBonus, 70, '저주는 제련을 깎지 않는다');

const DB = { elementMatrix, sizeMatrix: { 단검: { 중형: 50 } } }, p = { weaponType: '단검', weaponElement: '무속성', skills: {}, statusEffects: {} };
const base = { baseAtk: 100, weaponAtk: 100, weaponPower: 100, weaponMin: 100 }, ref = { ...base, weaponAtk: 170, refineBonus: 70 };
const hit = (s, m, crit) => F.normalWeaponDamage(p, s, mob(m), {}, DB, !!crit).tot;
// 크기·방어·스킬 배율과 무관하게 70, 속성과 카드는 받는다
for (const d of [0, 50, 90]) { assert.strictEqual(hit(ref, { def: d }) - hit(base, { def: d }), 70, '방어 ' + d); assert.strictEqual(hit(ref, { def: d }, true) - hit(base, { def: d }, true), 70, '치명타 ' + d); }
for (const k of [1, 5, 10]) assert.strictEqual(F.physicalCardDamage(F.skillAttack(p, ref, mob(), DB) * k, mob({ def: 50 }), ref, 0, 50, true) - F.physicalCardDamage(F.skillAttack(p, base, mob(), DB) * k, mob({ def: 50 }), base, 0, 50, true), 70, '스킬 배율 ' + k);
assert.strictEqual(hit({ ...ref, cardRaceAtk: { 무형: 20 } }) - hit({ ...base, cardRaceAtk: { 무형: 20 } }), 84);
// 음수가 된 피해부터 메우고 최소 1, 수련과 별의 조각은 그 뒤
assert.strictEqual(hit(ref, { softDef: 200 }), 20, '150-200+70'); assert.strictEqual(hit(ref, { softDef: 900 }), 1);
assert.strictEqual(hit({ ...ref, weaponAtk: 210, starAtk: 40, mastery: { atk: 5, demon: 0, beast: 0 } }, { softDef: 900 }), 46);
// 방어 비례 피해(아이스 픽)에도 더한다
{ const c = { itemEffects: { combat: { defRatioAttack: true } } }; assert.strictEqual(hit({ ...ref, ...c }, { def: 50 }) - hit({ ...base, ...c }, { def: 50 }), 70); }
// 치명타 피해 %는 제련을 더하기 전에 곱하고, 치명타는 몬스터가 방어를 90으로 올려도 방어를 무시한다
{ const c = { itemEffects: { combat: { critDmgPct: 50 } } }; assert.strictEqual(hit({ ...ref, ...c }, {}, true), 150 * 1.5 + 70); }
{ const keep = mob({ def: 10 }), plain = F.normalWeaponDamage(p, ref, mob(), {}, DB, true).tot; keep._clock = 0; keep._buffs = { mobKeep: { until: 1e9 } };
  assert.strictEqual(F.plainPhysicalDamage(150, keep, F.pierced(ref), 50, 90, false), plain); }
// 난수 추가 피해: 1~최댓값, 배율과 방어를 받는다. 예상치는 중간값
{ const o = { ...base, overRefine: 52 }, at = r => F.rolledAttack(o, {}, 1, false, r && (() => r)) - F.rolledAttack(base, {}, 1, false, r && (() => r)); assert.deepStrictEqual([at(1e-9), at(1 - 1e-9), at()], [1, 52, 26]); }
// 받지 않는 스킬: 쉴드 부메랑·쉴드 체인·침투경·아수라(noMastery), 애시드 테러·어스퀘이크(따로 계산)
assert.strictEqual(F.physicalCardDamage(100, mob(), F.noMastery({ ...ref, starAtk: 40 }), 0, 0, false), 100);
{ const q = s => { const m = mob(); F.CARD_SPELLS['어스퀘이크'](p, s, m, 1, DB); return 1e9 - m.currentHp; }; assert.strictEqual(q(ref), q(base)); }
{ const d = { hard: 50, soft: 0 }, o = { matk: 0 }, g = s => F.grandCrossPower(p, { ...s, ...o }, mob(), 0, d, { hard: 0, soft: 0 }, DB); assert.strictEqual(g(ref) - g(base), 70, '그랜드 크로스'); }

// ── 방치 정산 ──
{ const real = Date.now, G = { player: { hp: 100, maxHp: 100, sp: 1, maxSp: 1 }, battles: [{}], autoHunt: true }, seen = {};
  const api = new Function('G', 'DB', 'log', 'huntTickOuter', src + '\nlet huntTick;\n' + extractFunction(html, 'function runHeadlessTicks(nTicks, tickMs, summary, huntMap){') +
    '\nconst getMap=()=>({monsters:[1]}), companionGatherSpot=()=>null, gainBaseExp=()=>{}, gainJobExp=()=>{}, jobExpGained=()=>0;\nreturn { run:(f,...a)=>{ huntTick=f; runHeadlessTicks(...a); }, applyMobStatus, tickMobStatus, applyPlayerStatus, tickPlayerBad };')(G, { playerStatus: {} }, () => {});
  const sum = { kills: 0, exp: 0, zeny: 0, jexp: 0 };
  for (const step of [200, 730, 2000]) { const m = mob({ lv: 50, hp: 1000, currentHp: 1000, vit: 0, int: 0, luk: 0 }); let t0, ended = null, n = 0;
    m._seAt = real() + 5000; // 정산 전에 실제 시각으로 찍힌 값이 남아 있어도
    api.run(() => { const now = Date.now(); if (!n++) { t0 = now; api.applyMobStatus(m, 'silence', { srcLv: 50, secs: 20 }); } api.tickMobStatus(m, () => {}); if (ended === null && !(m.statusEffects.silence > 0)) ended = now - t0; }, Math.ceil(60000 / step), step, sum, 'x');
    assert.ok(ended >= 20000 && ended < 20000 + step + 1000, step + 'ms 틱에서 20초 침묵이 ' + ended + 'ms에 끝남'); }
  assert.strictEqual(Date.now, real); }
console.log('OK - 제련 공격력 적용 순서와 방치 정산의 상태이상 시간');
