'use strict';
// 원작 대조로 연결한 장비 효과와 힐의 성속성 배율이 실제로 작동하는지 검증한다(소스 함수 그대로 실행).
const assert = require('assert'), fs = require('fs');
const h = require('./_item-effect-harness');
const { runCalcStats, makePlayer, makeDB, items } = h;
const src = fs.readFileSync('source/item-effects.js', 'utf8'), html = fs.readFileSync('source/template.html', 'utf8').replace(/\r\n/g, '\n');
const DB = makeDB(items); DB.elementMatrix = JSON.parse(html.match(/id="db-element"[^>]*>([\s\S]*?)<\/script>/)[1]);
const api = new Function(src + '\nreturn { triggerWeaponCardHit, applyCardKillGain, applySelfDrain, statusResistMul, isStatusImmune, getOutgoingDefIgnore, physicalCardDamage, applyOutgoingRaceElemSizeBossAtk, applyIncomingItemReduction, getCardCritBonus, getCardExpMul, healPowerMul, itemHealMul, evalGearExpr, startGearBuff, gearBuffOn, triggerSkillCardUse, applyMobStatus, triggerItemEffects, triggerCardHurt };')();
const log = () => {}, ref = JSON.parse(fs.readFileSync('source/reference/rathena-pre-re/equip-scripts.json', 'utf8')).items;
const slotOf = v => ({ 무기: '무기', Accessory: '악세1' }[v.type] || v.type);
function wear(name, refine, over) {
  const p = Object.assign(makePlayer('테스트무기'), { hp: 500, maxHp: 1000, sp: 50, maxSp: 100, baseLv: 50, statusEffects: {} }, over || {});
  if (name) p.equip[slotOf(items[name])] = (refine ? '+' + refine + ' ' : '') + name;
  return { p, s: runCalcStats(DB, { player: p }) };
}
const mob = o => Object.assign({ name: '표적', race: '동물', element: '무속성', elementLv: 1, size: '중형', lv: 1, hp: 1e6, currentHp: 1e6, def: 50, softDef: 20, vit: 0, luk: 1, int: 0, mdef: 0, range: 1, statusEffects: {} }, o);
const near = (a, b, m) => assert.ok(Math.abs(a - b) < 1e-9, `${m}: ${a} ≠ ${b}`);

// 1. 992종 모두: 계산이 깨지지 않고, 공격력·방어력이 이중으로 더해지지 않는다
Object.keys(ref).forEach(k => {
  const { s } = wear(k);
  Object.entries(s).forEach(([x, v]) => assert.ok(typeof v !== 'number' || !Number.isNaN(v), k + ' ' + x + ' NaN'));
  if (!/"(atk|def)"|bonusAtk|bonusDef/.test(JSON.stringify(Object.assign({}, items[k], { atk: undefined, def: undefined })))) {
    assert.strictEqual(s.itemEffects.combat.atk, 0, k); assert.strictEqual(s.itemEffects.combat.def, 0, k); }
});
console.log('OK - 장비', Object.keys(ref).length, '종 장착 계산 이상 없음');
// 자료에 적힌 효과 필드가 하나도 빠짐없이 집계에 나타나는지(태양검 HP 흡수가 조용히 빠졌던 일의 재발 방지)
{ const as = { hitStatus: 'seProc', hitSpell: 'autoSpell', bonusAtk: 'atk', bonusDef: 'def', bonusMatk: 'matk', perfectFlee: 'pd' };
  const skip = new Set('type emoji desc buy sell weight weightSrc slots atk def wType hands weaponLv reqLv upperJobs jobs _src _krPending _aegis _stub price jobs notWorking element cond'.split(' '));
  let n = 0;
  Object.keys(ref).forEach(k => { const L = wear(k, 9, { agi: 70, jobLv: 40, skills: { '디바인 프로텍션': 10, '메이스 수련': 10 } }).s.itemEffects.ledger.filter(e => e.source.includes(k)).map(e => e.key);
    Object.keys(items[k]).filter(f => !skip.has(f)).forEach(f => { n++;
      const want = f === 'refineResist' ? ['statusResist'] : f === 'refineStat' || f === 'statPer' ? Object.keys(items[k][f]).map(x => as[x] || x) : f === 'calc' ? Object.keys(items[k][f]).map(x => as[x] || x.split('.')[0]) : [as[f] || f];
      want.forEach(w => assert.ok(L.includes(w), `${k}: ${f} 필드가 집계되지 않음`)); }); });
  console.log('OK - 효과 필드', n, '개 모두 집계됨'); }
{ const { p, s } = wear('태양검'); api.triggerItemEffects('onHit', { player: p, target: mob(), stats: s, DB, damage: 1000, log, random: () => 0.99 }, s.itemEffects.events.onHit);
  assert.strictEqual(p.hp, 510, '태양검: 피해의 1%를 항상 흡수'); }

