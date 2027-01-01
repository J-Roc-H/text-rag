'use strict';
// 원작에서 몬스터가 떨어뜨리는데 게임에 없거나 효과 없는 임시 이름으로 떨어지던 장비 (2026-12-31)
const assert = require('assert'), fs = require('fs'), path = require('path'), vm = require('vm');
const { extractFunction, html, items } = require('./_item-effect-harness');
const data = f => JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'source', f), 'utf8'));
const mons = data('data/db-monsters.json'), ref = data('reference/rathena-pre-re/equip-drops.json');

// 1. 드롭 확률이 원작과 같다. 카드만 게임 공통 0.04%
let n = 0; const all = new Set();
for (const [id, d] of Object.entries(ref.drops)) for (const [k, [, rate]] of Object.entries(d)) {
  assert(ref.pairs[id] && items[k], id + k); assert(!items[k]._stub && !items[k]._krPending, k);
  assert.strictEqual(mons[id].drops[k], k.endsWith('카드') ? 0.04 : rate, `${mons[id].name} ${k}`); n++; all.add(k);
}
assert(n >= 104 && all.size >= 70, `${n} ${all.size}`);
// 기준 자료 밖의 몬스터가 새 장비를 다른 확률로 떨어뜨리지 않는다(이미 다른 몬스터가 떨어뜨리던 장비는 제외)
for (const k of ['천사의 재래', '생존의 망토', '골든 메이스', '송곳', '유리구두']) for (const [id, m] of Object.entries(mons)) if (k in m.drops) assert(ref.drops[id] && ref.drops[id][k], m.name + k);

// 2. 임시 이름은 아이템·드롭·채집에서 사라지고, 가진 것은 진짜 장비로 바뀐다. 두 번 불러도 같다
const ctx = { DB: { items } }; vm.createContext(ctx);
vm.runInContext([html.slice(html.indexOf('const ITEM_KEY_ALIASES'), html.indexOf('function canonicalItemName')), extractFunction(html, 'function canonicalItemName(baseName){'),
  extractFunction(html, 'function buildEquipKey(baseName, slots, cards, refine){'), extractFunction(html, 'function migrateItemKey(key){'), 'this.A = ITEM_KEY_ALIASES;'].join('\n'), ctx);
const OLD = { '천사의 강림': '천사의 재래', '천사의 온정': '천사의 온기', '천사의 키스': '천사의 입맞춤', '닌자의 띠': '시노비의 허리띠', '서바이벌의 클랙': '생존의 망토', '본 완드': '해골 지팡이',
  '아이스픽': '송곳', '엔젤릭 체인': '천사의 머리띠', '돌 화살': '암석 화살', '센티멘탈 리프': '풀잎', '센티멘탈 플라워': '꽃잎', 'Steel Arrow': '강철의 화살' };
const gather = JSON.stringify(data('data/db-gathering.json'));
for (const [o, k] of Object.entries(OLD)) {
  assert.strictEqual(ctx.migrateItemKey(o), k); assert.strictEqual(ctx.migrateItemKey(k), k); assert(!items[o] && items[k], o); assert(!gather.includes(`"${o}"`));
  assert(!Object.values(mons).some(m => o in m.drops), o);
}
assert.strictEqual(ctx.migrateItemKey('블루 코이프[1]'), '코이프 [1]'); assert.strictEqual(ctx.migrateItemKey('아이스픽[1]'), '송곳 [1]');
// 이름표에 있는 옛 이름은 [N]을 떼도 남은 아이템과 겹치지 않는다
for (const k of Object.keys(items)) assert(!ctx.A[k.replace(/\s?\[\d\]$/, '')], k);

// 3. 실제 드롭 함수가 진짜 장비를 넣는다. 퀘스트 재료 수갑은 크루이저가 그대로 떨어뜨린다
{
  const c = { DB: { items }, G: {}, ensureSettings: () => ({ dropRate: 1, cardRate: 1 }), getItemDropBonus: () => 0, rollCardKillZeny: () => 0,
    getCardKillDrops: () => [], returnerMult: () => 1, registerLegacyAutoPickup() {}, recordCombatEvent() {}, window: {} };
  vm.createContext(c); vm.runInContext('Math.random=()=>0;' + extractFunction(html, 'function monsterDropRate(') + '\n' + extractFunction(html, 'function rollDrops(p, mon, opts, stats){') + ';this.roll=rollDrops;', c);
  const got = name => { const p = { inventory: {} }; c.roll(p, Object.values(mons).find(m => m.name === name), { silent: true }, {}); return Object.keys(p.inventory).map(k => k.replace(/ \[\d\]$/, '')); };
  assert(got('보컬').includes('천사의 재래')); assert(got('시노비').includes('시노비의 허리띠')); assert(got('황금도둑벌레').includes('골든 메이스')); assert(got('래글러').includes('레글러 카드'));
  assert(got('제롬').includes('족쇄') && !got('제롬').includes('수갑')); assert(got('크루이저').includes('수갑'));
}
console.log(`OK - 원작 장비 드롭 ${n}줄·${all.size}종, 임시 이름 이관`);
