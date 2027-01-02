'use strict';
// 헌터 함정(2027-01-02)은 원작(rAthena pre-re)을 따른다: 설치 조건 · 발동 · 피해 · 상태이상 · 지속 시간. 멈춘 전투에서 쓸 수 있는 스킬도 본다
// 원작: skill_db.yml HT_*, battle.cpp battle_calc_misc_attack, skill.cpp skill_unit_onplace_timer · skill_trap_splash, skills/archer/*.cpp
const assert = require('assert'), fs = require('fs'), { html } = require('./_item-effect-harness');
const src = fs.readFileSync('source/item-effects.js', 'utf8');
const DB = { elementMatrix: JSON.parse(html.match(/id="db-element"[^>]*>([\s\S]*?)<\/script>/)[1]), items: {}, skills: {} };
const G = { battles: [], cooldowns: {}, combatWorld: null, player: null };
let now = 1e6, roll = 0.5, ai = {};
const S = { dex: 99, int: 50, luk: 0, hit: 9999, baseAtk: 100, weaponAtk: 100, itemEffects: null };
const M = Object.assign(Object.create(Math), { random: () => roll }); ['floor', 'max', 'min', 'round', 'trunc', 'abs', 'pow', 'ceil'].forEach(k => { M[k] = Math[k]; });
const F = new Function('G', 'DB', 'Math', 'Date', 'log', 'calcStats', 'recordCombatEvent', 'evaluateMonsterAi', src + '\nreturn { TRAPS, SECOND_CASTS, trapCell, trapBlock, setTrap, trapIdle, springTrap, returnTrap, monsterAttackTime, debuffIsIdle, combatSkillBlock, pausedOk, skillAttack, farShot, plainPhysicalDamage };')
  (G, DB, M, { now: () => now }, () => {}, () => S, () => {}, m => ({ canMove: true, canCounterattack: true, passive: false, walkMs: 1000, ...ai, ...m.ai }));
const mob = o => ({ name: '적', lv: 80, hp: 1e6, maxHp: 1e6, currentHp: 1e6, distance: 10, range: 1, element: '무속성', elementLv: 1, race: '동물', size: '중형', def: 50, softDef: 50, agi: 0, vit: 0, int: 0, luk: 0, flee: 1, statusEffects: {}, ...o });
const set = (...mobs) => { G.battles = mobs; G.combatWorld = {}; G.player = { baseLv: 80, inventory: {}, skills: {}, equip: {}, statusEffects: {}, weaponElement: '무속성' }; return mobs; };
const step = (name, lv, mobs, r = 0.5) => { set(...mobs); roll = r; F.setTrap(name, lv); F.monsterAttackTime(mobs[0], { canMove: true, walkMs: 1000 }, 20000); return mobs; };
const lost = m => m.maxHp - m.currentHp;

