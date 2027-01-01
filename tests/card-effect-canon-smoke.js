'use strict';
// 원작 대조로 연결한 카드 효과가 실제로 작동하는지 검증한다(소스 함수 그대로 실행).
const assert = require('assert');
const h = require('./_item-effect-harness');
const { runCalcStats, makePlayer, makeDB, items, makeCardApi, makeTriggerItemEffects, runNormalAttackFormula } = h;
const api = makeCardApi();
const cards = Object.keys(items).filter(k => items[k].type === '카드');
const DB = makeDB(items);
const log = () => {};
const seq = a => { let i = 0; return () => a[Math.min(i++, a.length - 1)]; };
function stats(card, over, refine) {
  const p = Object.assign(makePlayer('테스트무기 [1] <' + card.replace(/ 카드$/, '') + '>'), { hp: 100, maxHp: 1000, sp: 10, maxSp: 100 }, over || {});
  if (refine) p.equip.무기 = '+' + refine + ' ' + p.equip.무기;
  return { p, s: runCalcStats(DB, { player: p }) };
}
const base = stats('__없음').s;
const mob = o => Object.assign({ name: '표적', race: '동물', element: '무속성', size: '중형', lv: 1, hp: 1000, currentHp: 1000, def: 0, softDef: 0, range: 1 }, o);

// 1. 전 카드: 계산이 깨지지 않고 NaN이 없다
cards.forEach(k => {
  const { s } = stats(k);
  Object.entries(s).forEach(([x, v]) => assert.ok(typeof v !== 'number' || !Number.isNaN(v), k + ' ' + x + ' NaN'));
});
console.log('OK - 카드', cards.length, '장 장착 계산 이상 없음');

// 2. 조건: 제련도·직업·순수 능력치
assert.strictEqual(stats('캐럿 카드', {}, 9).s.maxSp - stats('캐럿 카드', {}, 8).s.maxSp >= 150, true, '제련 9에서 Max SP +150');
assert.strictEqual(api.isCardConditionMet({ jobLine: ['검사'] }, { job: '로드나이트' }, 0), true);
assert.strictEqual(api.isCardConditionMet({ jobLine: ['검사'] }, { job: '위저드' }, 0), false);
assert.strictEqual(api.isCardConditionMet({ 모르는조건: 1 }, {}, 0), false, '모르는 조건은 켜지 않음');
assert.ok(stats('거대 위스퍼 카드', { luk: 80 }).s.crit - stats('__없음', { luk: 80 }).s.crit === 3, 'LUK 80 이상 크리티컬 +3');
console.log('OK - 조건부 효과(제련·직업·능력치)');

// 3. 공격 쪽
const mulOf = (c, m) => api.applyOutgoingRaceElemSizeBossAtk(1, mob(m), stats(c).s);
assert.ok(Math.abs(mulOf('카호 카드', { element: '지속성' }) - 1.2) < 1e-9);
assert.ok(Math.abs(mulOf('묘괴 카드', { element: '유령속성' }) - 1.2) < 1e-9, '유령속성 표기 몬스터에게도 적용');
assert.strictEqual(mulOf('묘괴 카드', { element: '화속성' }), 1);
assert.ok(Math.abs(mulOf('마이너 우로스 카드', { size: '대형' }) - 1.15) < 1e-9);
// 종류가 다르면 곱하고, 같은 종류(보스형 + 모든 몬스터)는 더한다
{ const s = { cardRaceAtk: { 인간형: 20 }, cardElemAtk: { 화속성: 20 }, cardSizeAtk: { 중형: 15 }, cardBossAtk: 25, isRangedWeapon: true, itemEffects: { combat: { groupAtk: { 오크: 30 }, mobAtk: { 오크로드: 30 }, physicalDamagePct: 5, rangedAtkPct: 10 } } };
  const f = m => api.applyOutgoingRaceElemSizeBossAtk(1, mob({ race: '무형', size: '소형', element: '수속성', ...m }), s), eq = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, a + ' ≠ ' + b);
  eq(f({}), 1.05 * 1.1); eq(f({ race: '인간형', size: '중형' }), 1.2 * 1.15 * 1.05 * 1.1); eq(f({ bossType: '보스형' }), 1.3 * 1.1);
  eq(f({ race: '인간형', size: '중형', element: '화속성', bossType: '보스형', group: '오크', name: '오크로드' }), 1.2 * 1.2 * 1.15 * 1.3 * 1.3 * 1.3 * 1.1); }
