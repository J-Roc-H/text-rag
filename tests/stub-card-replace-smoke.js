'use strict';
// 효과 없던 빈 카드 → 정식 카드 연결 (2026-12-31). 세이브 변환과 새 카드 두 장(드레이크·세이렌 윈저)의 효과.
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { extractFunction, html, items, runCalcStats, makePlayer, makeDB } = require('./_item-effect-harness');

const aliasSrc = html.slice(html.indexOf('const ITEM_KEY_ALIASES'), html.indexOf('function canonicalItemName'));
const ctx = { DB: { items } };
vm.createContext(ctx);
vm.runInContext([aliasSrc, extractFunction(html, 'function canonicalItemName(baseName){'), extractFunction(html, 'function buildEquipKey(baseName, slots, cards, refine){'),
  extractFunction(html, 'function migrateItemKey(key){'), extractFunction(html, 'function migrateItemLedger(ledger, mergeCount=true){')].join('\n'), ctx);

{ // 가진 빈 카드가 정식 카드로 바뀌고 이미 있던 장수와 합쳐진다. 두 번 불러도 같다
  const pairs = { '드롭스 카드': '드롭프스 카드', '데이드릭 카드': '레이드릭 카드', '노버스(적) 카드': '레드 노버스 카드', '노버스(황) 카드': '옐로우 노버스 카드',
    '새비지 베베 카드': '세비지 베베 카드', '새비지 카드': '세비지 카드', '피트맨 카드': '핏맨 카드', '드리어드 카드': '드라이어드 카드', '카하오 카드': '카호 카드',
    '스터락타이트 고렘 카드': '스터랙틱 고렘 카드', '아크 엔젤링 카드': '아크엔젤링 카드', '아크앙겔링 카드': '아크엔젤링 카드', '이그니젬 세니아(검사) 카드': '세이렌 윈저 카드' };
  for (const [o, c] of Object.entries(pairs)) {
    assert(!items[o], o); assert.strictEqual(items[c].type, '카드', c); assert.strictEqual(ctx.migrateItemKey(o), c);
  }
  const inv = { '드롭스 카드': 2, '드롭프스 카드': 1, '드레이크 카드': 1 };
  ctx.migrateItemLedger(inv); ctx.migrateItemLedger(inv);
  assert.deepStrictEqual(JSON.parse(JSON.stringify(inv)), { '드롭프스 카드': 3, '드레이크 카드': 1 });
}
const statsFor = (equip) => {
  const DB = makeDB({ '시험투구': { type: '투구', def: 0, slots: 1 }, '세이렌 윈저 카드': items['세이렌 윈저 카드'], '드레이크 카드': items['드레이크 카드'] });
  const p = makePlayer(null); p.equip = Object.assign({}, p.equip, equip);
  return runCalcStats(DB, { player: p });
};
{ // 세이렌 윈저: STR = 제련도 - 6 (rAthena bStr,getrefine()-6)
  const base = statsFor({}).str;
  for (const r of [0, 6, 10]) assert.strictEqual(statsFor({ head_top: `${r ? `+${r} ` : ''}시험투구 [1] <세이렌 윈저>` }).str - base, r - 6, `+${r}`);
}
{ // 드레이크: 단검이 대형에게 받는 50% 보정이 사라진다. 없으면 그대로
  const src = fs.readFileSync(path.join(__dirname, '..', 'source', 'item-effects.js'), 'utf8');
  const run = new Function(src + '\nreturn normalWeaponDamage;')();
  const DB = { sizeMatrix: { 맨손: {}, 단검: { 소형: 100, 중형: 75, 대형: 50 } }, elementMatrix: { 무속성: {} } };
  const on = statsFor({ weapon: '테스트무기 [1] <드레이크>' });
  const flag = (statsFor({ head_top: '시험투구 [1] <드레이크>' }).itemEffects || {}).combat.noSizePenalty;
  assert.strictEqual(flag, true);
  const dmg = (fx, size) => run({ weaponType: '단검', statusEffects: {}, skills: {} }, { baseAtk: 100, weaponAtk: 100, itemEffects: { combat: fx } }, { size, element: '무속성', def: 0, softDef: 0 }, {}, DB, false);
  assert.strictEqual(dmg({}, '대형').szP, 0.5); assert.strictEqual(dmg({ noSizePenalty: true }, '대형').szP, 1);
  assert.strictEqual(dmg({}, '대형').tot, 150); // 능력치 100 + 무기 50
  assert.strictEqual(dmg({ noSizePenalty: true }, '대형').tot, 200);
  assert(on);
}
console.log('stub-card-replace-smoke OK');
