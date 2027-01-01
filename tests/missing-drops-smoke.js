'use strict';
// 게임에 없던 원작 드롭 106종: 새 물건, 펫 재료·장신구, 무기 효과, 세트 (2027-01-01)
const assert = require('assert'), fs = require('fs'), vm = require('vm');
const { extractFunction, html, items, runCalcStats, makePlayer, makeDB } = require('./_item-effect-harness');
const data = f => JSON.parse(fs.readFileSync('source/' + f, 'utf8')), mons = Object.values(data('data/db-monsters.json')), pets = data('data/db-pets.json').pets;
const drop = (m, k) => mons.find(x => x.name === m).drops[k];

// 1. 대표 드롭: 원작 확률, 카드 0.04%, 길들이는 재료는 3배
for (const [m, k, r] of [['도깨비', '도깨비의 뿔', 90], ['오크 좀비', '오크의 손톱', 55], ['호른', '딱딱한 뿔', 55], ['흑사왕', '가에볼그', 5], ['드레이크', '해동검', 4], ['니드호그의 그림자', '검붉은 비늘조각', 50],
  ['흑사왕', '하늘하늘한 앞치마', 60], ['더 페이퍼', '더 페이퍼 카드', 0.04], ['제미니-S58', '붓쳐', 0.05], ['팬저 고블린', '붓쳐', 0.05], ['호른', '매우 딱딱한 뿔', undefined]]) assert.strictEqual(drop(m, k), r, `${m} ${k}`);
// 새 이름이 옛 이름표에 걸려 다른 물건으로 바뀌지 않는다
const ctx = { DB: { items } }; vm.createContext(ctx);
vm.runInContext([html.slice(html.indexOf('const ITEM_KEY_ALIASES'), html.indexOf('function canonicalItemName')), extractFunction(html, 'function canonicalItemName(baseName){'),
  extractFunction(html, 'function buildEquipKey(baseName, slots, cards, refine){'), extractFunction(html, 'function migrateItemKey(key){')].join('\n'), ctx);
for (const k of Object.keys(items)) if (!items[k].slots) assert.strictEqual(ctx.migrateItemKey(k), k);

// 2. 펫
assert.deepStrictEqual([pets.DOKEBI, pets.SOHEE, pets.BON_GUN].map(p => p.equipItem), ['패션 가발', '금방울', '영환도사의 검']);
for (const k of ['패션 가발', '금방울', '영환도사의 검']) assert.strictEqual(items[k].type, '펫장신구');
assert(pets.ALICE.tameItem === '하늘하늘한 앞치마' && items['하늘하늘한 앞치마'].effect === 'tame');

// 3. 무기 효과
const DB = makeDB(items), wear = (k, o, eq) => { const p = Object.assign(makePlayer('테스트무기'), { baseLv: 80, statusEffects: {} }, o); p.equip['무기'] = k; Object.assign(p.equip, eq); return runCalcStats(DB, { player: p }); };
const near = (a, b, m) => assert(Math.abs(a - b) < 1e-9, `${m} ${a} ${b}`);
near(wear('+7 어둠의 가시나무 지팡이').itemEffects.combat.delayReduction, 0.1, '제련 7: 후딜레이 -10%(10.5 버림)');
assert.strictEqual(wear('스태프 오브 오르도', { skills: { 드래고놀로지: 5 } }).itemEffects.stat.int, 5); assert.strictEqual(wear('스태프 오브 오르도', { skills: { 드래고놀로지: 4 } }).itemEffects.stat.int, 2);
{ const e = wear('크리슈나').itemEffects.events.onHit.find(x => x.kind === 'autoSpell'); assert.deepStrictEqual([e.skill, e.lv, e.known, e.rate], ['소닉 블로우', 1, true, 0.005]); }
assert.strictEqual(wear('별운검').itemEffects.stat.str, 2); assert.strictEqual(items['새버스'].hands, 2);
for (const v of Object.values(items)) assert(!/※.*\b(?:[A-Z]{2}_[A-Z]+|b[A-Z]\w+)/.test(v.desc || ''), v.desc);

// 4. 새 재료로 켜진 세트
const on = data('data/db-combos.json').combos.filter(c => c.status === 'verified').map(c => c.requiredItems.map(r => r.textragKey).join());
for (const s of ['가에볼그,드래곤의 숨결', '요괴의 창,봉인의 붉은비단', '어둠의 가시나무 지팡이,스컬캡', '홀리스틱,구마의 성서', '더 페이퍼 카드,배회하는자 카드,시노비 카드,와일드 로즈 카드,저파룡 카드']) assert(on.includes(s), s);
console.log('OK - 게임에 없던 원작 드롭');
