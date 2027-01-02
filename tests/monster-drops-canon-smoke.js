'use strict';
// 몬스터 드롭이 원작 기준표와 같은지 전수 대조 (2026-12-31)
const assert = require('assert'), fs = require('fs'), path = require('path');
const { items } = require('./_item-effect-harness');
const data = f => JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'source', f), 'utf8'));
const mons = data('data/db-monsters.json'), ref = data('reference/rathena-pre-re/monster-drops.json');
const equip = data('reference/rathena-pre-re/equip-scripts.json').items;
const tame = new Set(Object.values(data('data/db-pets.json').pets).map(p => p.tameItem).filter(Boolean));

// 1. 기준표의 줄은 모두 원작 확률로 떨어지고, 기준표에 없는 드롭은 keep에 적힌 것뿐이다
let n = 0;
for (const [id, d] of Object.entries(ref.drops)) {
  const have = mons[id].drops, keep = new Set(ref.keep[id] || []);
  for (const [k, [, rate]] of Object.entries(d)) {
    n++; assert(items[k], k);
    if (items[k].type === '카드') assert.strictEqual(have[k], 0.04, `${mons[id].name} ${k}`);
    else if (tame.has(k)) assert(have[k] >= rate, `${mons[id].name} ${k}`);
    else assert(Math.abs(have[k] - rate) < 0.006, `${mons[id].name} ${k}: ${have[k]} ≠ ${rate}`);
  }
  for (const k of Object.keys(have)) assert(d[k] || keep.has(k), `원작에 없는 드롭: ${mons[id].name} ${k}`);
}
assert(Object.keys(ref.pairs).length >= 460 && n >= 2500, `${n}`);
for (const m of Object.values(mons)) for (const [k, r] of Object.entries(m.drops)) assert(r > 0 && r <= 100, `${m.name} ${k} ${r}`);

// 2. 이번에 고친 대표 오류
const d = id => mons[id].drops;
assert(d(240)['어쌔신크로스 카드'] && !d(240)['에레메스 가일 카드'], '에레메스(보스)');
assert(d(242)['하이프리스트 카드'] && !d(242)['마가레타 소린 카드'], '마가레타(보스)');
assert(!d(329)['어쌔신크로스 카드'] && !d(332)['하이프리스트 카드'], '일반형은 보스 카드를 떨어뜨리지 않는다');
assert(!d(214)['무라사메'] && d(214)['신선초 카드'], '신선초'); assert.strictEqual(d(353)['수갑'], 35);

// 3. 떨어지는 장비가 대여용 복제품(_C 등)이 아니다
for (const m of Object.values(mons)) for (const k of Object.keys(m.drops)) if (equip[k]) assert(!/_[CIP]$/.test(equip[k].aegis), `${m.name} ${k} ${equip[k].aegis}`);
assert.strictEqual(items['랜스'].atk, 185); assert(!items['랜스'].sizeAtk);
// 4. 게임에 없어 못 떨어뜨리는 원작 드롭은 2027-01-02에 넣은 몬스터의 것뿐이다(아이템을 만들면 여기서 뺀다)
assert.deepStrictEqual(ref.missing, {}); // 원작 드롭 가운데 게임에 없는 물건이 없다
console.log(`OK - 원작 드롭 ${Object.keys(ref.pairs).length}종·${n}줄`);
