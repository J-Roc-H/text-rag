'use strict';
// 펫 2단계 — 원작 테이밍 (계획_펫2단계_v0.1 작업 3). 확률은 rAthena pet_catch_process_end(pet_legacy_formula: no).
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { extractFunction, html } = require('./_item-effect-harness.js');
const ROOT = path.join(__dirname, '..', 'source');
const load = (n) => JSON.parse(fs.readFileSync(path.join(ROOT, 'data', n), 'utf8').replace(/^\uFEFF/, ''));
const DB = { pets: load('db-pets.json'), items: load('db-items.json'), petTalk: load('db-pet-talk.json') };
const monsters = load('db-monsters.json');
const SRC = fs.readFileSync(path.join(ROOT, 'companion.js'), 'utf8');
const APPLE = '덜 익은 사과';
const mob = (name, pct) => ({ name, hp: 100, maxHp: 100, currentHp: pct });

function env(inventory, battles, roll) {
  const p = { inventory: Object.assign({}, inventory), quests: {}, totalKills: 0 };
  const M = Object.create(Math); M.random = () => roll;
  const ctx = { DB, Math: M, Date, setTimeout: () => {}, log: (t) => ctx.logs.push(t), logs: [], notify: () => {}, renderMonsters: () => {}, updateUI: () => {},
    ended: [], finishCombatRecord: (r) => ctx.ended.push(r), queued: [], G: { player: p, battles, autoHunt: false, itemCooldowns: {} } };
  ctx.queueManualCombatOverride = (type, name) => { if (!ctx.G.autoHunt || !ctx.G.battles.length) return false; ctx.queued.push(name); return true; };
  ctx.showCompanionModal = () => {};
  vm.createContext(ctx); vm.runInContext(SRC, ctx);
  vm.runInContext(extractFunction(html, 'function useItem(n,auto=false){'), ctx);
  ctx.companionNormalize(p);
  return { ctx, p, c: p.companions, G: ctx.G };
}

