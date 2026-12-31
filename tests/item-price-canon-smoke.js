'use strict';
// 잡템·재료의 판매가·무게가 원작 기준표와 같은지, 상점에서 사서 되팔아 남는 물건이 없는지 (2026-12-31)
const assert = require('assert'), fs = require('fs'), path = require('path');
const data = f => JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'source', f), 'utf8'));
const items = data('data/db-items.json'), ref = data('reference/rathena-pre-re/item-prices.json').items;
const shop = new Set(Object.values(data('data/db-shops.json')).flat().concat(Object.values(data('data/db-npcs.json')).flatMap(n => n.sells || [])).filter(k => items[k]));

for (const [k, [, , buy, sell, weight]] of Object.entries(ref)) {
  assert.deepStrictEqual([items[k].sell, items[k].weight], [sell, weight], k);
  if (shop.has(k)) assert.strictEqual(items[k].buy, buy, `상점 가격 ${k}`);
}
// 디스카운트 10(-24%)으로 사서 오버챠지 10(+24%)으로 팔아도 남으면 안 된다
const KNOWN = ['클럽'];   // 무기 가격은 아직 원작과 대조하지 않았다
for (const k of shop) if (!KNOWN.includes(k)) assert(Math.floor((items[k].buy || 0) * 0.76) >= Math.floor((items[k].sell || 0) * 1.24), `되팔면 남는다: ${k}`);
assert.deepStrictEqual([items['에르늄'].sell, items['황금'].sell, items['수갑'].buy], [550, 100000, 658]);
assert(Object.keys(ref).length >= 450);
console.log(`OK - 잡템·재료 ${Object.keys(ref).length}종 가격·무게, 상점 ${shop.size}종`);
