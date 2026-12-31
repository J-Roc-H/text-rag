'use strict';
// 재료가 모두 게임에 있는데 작동하지 않던 세트 50개와 픽키(알) 카드 (2026-12-31)
const assert = require('assert'), fs = require('fs'), path = require('path'), vm = require('vm');
const { html, items, runCalcStats, makePlayer, makeDB } = require('./_item-effect-harness');
const data = f => JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'source', f), 'utf8'));
const src = fs.readFileSync(path.join(__dirname, '..', 'source', 'item-effects.js'), 'utf8');
const combos = data('data/db-combos.json').combos, monsters = data('data/db-monsters.json'), by = id => combos.find(c => c.id === 'rathena-pre-' + id);
const DB = makeDB(Object.assign({}, items, { 시험틀: { type: '무기', atk: 1, wType: '단검', weaponLv: 1, slots: 9 } }), combos);

// 세트 재료를 실제 아이템으로 입힌다. 카드는 시험틀에 꽂고, 화살은 인벤토리에 넣는다. skip: 빼 볼 재료 순번, refine: 부위별 제련도
function dress(set, over, skip, refine) {
  const p = Object.assign(makePlayer(null), over); p.equip = {}; p.inventory = {}; const cards = [], acc = ['악세1', '악세2'];
  set.requiredItems.forEach((r, i) => {
    if (i === skip) return; const k = r.textragKey, it = items[k]; assert(it, k);
    if (it.type === '카드') cards.push(k.replace(/ 카드$/, ''));
    else if (it.ammo) p.inventory[k] = 10;
    else { const slot = it.type === 'Accessory' ? acc.shift() : it.type; assert(slot && !p.equip[slot], k + ' 부위 겹침'); p.equip[slot] = (refine && refine[slot] ? '+' + refine[slot] + ' ' : '') + k; if (slot === '무기') p.weaponType = it.wType; }
  });
  if (cards.length) p.equip['무기'] = '시험틀 [9] <' + cards.join(', ') + '>';
  return p;
}
const stats = p => runCalcStats(DB, { player: p });
const mine = (s, id) => s.itemEffects.ledger.filter(e => e.sourceId === id);

