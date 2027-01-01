'use strict';
// 무기 수련은 방어를 뺀 뒤에 더한다(pre-re battle_addmastery). 종족 수련·패시브 수치와 공격속도 겹침 (2027-01-02)
const assert = require('assert'), fs = require('fs'), { html, runCalcStats, makeDB, elementMatrix } = require('./_item-effect-harness');
const F = new Function(fs.readFileSync('source/item-effects.js', 'utf8') + '\nreturn { masteryDamage, noMastery, plainPhysicalDamage, physicalCardDamage, normalWeaponDamage, magicCardMul, applyIncomingItemReduction };')();
const stats = (wType, skills, o) => { const DBx = makeDB({ 무기: { type: '무기', atk: 100, wType, weaponType: wType, def: 0 } });
  return runCalcStats(DBx, { player: { name: 't', job: '소드맨', baseLv: 60, jobLv: 1, hp: 100, maxHp: 100, sp: 10, maxSp: 10, str: 50, agi: 40, vit: 10, int: 10, dex: 40, luk: 10, skills, inventory: {}, equip: wType ? { 무기: '무기' } : {}, statusEffects: {}, ...o } }); };
// 무기별 수련: 무기 공격력은 그대로, 수련 피해만 오른다
for (const [n, w, per] of [['한손검 수련', '단검', 4], ['한손검 수련', '한손검', 4], ['양손검 수련', '양손검', 4], ['도검 수련', '단검', 4], ['창 수련', '창', 4], ['철사장', '너클', 3], ['철사장', '', 3], ['악기 수련', '악기', 3], ['채찍 수련', '채찍', 3],
  ['카타르 수련', '카타르', 3], ['메이스 수련', '둔기', 3], ['어드밴스드 북', '책', 3], ['도끼 수련', '도끼', 3], ['무기 연구', '단검', 2]]) {
  const a = stats(w, {}), b = stats(w, { [n]: 10 }); assert.strictEqual(b.mastery.atk - a.mastery.atk, per * 10, n + ' ' + w); assert.strictEqual(b.weaponAtk, a.weaponAtk, n); assert.strictEqual(b.crit, a.crit, n);
  if (w) assert.strictEqual(stats(w === '활' ? '단검' : '활', { [n]: 10 }).mastery.atk, n === '무기 연구' ? 20 : 0, n + ' 다른 무기');
}
assert.strictEqual(stats('창', { '창 수련': 10 }, { mount: { type: '페코페코' } }).mastery.atk, 50, '탑승'); assert.strictEqual(stats('단검', { '힐트 바인딩': 1 }).mastery.atk, 4);
// 독수리의 눈은 명중, 어드밴스드 북은 공격속도 0.5%씩
assert.strictEqual(stats('활', { '독수리의 눈': 10 }).hit - stats('활', {}).hit, 10); assert.strictEqual(stats('활', { '독수리의 눈': 10 }).weaponAtk, stats('활', {}).weaponAtk);
{ const a = stats('책', {}).aspdDelay; assert.strictEqual(stats('책', { '어드밴스드 북': 10 }).aspdDelay, Math.floor(a * 0.95)); assert.strictEqual(stats('단검', { '어드밴스드 북': 10 }).aspdDelay, stats('단검', {}).aspdDelay); }
// 종족 수련: 데몬 베인 Lv×(레벨/20+3)은 악마형·불사속성, 비스트 베인 4×Lv는 동물·곤충형
const mob = o => ({ name: '적', race: '무형', size: '중형', element: '무속성', elementLv: 1, def: 0, softDef: 0, statusEffects: {}, ...o });
{ const s = stats('단검', { '데몬 베인': 10, '비스트 베인': 10 }), at = o => F.masteryDamage(mob(o), s); assert.deepStrictEqual([at(), at({ race: '악마' }), at({ element: '불사속성' }), at({ race: '언데드' }), at({ race: '동물' }), at({ race: '곤충' }), at({ element: '지속성' }), at({ element: '암속성' })], [0, 60, 60, 0, 40, 40, 0, 0]); }
// 방어 뒤에 더하고 스킬 배율은 받지 않으며 카드 추가 피해는 받는다
{ const s = { mastery: { atk: 40, demon: 0, beast: 0 }, cardRaceAtk: { 악마: 20 } }, m = mob({ race: '악마' });
  assert.strictEqual(F.plainPhysicalDamage(1000, m, s, 100, 50, true), 440); assert.strictEqual(F.plainPhysicalDamage(10, m, s, 100, 50, true), 41, '최소 1에 더한다'); assert.strictEqual(F.physicalCardDamage(1000, m, s, 0, 0, true), 1248);
  assert.strictEqual(F.plainPhysicalDamage(1000, m, F.noMastery(s), 100, 50, true), 400); assert.strictEqual(F.plainPhysicalDamage(1000, m, {}, 100, 50, true), 400); }
{ const DB = { elementMatrix, sizeMatrix: {} }, p = { weaponType: '단검', weaponElement: '무속성', skills: {}, statusEffects: {} }, base = { baseAtk: 100, weaponAtk: 0, weaponPower: 0, weaponMin: 0 }, hit = (s, c) => F.normalWeaponDamage(p, s, mob({ def: 50 }), {}, DB, c);
  assert.strictEqual(hit({ ...base, mastery: { atk: 40, demon: 0, beast: 0 } }).tot - hit(base).tot, 40); assert.strictEqual(hit({ ...base, mastery: { atk: 40, demon: 0, beast: 0 } }, true).tot - hit(base, true).tot, 40); }
// 수련을 받지 않는 스킬
for (const n of ['아수라 패황권', '쉴드 부메랑', '쉴드 체인', '침투경']) { const i = html.indexOf('"' + n + '":{ rank'); assert(html.slice(i, html.indexOf('\n}', i)).includes('noMastery('), n); } assert.strictEqual(html.split('noMastery(').length, 5);
// 드래고놀로지·믿음
{ const s = stats('책', { 드래고놀로지: 5 }); assert.strictEqual(s.int - stats('책', {}).int, 3); assert.strictEqual(s.cardRaceAtk.드래곤, 20); assert.strictEqual(F.magicCardMul(mob({ race: '드래곤' }), s), 1.1); assert.strictEqual(F.applyIncomingItemReduction(100, { attackerRace: '드래곤' }, s), 80);
  assert.strictEqual(F.applyIncomingItemReduction(100, { element: '성속성' }, stats('창', { 믿음: 10 })), 50); }
// 퀵큰류와 석양의 어쌔신 크로스는 큰 것 하나만
{ const d = se => stats('양손검', {}, { statusEffects: se }).aspdDelay, q = { thQuicken: { rate: 0.3 } }, c = { sunsetCross: { rate: 0.2 } }; assert(d(c) < d({})); assert.strictEqual(d({ ...q, ...c }), d(q)); assert.strictEqual(d({ thQuicken: { rate: 0.1 }, ...c }), d(c)); }
console.log('OK - 무기 수련과 패시브');