{ // rate_matches_original
  const { ctx } = env({}, [], 0), P = DB.pets.pets.PORING, I = DB.pets.pets.ISIS;
  assert.strictEqual(ctx.companionTameRate(P, mob('포링', 100)), 0.20);
  assert.strictEqual(ctx.companionTameRate(P, mob('포링', 50)), 0.30);
  assert.strictEqual(ctx.companionTameRate(P, mob('포링', 1)), 0.398);
  assert.strictEqual(ctx.companionTameRate(I, mob('이시스', 100)), 0.05);
}
{ // no_target_keeps_item · wrong_mob_keeps_item (전투 없음 · 다른 몬스터 · 이미 쓰러짐)
  for (const battles of [[], [mob('드롭프스', 50)], [mob('포링', 0)]]) {
    const { ctx, p, c } = env({ [APPLE]: 1 }, battles, 0);
    assert.strictEqual(ctx.useItem(APPLE), false);
    assert.strictEqual(p.inventory[APPLE], 1);
    assert.strictEqual(c.eggs.length, 0);
  }
}
{ // success_removes_mob_no_exp: HP가 가장 낮은 대상을 골라 그 몬스터만 사라지고 알이 생긴다
  const weak = mob('포링', 20), { ctx, p, c, G } = env({ [APPLE]: 2 }, [mob('포링', 90), weak, mob('드롭프스', 5)], 0);
  assert.strictEqual(ctx.useItem(APPLE), true);
  assert.strictEqual(p.inventory[APPLE], 1);
  assert(!G.battles.includes(weak)); assert.strictEqual(G.battles.length, 2);
  assert.strictEqual(c.eggs[0].key, 'PORING'); assert.strictEqual(c.eggs[0].starter, false);
  assert.strictEqual(p.totalKills, 0); assert.strictEqual(p.exp, undefined);
  assert.deepStrictEqual(Object.keys(p.inventory), [APPLE], '드롭 없음');
}
{ // 실패하면 재료만 줄고 몬스터는 남는다
  const { ctx, p, c, G } = env({ [APPLE]: 1 }, [mob('포링', 100)], 0.99);
  assert.strictEqual(ctx.useItem(APPLE), true);
  assert(!(APPLE in p.inventory)); assert.strictEqual(G.battles.length, 1); assert.strictEqual(c.eggs.length, 0);
}
{ // 마지막 몬스터를 길들이면 전투 기록을 닫는다
  const { ctx } = env({ [APPLE]: 1 }, [mob('포링', 100)], 0);
  ctx.useItem(APPLE); assert.deepStrictEqual(Array.from(ctx.ended), ['tamed']);
}
{ // 자동사냥 중 직접 쓰기: 대상이 있으면 다음 행동으로 예약, 없으면 예약하지 않는다
  const a = env({ [APPLE]: 1 }, [mob('포링', 100)], 0); a.G.autoHunt = true;
  assert.strictEqual(a.ctx.useItem(APPLE), true); assert.strictEqual(a.ctx.queued.length, 1); assert.strictEqual(a.p.inventory[APPLE], 1);
  const b = env({ [APPLE]: 1 }, [mob('드롭프스', 100)], 0); b.G.autoHunt = true;
  assert.strictEqual(b.ctx.useItem(APPLE), false); assert.strictEqual(b.ctx.queued.length, 0);
}
{ // auto_toggle: 켠 재료만, 가방에 있고 대상이 있을 때만
  const { ctx, p, c } = env({ [APPLE]: 1 }, [], 0), hit = [mob('포링', 100)];
  assert.strictEqual(ctx.companionAutoTameItem(p, hit), null, '기본은 끔');
  c.autoTame[APPLE] = true;
  assert.strictEqual(ctx.companionAutoTameItem(p, hit), APPLE);
  assert.strictEqual(ctx.companionAutoTameItem(p, [mob('드롭프스', 100)]), null);
  p.inventory = {}; assert.strictEqual(ctx.companionAutoTameItem(p, hit), null);
}
{ // offline_no_throw: 방치 표본은 Date.now를 바꿔 끼운다 → 던지지 않는다
  const { ctx, p, c } = env({ [APPLE]: 1 }, [], 0);
  c.autoTame[APPLE] = true;
  ctx.window = {}; const FakeDate = { now: () => 1 }; ctx.Date = FakeDate;
  assert.strictEqual(ctx.companionAutoTameItem(p, [mob('포링', 100)]), null);
}
{ // 물약 자동 사용(auto)으로는 재료가 쓰이지 않는다 · 인큐베이터를 눌러도 저절로 줄지 않는다
  const { ctx, p } = env({ [APPLE]: 1, '펫 인큐베이터': 1 }, [mob('포링', 1)], 0);
  assert.strictEqual(ctx.useItem(APPLE, true), false); assert.strictEqual(p.inventory[APPLE], 1);
  assert.strictEqual(ctx.useItem('펫 인큐베이터'), false); assert.strictEqual(p.inventory['펫 인큐베이터'], 1);
}
{ // 자료: 테이밍 26종 모두 재료 → 펫 → 게임 몬스터가 하나로 이어진다
  const { ctx } = env({}, [], 0), names = new Set(Object.values(monsters).map((m) => m.name));
  const tame = Object.keys(DB.items).filter((k) => DB.items[k].effect === 'tame');
  assert.strictEqual(tame.length, 26);
  for (const item of tame) {
    const d = DB.pets.pets[ctx.companionPetByTameItem(item)];
    assert(d && names.has(d.name), item); assert(d.captureRate > 0, item); assert(DB.items[d.food], item);
    assert(ctx.companionTameTarget(item, [mob(d.name, 100)]), item);
  }
}
{ // tame_drop_x3 (사용자 확정 2026-12-31): 재료 드롭은 원작의 3배. 어느 펫도 1만 처치(원작 카드 0.01%)보다 어렵지 않다
  const best = (item) => Math.max(...Object.values(monsters).map((m) => (m.drops || {})[item] || 0));
  const kills = {};
  for (const d of Object.values(DB.pets.pets)) {
    if ((DB.items[d.tameItem] || {}).effect !== 'tame') continue;
    kills[d.name] = Math.round(100 / best(d.tameItem) / (d.captureRate / 10000));
    assert(kills[d.name] < 10000, `${d.name}: ${kills[d.name]}`);
  }
  assert.strictEqual(kills['포링'], 333); assert.strictEqual(kills['데비루치'], 3333);
  assert.strictEqual(kills['젤로투스'], 5556); assert.strictEqual(kills['서큐버스'], 5556); assert.strictEqual(kills['바포메트 주니어'], 8333);
}
console.log('companion-tame-smoke OK');
