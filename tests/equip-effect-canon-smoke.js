'use strict';
// 원작 대조로 연결한 장비 효과와 힐의 성속성 배율이 실제로 작동하는지 검증한다(소스 함수 그대로 실행).
const assert = require('assert'), fs = require('fs');
const h = require('./_item-effect-harness');
const { runCalcStats, makePlayer, makeDB, items } = h;
const src = fs.readFileSync('source/item-effects.js', 'utf8'), html = fs.readFileSync('source/template.html', 'utf8').replace(/\r\n/g, '\n');
const DB = makeDB(items); DB.elementMatrix = JSON.parse(html.match(/id="db-element"[^>]*>([\s\S]*?)<\/script>/)[1]);
const api = new Function(src + '\nreturn { triggerWeaponCardHit, applyCardKillGain, applySelfDrain, statusResistMul, isStatusImmune, getOutgoingDefIgnore, physicalCardDamage, applyOutgoingRaceElemSizeBossAtk, applyIncomingItemReduction, getCardCritBonus, getCardExpMul, healPowerMul, triggerItemEffects, triggerCardHurt };')();
const log = () => {}, ref = JSON.parse(fs.readFileSync('source/reference/rathena-pre-re/equip-scripts.json', 'utf8')).items;
const slotOf = v => ({ 무기: '무기', Accessory: '악세1' }[v.type] || v.type);
function wear(name, refine, over) {
  const p = Object.assign(makePlayer('테스트무기'), { hp: 500, maxHp: 1000, sp: 50, maxSp: 100, lv: 50, statusEffects: {} }, over || {});
  if (name) p.equip[slotOf(items[name])] = (refine ? '+' + refine + ' ' : '') + name;
  return { p, s: runCalcStats(DB, { player: p }) };
}
const mob = o => Object.assign({ name: '표적', race: '동물', element: '무속성', elementLv: 1, size: '중형', lv: 1, hp: 1e6, currentHp: 1e6, def: 50, softDef: 20, vit: 0, luk: 1, int: 0, mdef: 0, range: 1, statusEffects: {} }, o);
const near = (a, b, m) => assert.ok(Math.abs(a - b) < 1e-9, `${m}: ${a} ≠ ${b}`);

// 1. 137종 모두: 계산이 깨지지 않고, 공격력·방어력이 이중으로 더해지지 않는다
Object.keys(ref).forEach(k => {
  const { s } = wear(k);
  Object.entries(s).forEach(([x, v]) => assert.ok(typeof v !== 'number' || !Number.isNaN(v), k + ' ' + x + ' NaN'));
  assert.strictEqual(s.itemEffects.combat.atk, 0, k); assert.strictEqual(s.itemEffects.combat.def, 0, k);
});
console.log('OK - 장비', Object.keys(ref).length, '종 장착 계산 이상 없음');
// 자료에 적힌 효과 필드가 하나도 빠짐없이 집계에 나타나는지(태양검 HP 흡수가 조용히 빠졌던 일의 재발 방지)
{ const as = { hitStatus: 'seProc', hitSpell: 'autoSpell' };
  const skip = new Set('type emoji desc buy sell weight weightSrc slots atk def wType weaponLv reqLv _src _krPending _aegis _stub price jobs notWorking element cond'.split(' '));
  let n = 0;
  Object.keys(ref).forEach(k => { const L = wear(k, 9, { agi: 70 }).s.itemEffects.ledger.filter(e => e.source.includes(k)).map(e => e.key);
    Object.keys(items[k]).filter(f => !skip.has(f)).forEach(f => { n++;
      const want = f === 'refineResist' ? ['statusResist'] : f === 'refineStat' || f === 'statPer' ? Object.keys(items[k][f]) : [as[f] || f];
      want.forEach(w => assert.ok(L.includes(w), `${k}: ${f} 필드가 집계되지 않음`)); }); });
  console.log('OK - 효과 필드', n, '개 모두 집계됨'); }
{ const { p, s } = wear('태양검'); api.triggerItemEffects('onHit', { player: p, target: mob(), stats: s, DB, damage: 1000, log, random: () => 0.99 }, s.itemEffects.events.onHit);
  assert.strictEqual(p.hp, 510, '태양검: 피해의 1%를 항상 흡수'); }

// 2. 무기 속성
[['불의책', '화속성'], ['물의책', '수속성'], ['땅의책', '지속성'], ['바람의책', '풍속성'], ['포이즌나이프', '독속성'], ['간눙가가프', '암속성'], ['치유의지팡이', '성속성'], ['무형검', '염속성'], ['불꽃의 기타', '화속성']]
  .forEach(([k, e]) => assert.strictEqual(wear(k).p.weaponElement, e, k));
console.log('OK - 무기 속성');