// 2. 무기 속성
[['타오르는 태양의 서', '화속성'], ['거친 파도의 서', '수속성'], ['갈라진 대지의 서', '지속성'], ['메마른 바람의 서', '풍속성'], ['포이즌 나이프', '독속성'], ['간눙가가프', '암속성'], ['치유의 지팡이', '성속성'], ['무형검', '염속성'], ['불타는 정열의 기타', '화속성']]
  .forEach(([k, e]) => assert.strictEqual(wear(k).p.weaponElement, e, k));
console.log('OK - 무기 속성');

// 3. 공격·방어 수치
near(api.applyOutgoingRaceElemSizeBossAtk(1, mob(), wear('오키쉬 액스').s), 1, '오키쉬액스는 대여용(_C) 효과가 없다');
assert.strictEqual(api.getCardCritBonus(mob({ race: '인간형' }), wear('무라사메').s), 10);
near(api.getCardExpMul(mob({ race: '드래곤' }), wear('드래곤킬러').s), 1.1, '드래곤킬러 경험치');
{ const ctx = o => Object.assign({ kind: 'physical', element: '무속성', elementMatrix: DB.elementMatrix, attackerRace: '동물', attackerSize: '중형', ranged: false, boss: false }, o);
  near(api.applyIncomingItemReduction(1000, ctx(), wear('발리의 망토').s), 850, '발리의 망토 무속성 -15%');
  near(api.applyIncomingItemReduction(1000, ctx({ element: '화속성' }), wear('쉘터 오브 레지스턴스').s), 800, '쉘터레지스턴스 모든 속성 -20%');
  near(api.applyIncomingItemReduction(1000, ctx({ element: '암속성' }), wear('본헬름').s), 1150, '본헬름 암속성 +15%');
  near(api.applyIncomingItemReduction(1000, ctx({ attackerRace: '드래곤' }), wear('드래곤의 숨결').s), 850, '드래곤의 숨결'); }
{ const d = k => api.getOutgoingDefIgnore(mob({ race: '드래곤' }), wear(k).s).hardDef, n = k => api.getOutgoingDefIgnore(mob(), wear(k).s).hardDef;
  assert.strictEqual(d('드래곤슬레이어'), 0); assert.strictEqual(n('드래곤슬레이어'), 50);
  assert.strictEqual(api.getOutgoingDefIgnore(mob({ bossType: '보스형' }), wear('알슈피스').s).hardDef, 0, '알슈피스는 보스 방어도 무시');
  assert.strictEqual(api.physicalCardDamage(1000, mob({ race: '드래곤' }), wear('드래곤슬레이어').s, 20, 0, true), 1150, '물리 스킬도 방어 무시 + 드래곤형 추가 피해 15%');
  assert.strictEqual(api.physicalCardDamage(1000, mob(), wear('드래곤슬레이어').s, 20, 0, true), 980); }
assert.ok(wear('로드', 0, { int: 60 }).s.matk > wear('오키쉬 소드', 0, { int: 60 }).s.matk, 'MATK +15%');
near(1 - wear('무슬림남자모').s.castReduction, (1 - wear().s.castReduction) * 0.95, '캐스팅 -5%');
near(1 - wear('오를레앙의 제복', 0, { dex: 60 }).s.castReduction, (1 - wear(null, 0, { dex: 60 }).s.castReduction) * 1.15, '캐스팅 +15%');
near(wear('스프린트 반지').s.bragiDelayReduce, -0.05, '후딜레이 +5%');
assert.strictEqual(wear('황야의 무법자', 0, { agi: 70 }).s.itemEffects.combat.hit, 7);
assert.strictEqual(wear('황야의 무법자', 0, { agi: 70 }).s.itemEffects.combat.aspdRatePct, 5);
assert.strictEqual(wear('블러디로어', 0, { agi: 70 }).s.itemEffects.combat.flee, -120);
console.log('OK - 피해·방어 무시·캐스팅·능력치 비례');