// 1. 나(0칸)와 모든 적에게서 2칸 이상 떨어진 2~3칸 앞. 한 번에 하나
assert.deepStrictEqual([10, 5, 4, 3, 2, 1].map(d => F.trapCell([mob({ distance: d })])), [3, 3, 2, 0, 0, 3]);
assert.strictEqual(F.trapCell([mob({ distance: 1 }), mob({ distance: 4 })]), 0); assert.strictEqual(F.trapCell([mob({ distance: 3, currentHp: 0 })]), 3, '쓰러진 적은 막지 않는다');
set(mob()); F.setTrap('랜드 마인', 5); assert(/이미/.test(F.trapBlock('샌드맨', G.battles))); assert(/몬스터에게는/.test(F.trapBlock('쇼크웨이브 트랩', G.battles)));
assert(/가까워/.test(F.combatSkillBlock('랜드 마인', { needsTarget: true }, G.player, S, (G.combatWorld = {}, set(mob({ distance: 2 })))[0])));
// 2. 깐 순간에는 아무 일도 없고 1칸 안으로 들어와야 터진다
{ const m = mob(); set(m); F.setTrap('랜드 마인', 5); assert.strictEqual(lost(m), 0); F.monsterAttackTime(m, { canMove: true, walkMs: 1000 }, 5000); assert.deepStrictEqual([m.distance, lost(m)], [5, 0]);
  F.monsterAttackTime(m, { canMove: true, walkMs: 1000 }, 1000); assert(lost(m) > 0 && !G.combatWorld.trap); assert.strictEqual(m.distance, 4); }
{ const m = mob(); set(m); F.setTrap('플래셔', 1); assert.strictEqual(F.monsterAttackTime(m, { canMove: true, walkMs: 1000 }, 10000), 1000, '밟은 뒤 남은 시간은 이어서 걷는다'); assert.strictEqual(m.distance, 1); }
// 3. 피해(pre-re, 무속성 1레벨 대상). 방어력과 회피를 보지 않는다
for (let lv = 1; lv <= 5; lv++) {
  const int = (100 + S.int) / 100;
  assert.strictEqual(lost(step('랜드 마인', lv, [mob()])[0]), Math.floor(lv * (99 + 75) * int), '랜드 마인 ' + lv);
  assert.strictEqual(lost(step('블래스트 마인', lv, [mob()])[0]), Math.floor(lv * (99 / 2 + 50) * int), '블래스트 마인 ' + lv);
  assert.strictEqual(lost(step('클레이모어 트랩', lv, [mob()])[0]), Math.floor(lv * (99 / 2 + 75) * int), '클레이모어 트랩 ' + lv);
}
assert.strictEqual(lost(step('랜드 마인', 5, [mob({ element: '화속성' })])[0]), Math.floor(lost(step('랜드 마인', 5, [mob()])[0]) / 2), '속성 상성');
// 프리징 트랩은 무기 공격 100%(수속성). 빗나가면 얼지도 않는다
{ const m = step('프리징 트랩', 5, [mob()])[0], t = mob(); roll = 0.5; assert.strictEqual(lost(m), Math.floor(F.plainPhysicalDamage(F.skillAttack(G.player, S, t, DB, true), t, F.farShot(S), t.softDef, t.def, true))); assert.strictEqual(m.statusEffects.freeze, 15); }
{ const hit = S.hit; S.hit = -9999; const m = step('프리징 트랩', 5, [mob()], 0.999)[0]; assert.deepStrictEqual([lost(m), m.statusEffects.freeze], [0, undefined]); S.hit = hit; }
// 4. 범위: 블래스트 1칸·클레이모어 2칸은 함정 둘레, 샌드맨 2칸·프리징 1칸은 밟은 적 둘레. 나머지는 밟은 적 하나
const reach = (name, key) => { const all = [10, 6, 5, 4, 2, 1].map(distance => mob({ distance })); set(all[0]); roll = 0; F.setTrap(name, 5); G.battles = all; all[0].distance = 4; F.springTrap(all[0]); return all.slice(1).filter(m => key ? m.statusEffects[key] : lost(m)).map(m => m.distance); };
assert.deepStrictEqual(reach('블래스트 마인'), [4, 2]); assert.deepStrictEqual(reach('클레이모어 트랩'), [5, 4, 2, 1]); assert.deepStrictEqual(reach('프리징 트랩'), [5, 4]);
assert.deepStrictEqual(reach('샌드맨', 'sleep'), [6, 5, 4, 2]); assert.deepStrictEqual(reach('랜드 마인'), []); assert.deepStrictEqual(reach('플래셔', 'blind'), []);
// 5. 상태이상 확률과 시간
const se = (name, lv, r, o) => step(name, lv, [mob(o)], r)[0].statusEffects;
for (let lv = 1; lv <= 5; lv++) {
  assert(se('랜드 마인', lv, 0.099).stun === 5 && !se('랜드 마인', lv, 0.101).stun); const p = (40 + 10 * lv) / 100;
  assert(se('샌드맨', lv, p - 0.001).sleep === 30 && !se('샌드맨', lv, p + 0.001).sleep); assert.strictEqual(se('플래셔', lv, 0.999).blind, 30); assert.strictEqual(se('프리징 트랩', lv, 0.5).freeze, 3 * lv);
}
// 앵클 스네어: 4×Lv초 × (1 - AGI/200), 보스형 1/5, 최소 30ms × (레벨+100). 함정 자리에 묶인다
{ const m = step('앵클 스네어', 5, [mob({ agi: 20 })])[0]; assert.deepStrictEqual([m.distance, m.statusEffects.ankle], [3, 18]); F.monsterAttackTime(m, { canMove: true, walkMs: 1000 }, 9000); assert.strictEqual(m.distance, 3); }
assert.strictEqual(se('앵클 스네어', 5, 0, { bossType: '보스형' }).ankle, 5); assert.strictEqual(se('앵클 스네어', 5, 0, { agi: 200 }).ankle, 5);
// 스키드 트랩: 5+Lv칸, 보스형은 밀리지 않고 계속 온다
for (let lv = 1; lv <= 5; lv++) { const m = mob(); set(m); F.setTrap('스키드 트랩', lv); m.distance = 4; F.springTrap(m); assert.strictEqual(m.distance, 9 + lv); }
assert.strictEqual(step('스키드 트랩', 5, [mob({ bossType: '보스형' })])[0].distance, 1);
// 6. 남아 있는 시간과 돌려받기
const LIFE = { '스키드 트랩': [300, 240, 180, 120, 60], '랜드 마인': [200, 160, 120, 80, 40], '앵클 스네어': [250, 200, 150, 100, 50], '쇼크웨이브 트랩': [200, 160, 120, 80, 40], '샌드맨': [150, 120, 90, 60, 30], '플래셔': [150, 120, 90, 60, 30], '프리징 트랩': [150, 120, 90, 60, 30], '블래스트 마인': [25, 20, 15, 10, 5], '클레이모어 트랩': [20, 40, 60, 80, 100], '토키 박스': [600] };
assert.deepStrictEqual(Object.fromEntries(Object.entries(F.TRAPS).map(([n, k]) => [n, k.life])), LIFE);
set(mob()); F.setTrap('랜드 마인', 2); assert.strictEqual(G.combatWorld.trap.until - now, 160000);
const back = (name, expired) => { set(mob()); F.setTrap(name, 1); F.returnTrap(G.combatWorld, expired); assert(!G.combatWorld.trap); return G.player.inventory['설치용 트랩'] || 0; };
assert.deepStrictEqual([back('랜드 마인', true), back('클레이모어 트랩'), back('블래스트 마인', true), back('블래스트 마인')], [1, 1, 0, 1]);
// 7. 자동 사냥은 걸어올 적이 있고 통할 때만 깐다
const idle = (name, ...m) => { set(...m); return F.debuffIsIdle(name, m[0], m); };
assert(!idle('랜드 마인', mob())); assert(idle('랜드 마인', mob({ distance: 1 })), '이미 붙은 적뿐'); assert(idle('랜드 마인', mob({ ai: { canMove: false } })), '움직이지 않는 적'); assert(idle('랜드 마인', mob({ range: 9 })), '멀리서 쏘는 적');
assert(idle('랜드 마인', mob({ ai: { passive: true } })), '먼저 덤비지 않는 적'); assert(!idle('랜드 마인', mob({ ai: { passive: true }, provoked: true }))); assert(idle('스키드 트랩', mob({ bossType: '보스형' }))); assert(!idle('앵클 스네어', mob({ bossType: '보스형' })));
for (const n of ['쇼크웨이브 트랩', '토키 박스']) assert(idle(n, mob()), n);
// 8. 멈춘 전투에서는 적도 멈추므로 공격 스킬을 쓸 수 없다
const defs = [...html.matchAll(/^ *,?\s*"([^"\n]+)":\s*\{ rank:\d, ?job:"\w+", ?type:"([^"]+)"([^\n]*)/gm)], def = n => { const m = defs.find(d => d[1] === n); assert(m, n); return { type: m[2], opensModal: /opensModal:true/.test(m[3]) }; };
for (const n of ['배쉬', '볼링 배쉬', '매머나이트', '더블 스트레이핑', '백 스탭', '랜드 마인', '아수라 패황권', '그랜드 크로스', '스틸', '데몬스트레이션', '시그넘 크루시스', '렉스 에테르나', '인베넘']) assert(!F.pausedOk(n, def(n)), n);
for (const n of ['힐', '마니피캇', '투핸드 퀵큰', '노점 개설', '파머시', '검 제작', '철 제조', '텔레포트', '몬스터 정보', '안식']) assert(F.pausedOk(n, def(n)), n);
assert(html.includes('!pausedOk(name,sk))){')); assert(html.includes("if(reason==='victory') returnTrap(G.combatWorld);")); assert(html.includes('if(combatWorld.trap&&combatWorld.trap.until<=Date.now()) returnTrap(combatWorld,true);'));
for (const n of Object.keys(F.TRAPS)) { const m = defs.find(d => d[1] === n); assert(m && /needsTarget:true/.test(m[3]) && !/cooldown:/.test(m[3]) && m[3].includes("return setTrap('" + n + "',slv);"), n); }
console.log('OK - 헌터 함정 10종과 멈춘 전투의 스킬 제한');
