'use strict';
// 펫 2단계 — 알 보관·부화·교체, 첫 펫 바꾸기, 장신구, 예전 세이브 (계획_펫2단계_v0.1 작업 2·6). 실제 자료로 돌린다.
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const ROOT = path.join(__dirname, '..', 'source');
const load = (n) => JSON.parse(fs.readFileSync(path.join(ROOT, 'data', n), 'utf8').replace(/^\uFEFF/, ''));
const DB = { pets: load('db-pets.json'), items: load('db-items.json'), petTalk: load('db-pet-talk.json') };
const SRC = fs.readFileSync(path.join(ROOT, 'companion.js'), 'utf8');
const HOUR = 3600 * 1000, INC = '휴대용 알 부화기';

function env(inventory) {
  const ctx = { DB, log: () => {}, notify: () => {} };
  vm.createContext(ctx); vm.runInContext(SRC, ctx);
  const p = { inventory: Object.assign({}, inventory), quests: {} };
  ctx.companionNormalize(p);
  return { ctx, p, c: p.companions };
}
const plain = (x) => JSON.parse(JSON.stringify(x));

{ // no_incubator_no_change
  const { ctx, p, c } = env({});
  ctx.companionAddEgg(p, 'PORING');
  const before = plain(p);
  assert.strictEqual(ctx.companionHatch(p, 0, 1000), false);
  assert.deepStrictEqual(plain(p), before);
  assert.strictEqual(c.pet, null);
}
{ // hatch_uses_incubator · one_active · return_keeps_intimacy
  const { ctx, p, c } = env({ [INC]: 2 });
  ctx.companionAddEgg(p, 'PORING'); ctx.companionAddEgg(p, 'DROPS');
  assert.strictEqual(ctx.companionHatch(p, 5, 0), false, '없는 알은 인큐베이터를 쓰지 않음');
  assert.strictEqual(p.inventory[INC], 2);
  assert.strictEqual(ctx.companionHatch(p, 0, 0), true);
  assert.strictEqual(p.inventory[INC], 1);
  assert.strictEqual(c.pet.key, 'PORING');
  assert.strictEqual(c.pet.intimacy, DB.pets.pets.PORING.intimacy.start);
  c.pet.intimacy = 700;
  assert.strictEqual(ctx.companionHatch(p, 0, 1000), true);
  assert.strictEqual(c.pet.key, 'DROPS');
  assert.strictEqual(c.eggs.length, 1);
  assert.strictEqual(c.eggs[0].key, 'PORING');
  assert.strictEqual(c.eggs[0].intimacy, 700);
  assert(!(INC in p.inventory), '다 쓴 인큐베이터는 가방에서 지움');
}
{ // egg_frozen: 12시간이 지나도 알 속 펫은 그대로, 부화한 뒤부터 시간이 흐른다
  const { ctx, p, c } = env({ [INC]: 1, '사과 쥬스': 50 });
  ctx.companionAddEgg(p, 'PORING').hunger = 60;
  ctx.companionAdvance(p, 12 * HOUR);
  assert.strictEqual(c.eggs[0].hunger, 60);
  assert.strictEqual(p.inventory['사과 쥬스'], 50);
  ctx.companionHatch(p, 0, 12 * HOUR);
  ctx.companionAdvance(p, 12 * HOUR);
  assert.strictEqual(c.pet.hunger, 60, '알 속 시간이 부화 뒤 한꺼번에 흐르지 않음');
}
function withStarter(ctx, p) {
  p.companions.starterRoll = ['PORING', 'ISIS', 'ALICE'];
  assert.strictEqual(ctx.companionChooseStarter(p, 'PORING', 0), true);
}
{ // swap_only_starter: 다른 펫을 데리고 있어도 노인은 알 속의 첫 펫만 거둔다
  const { ctx, p, c } = env({ [INC]: 1 });
  withStarter(ctx, p);
  ctx.companionAddEgg(p, 'DROPS');
  ctx.companionHatch(p, 0, 1000);
  assert.strictEqual(c.pet.key, 'DROPS');
  assert.strictEqual(ctx.companionVisitElder(p, 2000), 'offer');
  assert.strictEqual(ctx.companionSwapStarter(p, 'ISIS', 2000), true);
  assert.strictEqual(c.pet.key, 'DROPS', '데리고 있던 펫은 그대로');
  assert.deepStrictEqual(c.eggs.map((e) => [e.key, e.starter]).join(), 'ISIS,true');
  assert(c.starterOffer.eggs.includes('PORING'));
}
{ // 첫 동료보다 먼저 길들인 펫이 있어도 첫 동료를 받을 수 있고, 두 번 받지는 못한다
  const { ctx, p, c } = env({ [INC]: 1 });
  ctx.companionAddEgg(p, 'DROPS'); ctx.companionHatch(p, 0, 0);
  p.quests.tut_05 = { state: 'done' };
  ctx.TUTORIAL_QUESTS = { tut_06: {} };
  ctx.companionNormalize(p);
  assert.strictEqual(p.quests.tut_06.state, 'available');
  withStarter(ctx, p);
  assert.strictEqual(c.pet.key, 'PORING');
  assert.strictEqual(c.eggs[0].key, 'DROPS');
  ctx.companionReturnToEgg(p, 1000);
  ctx.companionBeginStarter(p, Math.random);
  assert(!c.starterRoll, '첫 펫이 알 속에 있어도 다시 굴리지 않음');
}
{ // 펫이 낀 장신구도 바뀐 이름을 따른다(빨간 머플러 → 붉은색 머플러). 빼면 그 이름으로 가방에 들어온다
  const { ctx, p } = env({});
  ctx.migrateItemKey = (k) => (k === '빨간 머플러' ? '붉은색 머플러' : k);
  p.companions.pet = { key: 'SMOKIE', intimacy: 500, hunger: 50, lastAt: 5, equip: '빨간 머플러' };
  ctx.companionNormalize(p); ctx.companionNormalize(p);
  assert.strictEqual(p.companions.pet.equip, '붉은색 머플러');
  assert(ctx.companionUnequipAccessory(p) && p.inventory['붉은색 머플러'] === 1);
}
{ // legacy_twice: v9.30 세이브(표시 없는 펫 + 맡긴 알)를 두 번 불러도 그대로
  const { ctx } = env({});
  const p = { inventory: { 'Tropical Banana': 2, '열대의 바나나': 1 }, quests: { tut_06: { state: 'done' } }, hotbar: { 1: { type: 'item', name: 'Tropical Banana' } },
    companions: { pet: { key: 'PORING', intimacy: 640, hunger: 50, lastAt: 5 }, starterOffer: { eggs: ['ISIS', 'ALICE'], expiresAt: 9e9, swapped: false }, advice: { on: true, quietUntil: 0, lastSaid: {} } } };
  ctx.companionNormalize(p); const once = plain(p);
  ctx.companionNormalize(p); assert.deepStrictEqual(plain(p), once);
  assert.deepStrictEqual(once.companions.pet, { key: 'PORING', intimacy: 640, hunger: 50, lastAt: 5 });
  assert.strictEqual(once.inventory['열대의 바나나'], 3);
  assert.strictEqual(once.hotbar[1].name, '열대의 바나나');
  assert.strictEqual(ctx.companionVisitElder(p, 1000), 'offer', '예전 세이브의 펫은 첫 펫');
}
{ // worn_accessory_returned
  const { ctx } = env({});
  const p = { inventory: { '+3 꼭지': 1 }, equip: { 갑옷: '+4 실크 리본', 무기: '나이프' } };
  ctx.companionNormalize(p);
  assert.strictEqual(p.equip.갑옷, null);
  assert.strictEqual(p.equip.무기, '나이프');
  assert.deepStrictEqual(plain(p.inventory), { '꼭지': 1, '실크 리본': 1 });
}
{ // 장신구: 맞는 펫만, 알에 넣어도 유지, 빼면 가방으로
  const { ctx, p, c } = env({ [INC]: 2, '실크 리본': 1, '책가방': 1 });
  ctx.companionAddEgg(p, 'LUNATIC'); ctx.companionHatch(p, 0, 0);
  assert.strictEqual(ctx.companionEquipAccessory(p), true);
  assert.strictEqual(c.pet.equip, '실크 리본');
  assert.strictEqual(p.inventory['책가방'], 1);
  assert.strictEqual(ctx.companionEquipAccessory(p), false, '두 번 끼우지 않음');
  ctx.companionReturnToEgg(p, 0); ctx.companionHatch(p, 0, 0);
  assert.strictEqual(c.pet.equip, '실크 리본');
  assert.strictEqual(ctx.companionUnequipAccessory(p), true);
  assert.strictEqual(p.inventory['실크 리본'], 1);
}
console.log('companion-egg-smoke OK');