// 4. 상태 내성: 제련도 반영, 면역은 따로
near(api.statusResistMul('stun', wear('메테오 플레이트').s), 0.7, '스턴 내성 30%');
near(api.statusResistMul('stone', wear('다크 바실리움', 5).s), 0.7, '석화 내성 20% + 제련 5×2%');
assert.strictEqual(api.statusResistMul('poison', wear('메테오 플레이트').s), 1);
assert.ok(api.isStatusImmune('blind', wear('검은 눈가리개').s)); near(api.statusResistMul('stun', wear('검은 눈가리개').s), 0.98, '검은 눈가리개');
console.log('OK - 상태 내성');

// 5. 발동
const onHit = (k, rnd, skill, over, refine) => { const { p, s } = wear(k, refine, over), t = mob(); s.isRangedWeapon = false;
  const D = Object.assign({}, DB, { skills: { '차지 애로우': { effect: () => { t.shot = (t.shot || 0) + 1; return { msg: '' }; } } } });
  api.triggerWeaponCardHit(p, s, t, D, log, true, skill, () => rnd); return { p, s, t }; };
{ const { p, s } = wear('저주받은 단검'), t = mob();
  api.triggerItemEffects('onHit', { player: p, target: t, stats: s, DB, damage: 10, log, random: () => 0.3 }, s.itemEffects.events.onHit);
  assert.ok(t.statusEffects.curse > 0, '50% 저주'); }
assert.strictEqual(onHit('네펜데스 보우', 0.01, '더블 스트레이핑').t.shot, 1);
assert.strictEqual(onHit('네펜데스 보우', 0.03, '더블 스트레이핑').t.shot, undefined, '2% 넘으면 안 나감');
assert.strictEqual(onHit('네펜데스 보우', 0.01, '애로우 샤워').t.shot, undefined, '다른 스킬에는 안 나감');
assert.ok(onHit('브라디움 돌망치', 0.2, '해머폴', {}, 9).t.statusEffects.stun > 0, '5% + 9×2% = 23%');
assert.ok(!onHit('브라디움 돌망치', 0.2, '해머폴', {}, 0).t.statusEffects.stun);
{ const { p } = onHit('루베르', 0.004); assert.strictEqual(p.statusEffects.gearBuff.turns, 15);
  assert.strictEqual(runCalcStats(DB, { player: p }).itemEffects.skill.skillDmg['배쉬'], 20, '강화 중 배쉬 +20%');
  p.equip.무기 = '바이나'; assert.ok(!runCalcStats(DB, { player: p }).itemEffects.combat.physicalDamagePct, '무기를 바꾸면 남의 강화는 안 먹음');
  assert.ok(!onHit('루베르', 0.006).p.statusEffects.gearBuff, '0.5% 넘으면 발동 안 함'); }
console.log('OK - 명중 시·스킬 명중 시·일시 강화');

// 6. 회복·부작용
{ const { p, s } = wear('리큐퍼레이티브 아머'); assert.strictEqual(s.hpRegen, 0); assert.strictEqual(s.spRegen, 0);
  s.isRangedWeapon = false; api.applyCardKillGain(p, mob(), s, log, ''); assert.deepStrictEqual([p.hp, p.sp], [560, 56]);
  s.isRangedWeapon = true; api.applyCardKillGain(p, mob(), s, log, ''); assert.deepStrictEqual([p.hp, p.sp], [560, 56], '원거리 물리는 회복 없음');
  api.applyCardKillGain(p, mob(), s, log, 'magic'); assert.deepStrictEqual([p.hp, p.sp], [620, 62]); }
{ const { p, s } = wear('태양검'); for (let i = 0; i < 10; i++) api.applySelfDrain(p, s, i, log); assert.deepStrictEqual([p.hp, p.sp], [500, 35], '10초에 SP 15'); }
{ const { p, s } = wear('라이드워드'); for (let i = 0; i < 10; i++) api.applySelfDrain(p, s, i, log); assert.deepStrictEqual([p.hp, p.sp], [480, 50], '10초에 HP 20'); }
near(api.healPowerMul(wear('치유의 지팡이', 7).s), 1.1, '제련 7: 힐 +10%(10.5 버림)');
console.log('OK - 처치 회복·자연 회복 정지·부작용');