// 3. 공격·방어 수치
near(api.applyOutgoingRaceElemSizeBossAtk(1, mob(), wear('오키쉬액스').s), 1.7, '오키쉬액스 전 크기 +70%');
assert.strictEqual(api.getCardCritBonus(mob({ race: '인간형' }), wear('무라사메').s), 10);
near(api.getCardExpMul(mob({ race: '드래곤' }), wear('드래곤킬러').s), 1.1, '드래곤킬러 경험치');
{ const ctx = o => Object.assign({ kind: 'physical', element: '무속성', elementMatrix: DB.elementMatrix, attackerRace: '동물', attackerSize: '중형', ranged: false, boss: false }, o);
  near(api.applyIncomingItemReduction(1000, ctx(), wear('발리의망토').s), 850, '발리의망토 무속성 -15%');
  near(api.applyIncomingItemReduction(1000, ctx({ element: '화속성' }), wear('쉘터레지스턴스').s), 800, '쉘터레지스턴스 모든 속성 -20%');
  near(api.applyIncomingItemReduction(1000, ctx({ element: '암속성' }), wear('본헬름').s), 1150, '본헬름 암속성 +15%');
  near(api.applyIncomingItemReduction(1000, ctx({ attackerRace: '드래곤' }), wear('드래곤의숨결').s), 850, '드래곤의숨결'); }
{ const d = k => api.getOutgoingDefIgnore(mob({ race: '드래곤' }), wear(k).s).hardDef, n = k => api.getOutgoingDefIgnore(mob(), wear(k).s).hardDef;
  assert.strictEqual(d('드래곤 슬레이어'), 0); assert.strictEqual(n('드래곤 슬레이어'), 50);
  assert.strictEqual(api.getOutgoingDefIgnore(mob({ isMvp: true }), wear('알슈피스').s).hardDef, 0, '알슈피스는 보스 방어도 무시');
  assert.strictEqual(api.physicalCardDamage(1000, mob({ race: '드래곤' }), wear('드래곤 슬레이어').s, 20, 0, true), 1000, '물리 스킬도 무시');
  assert.strictEqual(api.physicalCardDamage(1000, mob(), wear('드래곤 슬레이어').s, 20, 0, true), 980); }
assert.ok(wear('롯드', 0, { int: 60 }).s.matk > wear('오키쉬소드', 0, { int: 60 }).s.matk, 'MATK +15%');
near(wear('무슬림남자모').s.castReduction - wear().s.castReduction, 0.05, '캐스팅 -5%');
near(wear('오를레앙의제복', 0, { dex: 60 }).s.castReduction - wear(null, 0, { dex: 60 }).s.castReduction, -0.15, '캐스팅 +15%');
near(wear('스프린트반지').s.bragiDelayReduce, -0.05, '후딜레이 +5%');
assert.strictEqual(wear('황야의무법자', 0, { agi: 70 }).s.itemEffects.combat.hit, 7);
assert.strictEqual(wear('황야의무법자', 0, { agi: 70 }).s.itemEffects.combat.aspdRatePct, 5);
assert.strictEqual(wear('블러디 로어', 0, { agi: 70 }).s.itemEffects.combat.flee, -120);
console.log('OK - 피해·방어 무시·캐스팅·능력치 비례');

// 4. 상태 내성: 제련도 반영, 면역은 따로
near(api.statusResistMul('stun', wear('메테오플레이트').s), 0.7, '스턴 내성 30%');
near(api.statusResistMul('stone', wear('마왕의투구', 5).s), 0.7, '석화 내성 20% + 제련 5×2%');
assert.strictEqual(api.statusResistMul('poison', wear('메테오플레이트').s), 1);
assert.ok(api.isStatusImmune('blind', wear('검은눈가리개').s)); near(api.statusResistMul('stun', wear('검은눈가리개').s), 0.98, '검은눈가리개');
console.log('OK - 상태 내성');

// 5. 발동
const onHit = (k, rnd, skill, over, refine) => { const { p, s } = wear(k, refine, over), t = mob(); s.isRangedWeapon = false;
  const D = Object.assign({}, DB, { skills: { '차지 애로우': { effect: () => { t.shot = (t.shot || 0) + 1; return { msg: '' }; } } } });
  api.triggerWeaponCardHit(p, s, t, D, log, true, skill, () => rnd); return { p, s, t }; };
{ const { p, s } = wear('저주받은단검'), t = mob();
  api.triggerItemEffects('onHit', { player: p, target: t, stats: s, DB, damage: 10, log, random: () => 0.3 }, s.itemEffects.events.onHit);
  assert.ok(t.statusEffects.curse > 0, '50% 저주'); }
