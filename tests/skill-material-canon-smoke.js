'use strict';
// 스킬 재료 소모는 원작(rAthena pre-re skill_db.yml Requires.ItemCost)을 따른다 (2027-01-01)
const assert = require('assert'), fs = require('fs'), { html } = require('./_item-effect-harness');
const read = f => JSON.parse(fs.readFileSync(f, 'utf8').replace(/^\uFEFF/, ''));
const ref = read('source/reference/rathena-pre-re/skill-items.json'), items = read('source/data/db-items.json'), npcs = read('source/data/db-npcs.json'), combos = read('source/data/db-combos.json').combos;
// 1. 스킬별 재료가 기준표와 같다
const got = {}, skills = {};
ref.skills['애시드 데몬스트레이션']=['CR_ACIDDEMONSTRATION',{'염산병':1,'화염병':1}];
for (const m of html.matchAll(/^ *,?\s*"([^"\n]+)":\s*\{ rank:\d, ?job:"\w+", ?type:"[^"]+",([^\n]*)/gm)) {
  const c = m[2].match(/^(?:[^"]|"[^"]*")*?itemCost:(\{[^}]*\})/); if (!c) continue;
  got[m[1]] = JSON.parse(c[1]);
  skills[m[1]] = { itemCost: got[m[1]], gemAlways: /gemAlways:true/.test(m[2]), keepCostOnMiss: Number((m[2].match(/keepCostOnMiss:(\d+)/) || [])[1]) || 0 };
}
assert.deepStrictEqual(got, Object.fromEntries(Object.keys(got).map(k => [k, ref.skills[k] && ref.skills[k][1]])));
assert.deepStrictEqual(Object.keys(got).sort(), Object.keys(ref.skills).sort()); assert.strictEqual(Object.keys(got).length, 43);
for (const c of Object.values(got)) for (const k of Object.keys(c)) assert(items[k], '없는 아이템 ' + k);
// 2. 소모·부족·젬스톤 소모 없음·실패 때 돌려받기
const i = html.indexOf("const SKILL_GEMS="), j = html.indexOf('// [제조·파머시 통합 v0.2] 포션 피쳐 — 시전', i); assert(i > 0 && j > i);
const c0 = html.indexOf('function consumeMats(p, mats) {'), logs = [], G = {};
const consume = html.slice(c0, html.indexOf('\n}', c0) + 2);
let now = 1e6;
const F = new Function('DB', 'G', 'log', 'Date', '_mobHas', 'removableBuffs', 'holyPrey', consume + '\n' + html.slice(i, j) + '\nreturn { skillItemCost, canUseSkillItemCost, commitSkillItemCost, refundSkillItemCost, isSkillMaterial, materialSkillIdle, noteSkillMaterial };')(
  { skills }, G, m => logs.push(m), { now: () => now }, (m, k) => (m.statusEffects || {})[k] > 0, m => Object.keys(m.statusEffects || {}).filter(k => k === 'rage'), m => m.element === '불사속성' || m.race === '악마');
const no = { itemEffects: { combat: {} } }, gem = { itemEffects: { combat: { noGemstone: true } } };
const P = inv => ({ inventory: inv, skills: {}, statusEffects: {} });
{ const p = P({ '블루 젬스톤': 2 }), sk = skills['마그누스 엑소르시스무스'];
  assert(F.canUseSkillItemCost(p, sk, no)); F.commitSkillItemCost(p, sk, no); assert.strictEqual(p.inventory['블루 젬스톤'], 1);
  F.commitSkillItemCost(p, sk, no); assert(!p.inventory['블루 젬스톤']); assert(!F.canUseSkillItemCost(p, sk, no)); assert(F.canUseSkillItemCost(p, sk, gem)); }
{ const p = P({ '설치용 트랩': 1 }); assert(!F.canUseSkillItemCost(p, skills['클레이모어 트랩'], gem), '함정은 면제되지 않는다'); assert(F.canUseSkillItemCost(p, skills['앵클 스네어'], no)); }
assert.deepStrictEqual(F.skillItemCost({}, skills['아브라카다브라'], gem), { '옐로우 젬스톤': 1 });
assert.deepStrictEqual(F.skillItemCost({}, skills['간반테인'], gem), { '옐로우 젬스톤': 1, '블루 젬스톤': 1 });
assert.deepStrictEqual(F.skillItemCost({}, skills['랜드 프로텍터'], gem), {});
{ const sk = skills['스톤 커스'], run = (lv, type, s) => { const p = P({ '레드 젬스톤': 3 }); F.refundSkillItemCost(p, sk, lv, { type }, F.commitSkillItemCost(p, sk, s)); return p.inventory['레드 젬스톤']; };
  assert.deepStrictEqual([run(5, 'miss', no), run(6, 'miss', no), run(6, 'system', no), run(6, 'miss', gem)], [2, 3, 2, 3]); }
// 3. 자동 사냥: 효과가 남았거나 들을 적이 없으면 아끼고, 재료가 없으면 1분에 한 번만 알린다
{ const p = P({}), m = { element: '무속성', statusEffects: {} }, idle = (n, t = m) => F.materialSkillIdle(n, p, t, [t]);
  assert(!idle('세이프티 월') && !idle('볼케이노') && !idle('베넘 더스트') && !idle('스톤 커스')); p.statusEffects = { safetyWall: {}, volcano: {} }; assert(idle('세이프티 월 (프리스트)') && idle('볼케이노') && !idle('델쥬르'));
  assert(idle('마그누스 엑소르시스무스') && !idle('마그누스 엑소르시스무스', { element: '불사속성' }) && !idle('마그누스 엑소르시스무스', { race: '악마' })); p.statusEffects.magnus = {}; assert(idle('마그누스 엑소르시스무스', { element: '불사속성' }), '펼쳐진 동안은 다시 쓰지 않는다'); assert(idle('디스펠') && !idle('디스펠', { statusEffects: { rage: 1 } }));
  m.statusEffects = { poison: 5, stoneWait: 2 }; assert(idle('베넘 더스트') && idle('스톤 커스')); }
F.noteSkillMaterial('생츄어리', skills['생츄어리'], P({}), no); F.noteSkillMaterial('생츄어리', skills['생츄어리'], P({}), no); assert.strictEqual(logs.length, 1); assert(logs[0].includes('블루 젬스톤 1개')); now += 61000; F.noteSkillMaterial('생츄어리', skills['생츄어리'], P({}), no); assert.strictEqual(logs.length, 2);
assert(html.includes('debuffIsIdle(sn,t,G.battles)||materialSkillIdle(sn,p,t,G.battles)'));
// 4. 배운 스킬의 재료는 일괄 판매에서 빠진다
assert(F.isSkillMaterial({ skills: { '앵클 스네어': 1 } }, '설치용 트랩') && !F.isSkillMaterial({ skills: { '앵클 스네어': 0 } }, '설치용 트랩') && html.includes('isSkillMaterial(p,key)'));
assert(fs.readFileSync('source/services.js', 'utf8').includes("isSkillMaterial(p, k) ? 'keep' : svcBagDefaultPolicy(k)"));
// 5. 얻는 길: 제이드의 원작 교환(같은 색 2개 → 다음 색 1개), 면제 장비
assert.deepStrictEqual(npcs['제이드'].exchanges.slice(0, 3).map(r => [r.give, r.receive]), [['블루 젬스톤', '레드 젬스톤'], ['레드 젬스톤', '옐로우 젬스톤'], ['옐로우 젬스톤', '블루 젬스톤']].map(([a, b]) => [{ [a]: 2 }, { [b]: 1 }]));
npcs['제이드'].exchanges.forEach(r => Object.keys(r.give).concat(Object.keys(r.receive)).forEach(k => assert(items[k], k)));
assert(items['미스트레스 카드'].noGemstone && !items['미스트레스 카드'].notWorking && items['아후라 마즈다'].noGemstone);
assert(combos.some(c => c.id === 'rathena-pre-0081-01' && JSON.stringify(c).includes('"noGemstone":true')));
console.log('OK - 스킬 재료', Object.keys(got).length, '종 원작과 일치');