// 7. 힐·턴 언데드: 성속성 배율
function skill(name) { const at = html.indexOf('"' + name + '":{ rank'); let i = html.indexOf('{', at), d = 0, q = '';
  for (let k = i; ; k++) { const c = html[k]; if (q) { if (c === '\\') k++; else if (c === q) q = ''; continue; }
    if ('"\'`'.includes(c)) { q = c; continue; } if (c === '{') d++; if (c === '}' && --d === 0) return html.slice(i, k + 1); } }
const M = Object.assign(Object.create(Math), { random: () => 0.9999 }); ['floor', 'max', 'min', 'round', 'trunc', 'abs'].forEach(k => { M[k] = Math[k]; });
const cast = (name, lv, power) => { const t = mob({ element: '불사속성', elementLv: lv }), p = { baseLv: 0, vit: 0, luk: 0, hp: 10, maxHp: 9999, statusEffects: {} };
  new Function('DB', 'log', 'Math', src + '\nreturn ' + skill(name) + ';')(DB, log, M).effect(p, { matk: 1000, int: 0, itemEffects: { combat: { healPower: power || 0 } } }, t, 2); return { d: 1e6 - t.currentHp, hp: p.hp }; };
[1, 2, 3, 4].forEach(lv => { const r = DB.elementMatrix[lv]['성속성']['불사속성'] / 100;
  assert.strictEqual(cast('힐', lv).d, Math.floor(10 * r), '힐 불사 ' + lv + '레벨'); assert.strictEqual(cast('턴 언데드', lv).d, Math.floor(20 * r), '턴 언데드 ' + lv); });
assert.ok(DB.elementMatrix[4]['성속성']['불사속성'] > DB.elementMatrix[1]['성속성']['불사속성']);
assert.strictEqual(cast('힐', 1, 20).d, Math.floor(12 * DB.elementMatrix[1]['성속성']['불사속성'] / 100));
console.log('OK - 힐·턴 언데드 성속성 배율', [1, 2, 3, 4].map(l => DB.elementMatrix[l]['성속성']['불사속성'] + '%').join('/'));

// 8. 2차(542종): 계산식·조건·새 효과
const C = (k, refine, over) => wear(k, refine, over).s.itemEffects.combat, S = (k, refine, over) => wear(k, refine, over).s.itemEffects.stat;
assert.strictEqual(S('크로노스', 7).int, 6); assert.strictEqual(C('크로노스', 7).maxHp, 475, '300+50×7÷2');
assert.strictEqual(C('배리언트 슈즈', 5).maxHpPct, 15); assert.strictEqual(C('배리언트 슈즈', 5).def, 2);
assert.deepStrictEqual([5, 6, 9].map(r => C('루나보우', r).def), [2, 5, 7]);
assert.strictEqual(C('디아볼루스 부츠').maxHp, 500, '레벨×10'); assert.strictEqual(C('고양이 귀 베레모', 8).raceAtk['인간형'], 3); assert.ok(!C('고양이 귀 베레모', 5).raceAtk);
assert.strictEqual(wear('신들린 기타', 0, { dex: 60 }).s.itemEffects.stat.dex, -60);
{ const j = (k, job) => wear(k, 0, { job }).s.itemEffects;
  assert.strictEqual(j('카멜레온 아머', '위저드').combat.mdef, 5); assert.strictEqual(j('카멜레온 아머', '기사').combat.def, 3); assert.strictEqual(j('카멜레온 아머', '기사').combat.mdef, 0);
  assert.strictEqual(j('사이그룬의 날개', '프리스트').stat.int, 1); assert.strictEqual(j('사이그룬의 날개', '헌터').stat.dex, 1); assert.strictEqual(j('사이그룬의 날개', '노비스').combat.maxHp, 80);
  assert.strictEqual(j('상인 피규어', '상인').combat.crit, 5); assert.strictEqual(j('상인 피규어', '블랙스미스').combat.crit, 0); }