assert.strictEqual(onHit('네펜데스보우', 0.01, '더블 스트레이핑').t.shot, 1);
assert.strictEqual(onHit('네펜데스보우', 0.03, '더블 스트레이핑').t.shot, undefined, '2% 넘으면 안 나감');
assert.strictEqual(onHit('네펜데스보우', 0.01, '애로우 샤워').t.shot, undefined, '다른 스킬에는 안 나감');
assert.ok(onHit('브라디움돌망치', 0.2, '해머폴', {}, 9).t.statusEffects.stun > 0, '5% + 9×2% = 23%');
assert.ok(!onHit('브라디움돌망치', 0.2, '해머폴', {}, 0).t.statusEffects.stun);
{ const { p } = onHit('루베르', 0.004); assert.strictEqual(p.statusEffects.gearBuff.turns, 15);
  assert.strictEqual(runCalcStats(DB, { player: p }).itemEffects.skill.skillDmg['배쉬'], 20, '강화 중 배쉬 +20%');
  p.equip.무기 = '바이나'; assert.ok(!runCalcStats(DB, { player: p }).itemEffects.combat.physicalDamagePct, '무기를 바꾸면 남의 강화는 안 먹음');
  assert.ok(!onHit('루베르', 0.006).p.statusEffects.gearBuff, '0.5% 넘으면 발동 안 함'); }
console.log('OK - 명중 시·스킬 명중 시·일시 강화');

// 6. 회복·부작용
{ const { p, s } = wear('리큐퍼레이티브아머'); assert.strictEqual(s.hpRegen, 0); assert.strictEqual(s.spRegen, 0);
  s.isRangedWeapon = false; api.applyCardKillGain(p, mob(), s, log, ''); assert.deepStrictEqual([p.hp, p.sp], [560, 56]);
  s.isRangedWeapon = true; api.applyCardKillGain(p, mob(), s, log, ''); assert.deepStrictEqual([p.hp, p.sp], [560, 56], '원거리 물리는 회복 없음');
  api.applyCardKillGain(p, mob(), s, log, 'magic'); assert.deepStrictEqual([p.hp, p.sp], [620, 62]); }
{ const { p, s } = wear('태양검'); for (let i = 0; i < 10; i++) api.applySelfDrain(p, s, i, log); assert.deepStrictEqual([p.hp, p.sp], [500, 35], '10초에 SP 15'); }
{ const { p, s } = wear('라이드워드모자'); for (let i = 0; i < 10; i++) api.applySelfDrain(p, s, i, log); assert.deepStrictEqual([p.hp, p.sp], [480, 50], '10초에 HP 20'); }
near(api.healPowerMul(wear('치유의지팡이', 7).s), 1.1, '제련 7: 힐 +10%(10.5 버림)');
console.log('OK - 처치 회복·자연 회복 정지·부작용');

// 7. 힐·턴 언데드: 성속성 배율
function skill(name) { const at = html.indexOf('"' + name + '":{ rank'); let i = html.indexOf('{', at), d = 0, q = '';
  for (let k = i; ; k++) { const c = html[k]; if (q) { if (c === '\\') k++; else if (c === q) q = ''; continue; }
    if ('"\'`'.includes(c)) { q = c; continue; } if (c === '{') d++; if (c === '}' && --d === 0) return html.slice(i, k + 1); } }
const M = Object.assign(Object.create(Math), { random: () => 0.9999 }); ['floor', 'max', 'min', 'round', 'trunc', 'abs'].forEach(k => { M[k] = Math[k]; });
const cast = (name, lv, power) => { const t = mob({ element: '불사속성', elementLv: lv }), p = { lv: 50, baseLv: 0, vit: 0, luk: 0, hp: 10, maxHp: 9999, statusEffects: {} };
  new Function('DB', 'log', 'Math', src + '\nreturn ' + skill(name) + ';')(DB, log, M).effect(p, { matk: 1000, int: 0, itemEffects: { combat: { healPower: power || 0 } } }, t, 2); return { d: 1e6 - t.currentHp, hp: p.hp }; };
[1, 2, 3, 4].forEach(lv => { const r = DB.elementMatrix[lv]['성속성']['불사속성'] / 100;
  assert.strictEqual(cast('힐', lv).d, Math.floor(1000 * r), '힐 불사 ' + lv + '레벨'); assert.strictEqual(cast('턴 언데드', lv).d, Math.floor(700 * r), '턴 언데드 ' + lv); });
assert.ok(DB.elementMatrix[4]['성속성']['불사속성'] > DB.elementMatrix[1]['성속성']['불사속성']);
assert.strictEqual(cast('힐', 1, 20).d, Math.floor(1200 * DB.elementMatrix[1]['성속성']['불사속성'] / 100));
console.log('OK - 힐·턴 언데드 성속성 배율', [1, 2, 3, 4].map(l => DB.elementMatrix[l]['성속성']['불사속성'] + '%').join('/'));