const jack = stats('에레메스 가일 카드').s;
assert.strictEqual(api.getCardCritBonus(mob({ race: '인간형' }), jack), 10);
assert.strictEqual(api.getCardCritBonus(mob(), jack), 0);
{
  const t = mob({ currentHp: 900 });
  const s = stats('__x 카드').s; s.itemEffects.skill.skillDmg = { '네이팜 비트': 20 };
  api.applyCardSkillBonus('네이팜 비트', { damageType: 'magic' }, [[t, 1000]], s, log);
  assert.strictEqual(t.currentHp, 880, '스킬 피해 100의 20% 추가');
  api.applyCardSkillBonus('배쉬', { damageType: 'physical' }, [[t, 1000]], s, log);
  assert.strictEqual(t.currentHp, 880, '다른 스킬에는 적용 안 됨');
}
console.log('OK - 속성·크기·종족 크리·스킬 피해');

// 4. 공격 시 발동: 세비지 베베(예전에는 자료 모양 때문에 작동하지 않던 카드)
{
  const { p, s } = stats('세비지 베베 카드'); const t = mob();
  assert.strictEqual(s.itemEffects.events.onHit.length, 1);
  assert.strictEqual(s.itemEffects.events.onHit[0].se, 'stun');
  makeTriggerItemEffects()('onHit', { player: p, target: t, stats: s, DB, damage: 10, log, random: () => 0 }, s.itemEffects.events.onHit);
  assert.ok(t.statusEffects && t.statusEffects.stun > 0, '스턴 부여');
}
console.log('OK - 공격 시 상태이상');

// 5. 방어 쪽
const inc = (c, ctx) => api.applyIncomingItemReduction(1000, Object.assign({ kind: 'physical', element: '무속성', elementMatrix: DB.elementMatrix, attackerRace: '동물', attackerSize: '중형', ranged: false, boss: false }, ctx), stats(c).s);
assert.strictEqual(Math.round(inc('오우거투스 카드', {})), 750);
assert.strictEqual(Math.round(inc('오우거투스 카드', { attackerSize: '대형' })), 1000);
assert.strictEqual(Math.round(inc('소드피쉬 카드', { element: '화속성' })), DB.elementMatrix[1]['화속성']['수속성'] * 10, '갑옷 속성은 속성표를 따름');
{
  const s = stats('__x 카드').s; s.cardMagicImmune = true;
  assert.strictEqual(api.resolveCardMagicDefense(500, mob(), s, log), 0);
}
{
  const { p, s } = stats('하이 오크 카드'); const m = mob();
  api.triggerCardHurt(p, s, m, DB, log, 200, 'physical', () => 0.99);
  assert.strictEqual(m.currentHp, 990, '근접 5% 반사');
  api.triggerCardHurt(p, s, mob({ range: 9 }), DB, log, 200, 'physical', () => 0.99);
  const far = mob({ range: 9 }); api.triggerCardHurt(p, s, far, DB, log, 200, 'physical', () => 0.99);
  assert.strictEqual(far.currentHp, 1000, '원거리 공격은 반사 안 함');
}
{
  const { p, s } = stats('다크프레임 카드'); const m = mob();
  api.triggerCardHurt(p, s, m, DB, log, 50, 'physical', () => 0.05); assert.ok(m.statusEffects.stoneCurse > 0);
  const m2 = mob(); api.triggerCardHurt(p, s, m2, DB, log, 50, 'physical', () => 0.07); assert.ok(!m2.statusEffects, '6% 밖이면 미발동');
  p.hp = 0; const m3 = mob(); api.triggerCardHurt(p, s, m3, DB, log, 50, 'physical', () => 0); assert.ok(!m3.statusEffects, '쓰러진 뒤 미발동');
}
console.log('OK - 받는 피해·갑옷 속성·면역·반사·피격 발동');

// 6. 처치: SP 회복·경험치·추가 드롭
{
  const { p, s } = stats('드릴러 카드');
  api.applyCardKillGain(p, mob({ race: '드래곤' }), s, log); assert.strictEqual(p.sp, 15);
  api.applyCardKillGain(p, mob(), s, log); assert.strictEqual(p.sp, 15, '다른 종족은 회복 없음');
}
assert.ok(Math.abs(api.getCardExpMul(mob({ race: '언데드' }), stats('좀비 프리즈너 카드').s) - 1.1) < 1e-9);
{
  const k = cards.find(c => (items[c].killDrop || []).length && !items[c].killDrop[0].race), e = items[k].killDrop[0];
  assert.deepStrictEqual(api.getCardKillDrops(mob(), stats(k).s)[0], [e.item, e.rate]);
}
assert.strictEqual(api.getCardExpMul(mob(), base), 1);
assert.deepStrictEqual(api.getCardKillDrops(mob(), base), []);
console.log('OK - 처치 회복·경험치·추가 드롭');

// 7. 카드가 없으면 난수를 부르지 않는다(기존 확률 흐름 불변)
{
  const boom = () => { throw new Error('난수 호출'); };
  assert.strictEqual(api.resolveCardMagicDefense(100, mob(), base, log, boom), 100);
  api.triggerCardHurt(makePlayer(''), base, mob(), DB, log, 10, 'physical', boom);
}
console.log('ALL TESTS PASS - card-effect-canon-smoke');