assert.strictEqual(C('수습 마법사의 뱃지', 0, { baseLv: 79 }).maxHp, 400); assert.strictEqual(C('수습 마법사의 뱃지', 0, { baseLv: 80 }).maxHp, 0);
assert.strictEqual(S('풋사과 반지', 0, { jobLv: 25 }).luk, 11); assert.strictEqual(S('풋사과 반지', 0, { jobLv: 30 }).luk, 6);
console.log('OK - 계산식·직업·레벨 조건');
{ const a = wear('마사무네', 0, { vit: 60 }).s, b = wear(null, 0, { vit: 60 }).s; assert.strictEqual(a.softDef, Math.floor(b.softDef * 0.33), 'VIT 방어 -67%'); }
assert.strictEqual(wear('잘근잘근 씹어놓은 연필').s.hit, Math.floor((wear().s.hit + 2) * 1.03), 'DEX +2, 명중률 +3%');
{ const w = wear('파란 파자마 모자').s.weaponAtk - wear().s.weaponAtk; assert.strictEqual(w, 5, 'ATK +5가 한 번만 더해짐'); }
assert.strictEqual(wear('행복한가발').s.hardDef - wear().s.hardDef, 5, 'DEF 1 + 4');
near(api.itemHealMul(wear('프리코슈즈').s, '하얀포션'), 1.2, '포션 +20%'); near(api.itemHealMul(wear('프리코슈즈').s, '고기'), 1, '포션만');
near(api.itemHealMul(wear('생명나무 줄기 슈즈').s, '고기'), 1.05, '모든 회복 아이템'); near(api.healPowerMul(wear('생명나무 줄기 슈즈').s, '힐', true), 1.05, '받는 힐');
near(api.healPowerMul(wear('생명나무 줄기 슈즈').s, '힐'), 1, '불사 공격에는 안 붙음'); near(api.healPowerMul(wear('스프린트 메일').s, '힐'), 1.03, '힐 +3%'); near(api.healPowerMul(wear('스프린트 메일').s, '생츄어리'), 1, '힐만');
near(api.getCardExpMul(mob(), wear('황금 튤립머리핀').s), 1.05, '경험치 +5%');
{ const ctx = kind => ({ kind, element: '무속성', elementMatrix: DB.elementMatrix, attackerRace: '동물', attackerSize: '중형' });
  near(api.applyIncomingItemReduction(1000, ctx('physical'), wear('아스프리카').s), 700, '물리 -30%'); near(api.applyIncomingItemReduction(1000, ctx('magic'), wear('아스프리카').s), 1000, '마법은 그대로'); }
