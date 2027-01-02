'use strict';
// 얻을 길도 쓸 곳도 없어 지운 물건 61종이 같은 개수의 선물상자로 바뀌는지 (2027-01-02)
const assert = require('assert'), fs = require('fs'), path = require('path'), vm = require('vm');
const read = f => fs.readFileSync(path.join(__dirname, '..', 'source', f), 'utf8'), items = JSON.parse(read('data/db-items.json')), html = read('template.html');
const cut = (a, b) => { const i = html.indexOf(a); assert(i >= 0, a); const j = html.indexOf(b, i); return html.slice(i, j + b.length); };
const ctx = { DB: { items } }; vm.createContext(ctx);
vm.runInContext([cut('const ITEM_KEY_ALIASES', '\n});'), cut('const REMOVED_ITEMS', ']);'), ...['canonicalItemName', 'migrateItemKey', 'migrateItemLedger', 'buildEquipKey'].map(n => cut(`function ${n}(`, '\n}')),
  'this.R=[...REMOVED_ITEMS];this.A=ITEM_KEY_ALIASES;this.L=migrateItemLedger;this.K=migrateItemKey;'].join('\n'), ctx);
assert.strictEqual(ctx.R.length, 61); assert(items['선물상자']);
for (const k of ctx.R) { assert(!items[k], k); assert(!ctx.A[k], k); assert.strictEqual(ctx.K(k), '선물상자'); }
for (const [a, b] of Object.entries(ctx.A)) assert(!ctx.R.includes(b), a);
for (const f of ['db-monsters.json', 'db-npcs.json', 'db-shops.json']) { const x = read('data/' + f); for (const k of ctx.R) assert(!x.includes(`"${k}"`), f + k); }
const bag = { '새알': 3, '검은머리카락': 2, '선물상자': 1, '젤로피': 5 }; ctx.L(bag);
assert.deepStrictEqual({ ...bag }, { '선물상자': 6, '젤로피': 5 }); assert.strictEqual(ctx.L(bag), false); // 두 번 읽어도 그대로
// 방침·잠금·단축키는 물려주지 않는다
const p = { hotbar: { 1: { type: 'item', name: '황금포션' }, 2: { type: 'item', name: '빨간포션' } }, bagPolicy: { '새알': 'sell', '젤로피': 'sell', '선물상자': 'keep' }, sellLocked: { '열쇠': true } };
vm.runInContext('this.N=function(p){' + cut("  const removed=k=>", 'delete p.hotbar[k]; });') + '}', ctx); ctx.N(p);
assert.deepStrictEqual(Object.keys(p.hotbar), ['2']); assert.deepStrictEqual(p.bagPolicy, { '젤로피': 'sell', '선물상자': 'keep' }); assert.deepStrictEqual(p.sellLocked, {});
// 펫 장신구 두 가지는 한국 서버 이름으로
for (const [a, b] of [['배낭', '책가방'], ['로커 안경', '메뚜기 안경']]) { assert(!items[a] && items[b].type === '펫장신구'); assert.strictEqual(ctx.K(a), b); }
console.log('OK - 지운 물건 61종 → 선물상자');
