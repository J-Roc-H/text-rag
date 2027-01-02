'use strict';
// 잡템으로 들어 있던 원작 소모품 23종: 회복 음식·속성 부여·부활·마법 스크롤 (2027-01-01)
const assert = require('assert'), vm = require('vm');
const { html, items, extractFunction } = require('./_item-effect-harness');
const codes = JSON.parse(html.match(/id="db-job-code"[^>]*>([\s\S]*?)<\/script>/)[1]);
const logs = [], calls = [], events = [];
const SK = n => ({ effect: (p, s, t, lv) => { calls.push([n, lv, t && t.name]); if (t) t.currentHp -= 30; return { msg: n }; } });
const skills = Object.fromEntries(Object.values(items).filter(v => v.useSkill).map(v => [v.useSkill[0], SK(v.useSkill[0])]));
for (const k of Object.keys(skills)) assert(html.includes(`"${k}":{`), `없는 스킬 ${k}`);
const ctx = { DB: { items, skills, jobCode: codes }, G: { battles: [], itemCooldowns: {} }, JOB_NAME2CODE: Object.fromEntries(Object.entries(codes).map(([c, n]) => [n, c])), normalizeJob: x => x, log: m => logs.push(m), updateUI() {}, renderMonsters() {},
  calcStats: () => ({ luk: 1, matk: 10 }), itemHealMul: () => 1, playerHeldBy: () => null, isBerserk: () => false, queueManualCombatOverride: () => false, josa: () => '', BUFF_DEFS: {}, combatTarget: () => ctx.G.battles[0],
  recordCombatEvent: (t, d) => events.push([t, d.amount]), applyPlayerStatus: (p, s, k, o) => { p.statusEffects[k] = { secs: o.secs }; }, Math, Object, Date };
vm.createContext(ctx);
vm.runInContext(extractFunction(require('fs').readFileSync(require.resolve('../source/item-effects.js'),'utf8'),'function castWithMirror('),ctx);
const cut = (a, b) => html.slice(html.indexOf(a), html.indexOf(b, html.indexOf(a)));
vm.runInContext(cut('const AUTO_HP_POTS=', 'function autoPotion(') + cut('const JOB_BEFORE_REBIRTH', 'function resolveEquipSlot') + extractFunction(html, 'function useItem(n,auto=false){'), ctx);
const use = (k, over) => { ctx.G.itemCooldowns = {}; logs.length = calls.length = events.length = 0; const p = ctx.G.player = Object.assign({ job: '노비스', baseLv: 50, hp: 1, sp: 0, maxHp: 1000, maxSp: 500, skills: {}, statusEffects: {}, inventory: { [k]: 2 } }, over); const ok = ctx.useItem(k); return { p, ok, left: p.inventory[k] }; };

// 1. 음식: 원작 회복량 범위
for (const [k, h, s] of [['가시열매', [150, 300], [20, 30]], ['알', [33, 42], [0, 0]], ['레몬', [0, 0], [10, 20]], ['새우', [117, 192], [0, 0]], ['포도', [0, 0], [10, 15]]])
  for (let i = 0; i < 60; i++) { const { p, left } = use(k), dh = p.hp - 1; assert(left === 1 && dh >= h[0] && dh <= h[1] && p.sp >= s[0] && p.sp <= s[1], `${k} ${dh} ${p.sp}`); }
{ const { p } = use('악어구이 야채찜'); assert.deepStrictEqual([p.hp, p.sp, p.statusEffects.food_agi.v, p.statusEffects.food_agi.turns], [81, 10, 7, 1200]); }

// 2. 속성 부여·독약병·나뭇잎
assert.strictEqual(use('작은 물병').p.statusEffects.frostWeapon.turns, 90);
{ const e = use('암수').p.statusEffects.enchantArms; assert.deepStrictEqual([e.turns, e.v], [180, '암속성']); }
assert.deepStrictEqual([use('독약병').ok, use('독약병', { job: '어쌔신' }).left], [false, 2]);
{ const { p, left } = use('독약병', { job: '어쌔신크로스' }); assert(left === 1 && p.statusEffects.poison.secs === 60); assert.deepStrictEqual({ ...p.statusEffects.aspdBuff }, { rate: 0.2, turns: 60 }); }
{ const { p } = use('이그드라실의 나뭇잎'); assert.strictEqual(p.statusEffects.resurrectBuff.hp, 0.1); assert(!ctx.useItem('이그드라실의 나뭇잎') && p.inventory['이그드라실의 나뭇잎'] === 1, '이미 준비됐으면 쓰지 않는다'); }

// 3. 스크롤: 힐은 언제나, 공격은 사냥 중 다음 행동으로만. 배우지 않아도 되고 SP를 쓰지 않는다
{ const { left, p } = use('힐 5레벨'); assert(left === 1 && p.sp === 0); assert.deepStrictEqual(calls, [['힐', 5, null]]); }
const atk = Object.entries(items).filter(([, v]) => v.useOnEnemy); assert.strictEqual(atk.length, 12);
for (const [k, v] of atk) {
  ctx.G.battles = []; ctx.G._processingManualItem = false; assert.strictEqual(use(k).left, 2, k);
  ctx.G.battles = [{ name: '포링', currentHp: 50 }]; assert.strictEqual(use(k).left, 2, '행동 순서 밖 ' + k);
  ctx.G._processingManualItem = true; const { left, p } = use(k, { statusEffects: { ampMagic: {} } });
  assert(left === 1 && p.sp === 0 && !p.statusEffects.ampMagic, k); assert.deepStrictEqual([calls, events], [[[v.useSkill[0], v.useSkill[1], '포링']], [['damage_dealt', 30]]], k);
}
// 먹으면 HP가 줄어드는 덜 익은 도토리: 쓰러질 만큼이면 먹지 않는다
{ const r = use('덜 익은 도토리', { hp: 250 }); assert.deepStrictEqual([r.left, r.p.hp], [1, 150]); assert.deepStrictEqual([use('덜 익은 도토리', { hp: 100 }).left], [2]); }
// 4. 쓸 데가 없는 것은 잡템으로 남는다
for (const k of ['반혼부', '조직의단결력', '궁중의 조리기구', '마패', '오리데오콘 망치']) assert(items[k].type === '잡템' && !items[k]._stub, k);
console.log(`OK - 소모품으로 바꾼 잡템, 공격 스크롤 ${atk.length}종`);