assert.strictEqual(api.physicalCardDamage(1000, mob(), wear('본 플레이트').s, 100, 50, true), 550 - 90, '동물형 방어 10% 무시');
near(api.applyOutgoingRaceElemSizeBossAtk(1, mob({ name: '나가' }), wear('마력 깃든 돌').s), 1.1, '나가 +10%');
assert.ok(wear('궁수 입문서').s.hit > wear().s.hit, '올빼미의 눈 패시브가 작동');
{ const {s}=wear('맥주 모자', 0, {vit:99});
  assert.equal(s.hpExtraRegen,15+Math.floor(s.maxHp*3/500),'장비 HP 회복력 향상 3');
  assert.equal(s.spExtraRegen,9+Math.floor(s.maxSp*3/500),'장비 SP 회복력 향상 3');
}
console.log('OK - 방어 비율·회복 아이템·패시브 부여');
{ const { p, s } = wear('리프레쉬 슈즈', 0, { hp: 100 }); for (let i = 0; i < 10; i++) api.applySelfDrain(p, s, i, log); assert.deepStrictEqual([p.hp, p.sp], [120, 53], '10초에 HP 20·SP 3'); }
assert.strictEqual(onHit('엣지', 0.0005).t.currentHp, 1, '코마'); assert.strictEqual(onHit('엣지', 0.002).t.currentHp, 1e6);
{ const { p, s } = wear('엣지'), t = mob({ bossType: '보스형' }); api.triggerWeaponCardHit(p, s, t, DB, log, true, '', () => 0); assert.strictEqual(t.currentHp, 1e6, '보스에게는 코마 없음'); }
{ const { p, s } = wear('무라마사'); api.triggerWeaponCardHit(p, s, mob(), DB, log, true, '', () => 0); assert.strictEqual(p.statusEffects.curse.turns, 30, '자신에게 저주');
  const q = wear('무라마사'); q.s.cardImmune = ['curse']; api.triggerWeaponCardHit(q.p, q.s, mob(), DB, log, true, '', () => 0); assert.ok(!q.p.statusEffects.curse, '저주 면역이면 안 걸림'); }
{ const { p, s } = wear('그랜드 크로스'); api.triggerWeaponCardHit(p, s, mob({ race: '언데드' }), DB, log, true, '', () => 0.99); assert.strictEqual(p.sp, 51); api.triggerWeaponCardHit(p, s, mob(), DB, log, true, '', () => 0.99); assert.strictEqual(p.sp, 51); }
// 일시 강화: 마법·피격·스킬 발동, 두 장비가 겹쳐도 각자 끝난다
{ const { p, s } = wear('크로노스'), base = s.matk; api.triggerWeaponCardHit(p, s, mob(), DB, log, true, '', () => 0); assert.ok(!p.statusEffects.gearBuff, '물리 공격으로는 안 켜짐');
  api.triggerSkillCardUse(p, s, mob(), DB, log, '콜드 볼트', {}, true, () => 0); assert.strictEqual(p.statusEffects.gearBuff.turns, 5); assert.ok(runCalcStats(DB, { player: p }).itemEffects.combat.matkPct === 32 && base > 0); }
{ const { p, s } = wear('카멜레온 아머', 0, { job: '기사' }); api.triggerCardHurt(p, s, mob(), DB, log, 10, 'physical', () => 0); assert.ok(!p.statusEffects.gearBuff);
  api.triggerCardHurt(p, s, mob(), DB, log, 10, 'magic', () => 0); assert.ok(runCalcStats(DB, { player: p }).cardMagicImmune, '2초 마법 무효'); }
{ const { p, s } = wear('앤젤릭 링'); api.triggerSkillCardUse(p, s, null, DB, log, '힐', {}, false, () => 0); near(api.healPowerMul(runCalcStats(DB, { player: p }), '힐'), 1.2, '힐 뒤 3초 +20%'); }
{ const { p, s } = wear('스태프 오브 데아'); api.triggerSkillCardUse(p, s, null, DB, log, '힐', {}, false, () => 0.01); assert.strictEqual(p.sp, 100); }
{ const p = { statusEffects: {} }; api.startGearBuff(p, 'a', 10); p.statusEffects.gearBuff.turns = 6; api.startGearBuff(p, 'b', 8); assert.ok(api.gearBuffOn(p, 'a') && api.gearBuffOn(p, 'b'));
  p.statusEffects.gearBuff.turns = 2; assert.ok(!api.gearBuffOn(p, 'a') && api.gearBuffOn(p, 'b'), 'a는 6초 뒤 끝, b는 2초 남음'); }
{ const { p, s } = wear('찰랑 모자'); api.triggerWeaponCardHit(p, s, mob(), DB, log, true, '', () => 0); runCalcStats(DB, { player: p }); assert.strictEqual(p.weaponElement, '풍속성'); }
{ const { p, s } = wear('크로체 스태프', 0, { skills: { 블레싱: 7 } }); let lv = 0; api.triggerSkillCardUse(p, s, null, { skills: { 블레싱: { effect: (a, b, c, l) => { lv = l; return { msg: '' }; } } } }, log, '힐', {}, false, () => 0); assert.strictEqual(lv, 7, '익힌 레벨'); }
console.log('OK - 코마·자기 상태이상·일시 강화·스킬 연계');
{ const t = mob({ element: '불사속성', bossType: '보스형' }), n = mob({ element: '불사속성' }), M0 = Object.assign(Object.create(Math), { random: () => 0 }); ['floor', 'max', 'min', 'round', 'trunc', 'abs'].forEach(k => { M0[k] = Math[k]; });
  const tu = new Function('DB', 'log', 'Math', src + '\nreturn ' + skill('턴 언데드') + ';')(DB, log, M0), p = { baseLv: 90, luk: 1, statusEffects: {} }, s = { matk: 100, int: 90 };
  tu.effect(p, s, t, 10); tu.effect(p, s, n, 10); assert.ok(t.currentHp > 0, '보스는 즉사하지 않음'); assert.strictEqual(n.currentHp, 0); }
// 플레이어 레벨이 실제로 전달되는지: 없는 이름(p.lv)을 읽어 조용히 빠졌던 일의 재발 방지
assert.ok(!/\bp\.lv\b/.test(src + html), 'p.lv는 없는 이름이다. p.baseLv를 쓴다');
console.log('OK - 턴 언데드 보스 제외·플레이어 레벨 이름');