// 1. 작동하는 세트 93개: 다 갖추면 켜지고, 하나라도 빠지면 꺼진다
const on = combos.filter(c => c.status === 'verified'), made = on.filter(c => c.fields);
assert.strictEqual(on.length, 93); assert.strictEqual(made.length, 50);
const keys = new Set(['cond', 'if', 'calc', 'autoBuff', 'hitStatus', 'hurtStatus', 'hitSpell', 'hurtSpell', 'killGain', 'killDrop', 'comaRace']);
for (const c of on) {
  const over = { job: '로그', dex: 99, skills: { '스트립 아머': 5 } }, s = stats(dress(c, over, -1, { 무기: 10, 걸칠것: 10, 방패: 1, 투구_상단: 1 }));
  assert(mine(s, c.id).length, c.id + ' 안 켜짐');
  c.requiredItems.forEach((r, i) => assert.strictEqual(mine(stats(dress(c, over, i)), c.id).length, 0, c.id + ' ' + r.textragKey + ' 없이 켜짐'));
  assert(mine(s, c.id).every(e => e.sourceType === 'combo' && / 세트$/.test(e.source)), c.id + ' 이름');
  if (!c.fields) continue;
  (function walk(f) { for (const k of Object.keys(f)) if (!keys.has(k)) assert(src.includes("'" + k + "'") || src.includes('.' + k), c.id + ' 읽는 곳 없는 필드 ' + k); (f.cond || []).forEach(walk); (f.autoBuff || []).forEach(b => walk(b.give)); })(c.fields);
}
// 2. 같은 세트의 다른 판본은 겹쳐 적용되지 않는다
for (const [a, b] of [['0002-01', '0002-02'], ['0012-01', '0014-01']]) { const s = stats(dress(by(a))); assert(mine(s, by(a).id).length && !mine(s, by(b).id).length, a); }
assert.strictEqual(combos.filter(c => c.status === 'runtime-blocked').length, 8);
assert.deepStrictEqual(combos.filter(c => c.status === 'unsupported').map(c => c.notWorking), [['이동 속도 증가'], ['처치 시 호박 파이 획득']]);
// 3. 제련도 계산식
{
  const c = (id, r) => { const o = { matk: 0, matkPct: 0, def: 0, mdef: 0, 무: 0 }; mine(stats(dress(by(id), null, -1, r)), by(id).id).forEach(e => { if (e.key === 'elemReduce') o.무 = e.value['무속성']; else if (e.key in o) o[e.key] = e.value; }); return o; };
  assert.strictEqual(c('0010-01', { 무기: 7 }).matk, 70); assert.strictEqual(c('0010-01').matk, 0);
  assert.strictEqual(c('0012-01', { 무기: 8, 걸칠것: 4 }).matkPct, 3); assert.strictEqual(c('0012-01', { 무기: 10, 걸칠것: 10 }).matkPct, 5);
  assert.strictEqual(c('0012-01', { 걸칠것: 4 }).무, 12); assert.strictEqual(c('0012-01', { 걸칠것: 10 }).무, 30);
  assert.strictEqual(c('0026-01').def, 2); assert.strictEqual(c('0026-01', { 방패: 4, 투구_상단: 3 }).def, -5); assert.strictEqual(c('0026-01', { 방패: 4, 투구_상단: 3 }).mdef, 12);
}
// 4. 직업·능력치 조건
{
  const f = (id, over) => mine(stats(dress(by(id), over)), by(id).id).map(e => e.key);
  assert(!f('0039-01', { dex: 69 }).includes('spCostRatePct')); assert(f('0039-01', { dex: 70 }).includes('spCostRatePct'));
  for (const [id, jobs, key] of [['0085-01', ['몽크', '챔피언'], 'spCostRatePct'], ['0095-01', ['크루세이더', '팔라딘'], 'armorElement'], ['0083-01', ['바드', '클로운', '댄서', '집시'], 'hurtSpell'], ['0075-01', ['로그', '스토커'], 'spCostRatePct']]) {
    for (const job of jobs) assert(f(id, { job }).includes(key), id + job); assert(!f(id, { job: '마법사' }).includes(key), id);
  }
  // 원작 확률이 음수인 인티미데이트 자동 시전은 발동하지 않는다
  assert(!JSON.stringify(by('0075-01').fields).includes('인티미데이트'));
}
// 5. 화살 세트: 활이 실제로 쓰는 첫 화살만 센다
{
  const c = by('0021-01'), p = dress(c); assert.strictEqual(mine(stats(p), c.id)[0].value, 50);
  p.inventory = { '수정 화살': 5, '강철의 화살': 5 }; assert.strictEqual(mine(stats(p), c.id).length, 0); p.inventory = { '수정 화살': 0, '강철의 화살': 5 }; assert.strictEqual(mine(stats(p), c.id).length, 1);
}
// 6. 전장 세트: 원작처럼 「모든 종족」과 「인간형」을 더한 뒤 한 번 적용한다
const ctx = { console, Math }; vm.createContext(ctx); vm.runInContext(src + '\nthis.cut=applyIncomingItemReduction; this.heal=healPowerMul;', ctx);
{
  const s = stats(dress(by('0050-01'))), hit = race => ctx.cut(1000, { attackerRace: race, attackerName: '-', kind: 'physical' }, s), own = s.cardRaceDmgReduce['인간형'] - 300;
  assert(own > 0 && own < 10); assert.strictEqual(Math.round(hit('인간형')), 1000 - own * 10); assert.strictEqual(hit('동물'), 4000);
  const plain = stats(dress(by('0050-01'), null, 0)); assert.strictEqual(ctx.cut(1000, { attackerRace: '동물', kind: 'physical' }, plain), 1000);
}
// 7. 스킬별 받는 회복량
{
  const s = stats(dress(by('0046-01'))); assert.strictEqual(+ctx.heal(s, '포션 피쳐', true).toFixed(4), 1.21); assert.strictEqual(+ctx.heal(s, '힐', true).toFixed(4), 1.1); assert.strictEqual(ctx.heal(s, '힐'), 1);
  assert(/healPowerMul\(s,'포션 피쳐',true\)/.test(html));
}
// 8. 그린 페러스 카드가 재료다(원작 4381). 레드 페러스(4380)로는 켜지지 않는다
assert(by('0083-01').requiredItems.some(r => r.textragKey === '그린 페러스 카드')); assert(!JSON.stringify(combos.map(c => c.requiredItems)).includes('"레드 페러스 카드"'));
// 9. 픽키(알) 카드
{
  const k = '픽키(알) 카드', p = makePlayer({ 갑옷: '코튼셔츠 [1] <픽키(알)>' }), q = makePlayer({ 갑옷: '코튼셔츠 [1]' });
  assert.strictEqual(items[k].target, '갑옷'); assert.strictEqual(items[k].vit, 1); assert.strictEqual(items[k].maxHp, 100); assert.strictEqual(stats(p).vit - stats(q).vit, 1);
  assert.deepStrictEqual(Object.values(monsters).filter(m => k in m.drops).map(m => [m.name, m.drops[k]]), [['픽키(알)', 0.04]]);
  assert(!('픽키 카드' in monsters['506'].drops));
}
// 10. 이미 작동하는 카드에 「아직 작동 안 함」 안내가 남지 않는다
for (const [k, v] of Object.entries(items)) assert(!/아직 작동 안 함/.test(v.desc || '') || v.notWorking, k + ' 낡은 안내');
console.log('OK - 세트 93개 발동·판본 중복·제련식·조건·화살·전장 피해·회복, 픽키(알) 카드');
