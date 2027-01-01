'use strict';
// 용도 모를 잡템으로 들어 있던 원작 무기 23종: 원작 수치, 주워 둔 것의 이관, 장착, 드롭, 제련도별 발동 (2027-01-01)
const assert = require('assert'), fs = require('fs'), path = require('path'), vm = require('vm');
const { extractFunction, html, items, runCalcStats, makePlayer, makeDB } = require('./_item-effect-harness');
const data = f => JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'source', f), 'utf8'));
const mons = Object.values(data('data/db-monsters.json')), ref = data('reference/rathena-pre-re/equip-scripts.json').items;

// 1. [원작 번호, 종류, 공격력, 무기 레벨, 슬롯, 무게, 파는 값, 옛 이름, 찰 수 있는 직업]
const W = {
  '아이스 팔시온': [1131, '한손검', 100, 4, 0, 60, 10, '', 'JOB_KNT'], '화이어 브랜드': [1133, '한손검', 100, 4, 0, 50, 10, '파이어 브랜드', 'JOB_KNT'],
  '아트로스의 흉기': [1175, '양손검', 200, 4, 1, 350, 10, '아틀라스 웨폰', 'JOB_LKN'], '식칼': [1229, '단검', 75, 4, 0, 50, 10, '엄마의 식칼', 'JOB_ROG'],
  '어새신대거': [1232, '단검', 140, 4, 0, 60, 10, '어쌔신 대거', 'JOB_ASN'], '날카롭게 깎은 구울의 다리뼈': [1260, '카타르', 150, 3, 0, 170, 26250, '구울의 다리', 'JOB_ASN'],
  '차크람': [1285, '카타르', 130, 3, 2, 100, 10, '', 'JOB_SIN'], '라이트 엡실론': [1366, '도끼', 180, 4, 0, 230, 10, '', 'JOB_BSM'],
  '스태프 오브 소울': [1472, '지팡이', 25, 3, 0, 140, 10, '영혼의 지팡이', 'JOB_WIZ'], '위자드리 스태프': [1473, '지팡이', 120, 4, 0, 240, 10, '위저드리 스태프', 'JOB_WIZ'],
  '스패너': [1531, '둔기', 115, 3, 0, 250, 10, '', 'JOB_PRI'], '신관의 지팡이': [1614, '지팡이', 75, 3, 0, 70, 10, '축복받은 완드', 'JOB_PRI'],
  '익시온의 날개': [1737, '활', 135, 4, 1, 30, 10, '익시온 윙', 'JOB_SNP'], '광활한 대지의 기타': [1916, '악기', 110, 3, 0, 90, 10, '광대한 대지의 기타', 'JOB_BRD'],
  '산들바람의 기타': [1917, '악기', 110, 3, 0, 90, 10, '', 'JOB_BRD'], '베이스 기타': [1919, '악기', 130, 3, 1, 150, 10, '', 'JOB_MIN'],
  '홍염의 채찍': [1965, '채찍', 110, 3, 0, 70, 10, '붉은 화염의 채찍', 'JOB_DNC'], '대지의 채찍': [1967, '채찍', 110, 3, 0, 70, 10, '', 'JOB_DNC'],
  '줄넘기': [1968, '채찍', 120, 3, 0, 40, 10, '', 'JOB_DNC'], '바다마녀의 발': [1973, '채찍', 110, 4, 1, 150, 10, '', 'JOB_GYP'],
  '크리그': [13046, '단검', 110, 2, 3, 50, 10, '', 'JOB_STK'], '풍마수리검 대차륜': [13301, '풍마수리검', 50, 4, 3, 250, 20000, '후우마 자이언트 휠', ''],
  '풍마수리검 열화': [13303, '풍마수리검', 185, 4, 0, 150, 39000, '후우마 블레이즈', ''] };
const ctx = { DB: { items } }; vm.createContext(ctx);
vm.runInContext([html.slice(html.indexOf('const ITEM_KEY_ALIASES'), html.indexOf('function canonicalItemName')), extractFunction(html, 'function canonicalItemName(baseName){'),
  extractFunction(html, 'function buildEquipKey(baseName, slots, cards, refine){'), extractFunction(html, 'function migrateItemKey(key){')].join('\n'), ctx);
for (const [k, [id, wt, atk, lv, slots, weight, sell, old, job]] of Object.entries(W)) {
  const v = items[k]; assert(v && ref[k].id === id && !v._stub, k);
  assert.deepStrictEqual([v.type, v.wType, v.atk, v.weaponLv, v.slots, v.weight, v.sell], ['무기', wt, atk, lv, slots, weight, sell], k);
  if (old) { assert(!items[old], old); assert.strictEqual(ctx.migrateItemKey(old), k); }
  assert.strictEqual(ctx.migrateItemKey(k), k); assert(mons.some(m => k in m.drops) && !mons.some(m => old && old in m.drops), `드롭 ${k}`);
  const who = v.upperJobs || v.jobs; if (job) assert(who.includes(job) || who.includes({ JOB_SNP: 'JOB_HNT', JOB_MIN: 'JOB_BRD', JOB_GYP: 'JOB_DNC', JOB_STK: 'JOB_ROG' }[job]), `${job} ${k}`); else assert.deepStrictEqual(who, [], k);
}
assert.strictEqual(Object.keys(W).length, 23);

// 2. 실제 드롭 함수가 장비로 넣는다
const c = { DB: { items }, G: {}, ensureSettings: () => ({ dropRate: 1, cardRate: 1 }), getItemDropBonus: () => 0, rollCardKillZeny: () => 0,
  getCardKillDrops: () => [], returnerMult: () => 1, registerLegacyAutoPickup() {}, recordCombatEvent() {}, window: {} };
vm.createContext(c); vm.runInContext('Math.random=()=>0;' + extractFunction(html, 'function monsterDropRate(') + '\n' + extractFunction(html, 'function rollDrops(p, mon, opts, stats){') + ';this.roll=rollDrops;', c);
const got = name => { const p = { inventory: {} }; c.roll(p, mons.find(m => m.name === name), { silent: true }, {}); return Object.keys(p.inventory); };
assert(got('오시리스').some(k => /^차크람( \[2\])?$/.test(k)) && got('메두사').includes('홍염의 채찍'), got('오시리스').join());

// 3. 조건부 효과: 차크람은 카타르 수련 10일 때만 명중 +10, 익시온의 날개는 제련할수록 자주 발동
const DB = makeDB(items), wear = (k, over) => { const p = Object.assign(makePlayer('테스트무기'), { baseLv: 80, statusEffects: {} }, over); p.equip['무기'] = k; return runCalcStats(DB, { player: p }); };
assert.strictEqual(wear('차크람', { skills: { '카타르 수련': 10 } }).hit - wear('차크람', { skills: { '카타르 수련': 9 } }).hit, 10);
const rate = k => wear(k).itemEffects.events.onHit.find(e => e.kind === 'autoBuff').rate;
assert(Math.abs(rate('익시온의 날개') - 0.01) < 1e-9 && Math.abs(rate('+10 익시온의 날개') - 0.03) < 1e-9);
assert.strictEqual(wear('화이어 브랜드').itemEffects.events.onHit.filter(e => e.kind === 'autoSpell').length, 1);
console.log('OK - 잡템이던 원작 무기 23종');
