'use strict';
// 같은 원작 카드의 다른 표기 10장 통합과, 원작 짝이 없는 카드 35장 (2026-12-31)
const assert = require('assert'), fs = require('fs'), path = require('path'), vm = require('vm');
const { extractFunction, html, items, runCalcStats, makePlayer, makeDB } = require('./_item-effect-harness');
const data = f => JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'source', f), 'utf8'));
const ctx = { DB: { items } }; vm.createContext(ctx);
vm.runInContext([html.slice(html.indexOf('const ITEM_KEY_ALIASES'), html.indexOf('function canonicalItemName')), extractFunction(html, 'function canonicalItemName(baseName){'),
  extractFunction(html, 'function buildEquipKey(baseName, slots, cards, refine){'), extractFunction(html, 'function migrateItemKey(key){'), 'this.A = ITEM_KEY_ALIASES;'].join('\n'), ctx);
const MERGED = { '와일드로즈': 'Wild_Rose_Card', '스카이 페티트': 'Petit__Card', '그린 페티트': 'Petit_Card', '쉘피쉬': 'Shellfish_Card', '스팀 고블린': 'Steam_Goblin_Card',
  '피치 트리': 'Live_Peach_Tree_Card', '에이션트 미라': 'Ancient_Mummy_Card', '가름': 'Garm_Card', '언그라이언트': 'Ungoliant_Card', '폐수 난로': 'Waste_Stove_Card' };
const ref = data('reference/rathena-pre-re/card-scripts.json').cards, monsters = Object.values(data('data/db-monsters.json')), combos = data('data/db-combos.json').combos;
const drops = k => monsters.filter(m => k in m.drops).map(m => m.name);

// 1. 가진 카드·장비에 박힌 카드가 모두 원작 카드로 바뀐다. 두 번 불러도 같다
for (const [o, aegis] of Object.entries(MERGED)) {
  const to = ctx.A[o + ' 카드']; assert.strictEqual(ref[to].aegis, aegis, o); assert(!items[o + ' 카드'] && items[to].type === '카드'); assert.deepStrictEqual(drops(o + ' 카드'), []);
  const bare = to.replace(/ 카드$/, ''), key = ctx.migrateItemKey(`+7 나이프 [3] <${o}, 드레이크>`);
  assert.strictEqual(key, `+7 나이프 [3] <${bare}, 드레이크>`); assert.strictEqual(ctx.migrateItemKey(key), key); assert.strictEqual(ctx.migrateItemKey(o + ' 카드'), to);
}
// (「출입 카드」는 카드가 아니라 장신구 「연구소 출입카드」의 옛 이름)
// 앞서 정리한 빈 카드도 박힌 채로 이관된다. 이름표의 카드 짝은 모두 카드로 끝난다
assert.strictEqual(ctx.migrateItemKey('나이프 [3] <드롭스>'), '나이프 [3] <드롭프스>');
for (const [o, c] of Object.entries(ctx.A)) if (o.endsWith(' 카드') && o !== '출입 카드') assert(c.endsWith(' 카드') && items[c], o);
assert.strictEqual(ctx.migrateItemKey('+4 헬름 [1] <지어스>'), '+4 헬름 [1] <가이아스>'); assert.strictEqual(ctx.migrateItemKey('키키모라 카드'), '우자스 카드');
// 카드가 아닌 옛 이름과 같은 글자가 박혀 있어도 건드리지 않는다
assert.strictEqual(ctx.migrateItemKey('나이프 [3] <안경>'), '나이프 [3] <안경>');
assert.deepStrictEqual(['조개', '하티', '고블린스팀라이더'].map(n => Object.keys(monsters.find(m => m.name === n).drops).find(k => k.endsWith(' 카드'))), ['조개 카드', '하티 카드', '고블린스팀라이더 카드']);

// 2. 이관한 장비에서 원작 효과가 실제로 난다
{
  const DB = makeDB(items), wear = k => { const p = makePlayer(null); p.equip = { 무기: k }; return runCalcStats(DB, { player: p }); };
  const s = wear(ctx.migrateItemKey('나이프 [3] <쉘피쉬>')), base = wear('나이프 [3]');
  assert.strictEqual(s.itemEffects.combat.mobAtk['게'], 30); assert.strictEqual(s.itemEffects.pending.length, 0); assert(s.baseAtk + s.weaponAtk > base.baseAtk + base.weaponAtk);
  // 3. 원작 짝이 없는 카드는 효과가 없고, 설명도 그렇게 말한다. 은총받은 자만 명중 +15가 작동한다
  const none = Object.keys(items).filter(k => items[k].type === '카드' && !ref[k]); assert.strictEqual(none.length, 33);
  for (const k of none) {
    const hit = wear(`나이프 [3] <${k.replace(/ 카드$/, '')}>`); const diff = ['str', 'agi', 'vit', 'int', 'dex', 'luk', 'hit', 'flee', 'maxHp', 'maxSp', 'baseAtk', 'weaponAtk', 'matk', 'hardDef'].filter(f => hit[f] !== base[f]);
    if (k === '은총받은 자 카드') { assert.deepStrictEqual(diff, ['hit']); assert(items[k].desc.includes('명중 +15')); } else { assert.deepStrictEqual(diff, [], k); assert(/효과가 없/.test(items[k].desc), k); }
  }
}
// 4. 세트 자료가 가리키는 카드는 모두 존재하고, 와일드 로즈는 실제로 떨어지는 카드를 가리킨다
for (const c of combos) for (const r of c.requiredItems) if (r.textragKey) assert(items[r.textragKey], c.id + r.textragKey);
assert.strictEqual(combos.filter(c => c.requiredItems.some(r => r.textragKey === '와일드 로즈 카드')).length, 2); assert(drops('와일드 로즈 카드').length);
console.log('OK - 같은 원작 카드 통합·박힌 카드 이관·짝 없는 카드 설명');