// 배운 스킬 레벨로 세지는 장비와 나흐트지거·엘레멘탈 소드 (2027-01-02)
{ const at = (k, sk, refine) => wear(k, refine, { skills: sk, baseLv: 90 }).s, n = k => items[k];
  near(at('베테랑 액스', { '검 제작': 3, '창 제작': 3, '도끼 제작': 2 }).itemEffects.combat.atk, 20, '3레벨까지 배운 두 가지만 +10씩');
  const ham = at('베테랑 햄머', { '디바인 프로텍션': 7, '메이스 수련': 4 }).itemEffects.combat; near(ham.healPower, 7, '힐 +7%'); near(ham.crit, 8, '크리티컬 +8');
  assert.ok(!at('베테랑 햄머', {}).itemEffects.combat.healPower, '안 배우면 없음');
  const dead = r => wear('고목나무 지팡이', r).s, base = wear(null).s;
  near(dead(5).int - base.int, 4, '제련 5'); near(dead(8).int - base.int, 7, '제련 8: INT +4+3'); near(dead(5).maxHp - dead(6).maxHp, 200, '제련 6부터 최대 HP -200');
  const whip = wear('당근채찍', 7).s.itemEffects.events.onHit.find(e => e.kind === 'autoSpell'); assert.deepStrictEqual([whip.skill, whip.lv, whip.rate], ['민첩성 증가', 7, 0.01]);
  assert.ok(!wear('당근채찍').s.itemEffects.events.onHit.some(e => e.kind === 'autoSpell'), '제련하지 않으면 발동 없음');
  for (const [k, el, sk, lv] of [['나흐트지거의 트윈엣지(B)', '수속성', '프로스트 다이버', 5], ['나흐트지거의 트윈엣지(R)', '화속성', '메테오 스톰', 3]]) {
    assert.deepStrictEqual([n(k).element, n(k).grantSkill, n(k).slots], [el, { [sk]: lv }, 3]);
    const { p, s } = wear(k); assert.ok(!s.itemEffects.combat.defIgnore);
    api.triggerWeaponCardHit(p, s, mob(), DB, log, true, '', () => 0.06); assert.ok(!p.statusEffects.gearBuff, '5%를 넘으면 발동 안 함');
    api.triggerWeaponCardHit(p, s, mob(), DB, log, true, '', () => 0.04); assert.strictEqual(p.statusEffects.gearBuff.turns, 5);
    assert.strictEqual(runCalcStats(DB, { player: p }).itemEffects.combat.defIgnore, 'normal', '5초 동안 일반 몬스터 방어 무시'); }
  // 자동 시전된 마법이 다음 마법을 부르고, 같은 연쇄는 한 번만 돈다
  const seen = [], D = Object.assign({}, DB, { skills: Object.fromEntries(['콜드 볼트', '화이어 볼트', '라이트닝 볼트', '어스 스파이크'].map(x => [x, { effect: (a, b, m, lv) => { seen.push(x + lv); return { msg: x }; } }])) });
  const e = wear('엘레멘탈 소드'), said = [];
  api.triggerItemEffects('onHit', { player: e.p, target: mob(), stats: e.s, DB: D, damage: 10, log: m => said.push(m), random: () => 0.04 }, e.s.itemEffects.events.onHit);
  assert.deepStrictEqual(seen, ['콜드 볼트3', '화이어 볼트3', '라이트닝 볼트3', '어스 스파이크3']); assert.ok(said.join().includes('어스 스파이크'));
  seen.length = 0; api.triggerSkillCardUse(e.p, e.s, mob(), D, log, '라이트닝 볼트', {}, true, () => 0.9); assert.deepStrictEqual(seen, ['어스 스파이크3'], '직접 쓴 마법은 그 다음부터');
  const dying = mob(), D2 = Object.assign({}, D, { skills: Object.assign({}, D.skills, { '화이어 볼트': { effect: () => { dying.currentHp = 0; return { msg: '' }; } } }) });
  seen.length = 0; api.triggerSkillCardUse(e.p, e.s, dying, D2, log, '콜드 볼트', {}, true, () => 0); assert.deepStrictEqual(seen, [], '쓰러지면 연쇄가 멈춘다'); }
console.log('OK - 배운 스킬 레벨·나흐트지거 쌍검·연쇄 시전');
