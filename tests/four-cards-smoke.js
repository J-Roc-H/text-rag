'use strict';
// 원작에는 있으나 게임에 없던 카드 4종과 잠정 이름 몬스터 3종의 이름 확정 (2026-12-31)
const assert = require('assert'), fs = require('fs'), path = require('path'), vm = require('vm');
const { extractFunction, html, items, runCalcStats, makePlayer, makeDB } = require('./_item-effect-harness');
const data = f => JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'source', f), 'utf8'));
const src = fs.readFileSync(path.join(__dirname, '..', 'source', 'item-effects.js'), 'utf8'), monsters = data('data/db-monsters.json'), DB = makeDB(items);
const wear = (card, over) => { const p = Object.assign(makePlayer(null), over); p.equip = { 무기: card ? `나이프 [3] <${card}>` : '나이프 [3]' }; return runCalcStats(DB, { player: p }); };

// 1. 원작 몬스터가 0.04%로 떨어뜨리고 실제 사냥터에 나온다
const pilot = JSON.stringify(data('data/db-prt-pilot.json').maps);
for (const [id, name, card] of [['505', '팬저 고블린', '팬저 고블린 카드'], ['510', '로터자이로', '로터자이로 카드'], ['519', '퍼씰', '퍼씰 카드'], ['513', '펜다르크', '펜다르크 카드']]) {
  const m = monsters[id]; assert.strictEqual(m.name, name); assert.strictEqual(m.drops[card], 0.04); assert(!m._krPending); assert.strictEqual(items[card].type, '카드'); assert.strictEqual(items[card].target, '무기');
  assert.deepStrictEqual(Object.values(monsters).filter(x => card in x.drops).length, 1); assert(new RegExp(`\\[${id},\\d+\\]`).test(pilot), name + ' 출현');
}
// 2. 효과
const base = wear(null), c = n => wear(n).itemEffects.combat;
for (const [n, r] of [['팬저 고블린', '악마'], ['로터자이로', '어류']]) { assert.strictEqual(c(n).critDmgPct, 10); assert.deepStrictEqual(c(n).critRace, { [r]: 7 }); }
{
  const s = wear('퍼씰'); assert.strictEqual(s.hit - base.hit, 10); assert.strictEqual(s.flee - base.flee, 3); assert(!s.itemEffects.combat.critRace);
  for (const job of ['복사', '프리스트', '몽크', '하이프리스트']) assert.deepStrictEqual(wear('퍼씰', { job }).itemEffects.combat.critRace, { 언데드: 9, 악마: 9 }, job);
  assert(!wear('퍼씰', { job: '마법사' }).itemEffects.combat.critRace);
}
assert(JSON.stringify(wear('펜다르크').itemEffects).includes('"인간형"')); assert(src.includes('killGain'));
// 3. 옛 이름으로 쌓인 처치·조우 기록을 합쳐 옮긴다. 두 번 불러도 같다
{
  const ctx = {}; vm.createContext(ctx);
  vm.runInContext(html.slice(html.indexOf('const MONSTER_NAME_ALIASES'), html.indexOf('function migrateMonsterLedger')) + extractFunction(html, 'function migrateMonsterLedger(ledger){') + '\nthis.f=migrateMonsterLedger;this.A=MONSTER_NAME_ALIASES;', ctx);
  const k = { '씰': 3, '퍼씰': 2, '펜다크': 1, '포링': 7 }; ctx.f(k); ctx.f(k); assert.deepStrictEqual(k, { '퍼씰': 5, '포링': 7, '펜다르크': 1 }); ctx.f(undefined);
  const names = new Set(Object.values(monsters).map(m => m.name)); for (const [o, n] of Object.entries(ctx.A)) assert(!names.has(o) && names.has(n), o);
  assert(/migrateMonsterLedger\(p\.killCount\); migrateMonsterLedger\(p\.seenCount\);/.test(extractFunction(html, 'function normalizeSave(p){')));
}
// 4. 퍼씰이 재료인 세트 2개의 재료가 모두 게임에 있다
const sets = data('data/db-combos.json').combos.filter(x => x.requiredItems.some(r => r.aegisName === 'Fur_Seal_Card')); assert.strictEqual(sets.length, 2);
for (const s of sets) for (const r of s.requiredItems) assert(items[r.textragKey], r.aegisName);
console.log('OK - 카드 4종 추가·몬스터 이름 확정·기록 이관');
