'use strict';
// 적에게 거는 노래와 춤 여섯 개(pre-re) (2027-01-01)
const assert = require('assert'), fs = require('fs'), { html } = require('./_item-effect-harness');
const M = Object.create(Math), G = { battles: [], player: null }, DB = { elementMatrix: {} };
const F = new Function('Math', 'G', 'DB', 'log', fs.readFileSync('source/item-effects.js', 'utf8') +
  '\nreturn { areaTarget, tickSongs, singDissonance, singLullaby, debuffIsIdle, mobCanCast, monsterAttackTime, applyMobStatus, skillTiming };')(M, G, DB, () => {});
const make = n => { const i = html.indexOf('"' + n + '":{ rank'), j = html.indexOf('\n}}', i) + 3; return new Function('G', 'DB', 'log', 'singDissonance', 'singLullaby', 'areaTarget', 'return ({' + html.slice(i, j) + '})')(G, DB, () => {}, F.singDissonance, F.singLullaby, F.areaTarget)[n]; };
const mob = o => ({ name: '적', lv: 50, currentHp: 1e5, maxHp: 1e5, element: '무속성', elementLv: 1, def: 50, softDef: 50, flee: 50, mdef: 0, vit: 0, int: 0, luk: 0, distance: 9, range: 1, statusEffects: {}, ...o });
const sing = (n, lv, mobs, pl, s) => { const p = G.player = { baseLv: 50, skills: {}, statusEffects: {}, ...pl }; G.battles = mobs; make(n).effect(p, { agi: 0, int: 0, luk: 0, ...s }, mobs[0], lv); return p; };
// 시간을 1초씩 보내며 남은 시간도 줄인다(procPlayerStatusTick과 같은 차례)
const pass = (p, secs, each) => { for (let i = 1; i <= secs; i++) { F.tickSongs(p, G.battles, DB, () => {}, each); for (const k in p.statusEffects) if (--p.statusEffects[k].turns <= 0) delete p.statusEffects[k]; } };

// 불협화음: 시작할 때와 3초마다 모두 10번, 능력치는 깎지 않는다
for (let lv = 1; lv <= 5; lv++) for (const lesson of [0, 10]) {
  const m = mob(), p = sing('불협화음', lv, [m], { skills: { '악기 수련': lesson } }), d = 30 + 10 * lv + lv * lesson; let n = 0;
  assert.strictEqual(1e5 - m.currentHp, d); pass(p, 40, () => n++); assert.strictEqual(1e5 - m.currentHp, d * 10); assert.strictEqual(n, 9);
  assert.deepStrictEqual([m.def, m.softDef, m.flee], [50, 50, 50]); assert(!p.statusEffects.dissonance);
}
// 나를 잊지 말아요: 걸음만 느려지고 회피는 그대로, 더 큰 감속과 겹치지 않는다
const walk = se => { const m = mob({ distance: 101, statusEffects: se || {} }); F.monsterAttackTime(m, { canMove: true, walkMs: 1000 }, 60000); return 101 - m.distance; };
{ const m = mob(), p = sing('나를 잊지 말아요', 10, [m], { skills: { '채찍 수련': 10 } }, { agi: 55 }); assert.deepStrictEqual(p.statusEffects.dontForget, { turns: 180, slow: 0.5 }); assert.strictEqual(m.flee, 50);
  assert.strictEqual(walk(), 40); assert.strictEqual(walk({ decAgi: 9 }), 40); G.player = null; assert.strictEqual(walk(), 60); }
// 자장가: 6초마다 10번, 확률 (INT + 100~300) / 1000
{ const at = (r, int) => { const m = mob(); M.random = () => r; try { sing('자장가', 1, [m], {}, { int }); } finally { delete M.random; } return !!m.statusEffects.sleep; };
  assert(at(0.1, 21)); assert(!at(0.2, 50)); assert(at(0.2, 80)); assert(!at(0.999, 99));
  const seq = []; const m = mob(); M.random = () => 0.999; try { const p = sing('자장가', 1, [m]); for (let t = 1; t <= 70; t++) { M.random = () => 0; pass(p, 1); if (m.statusEffects.sleep) { seq.push(t); m.statusEffects = {}; } } } finally { delete M.random; }
  assert.deepStrictEqual(seq, [6, 12, 18, 24, 30, 36, 42, 48, 54]); }
// 썰렁한 농담: 3초 뒤 한 번, 20~40%
for (let lv = 1; lv <= 5; lv++) for (const hit of [true, false]) { const m = mob(); M.random = () => (15 + 5 * lv) / 100 + (hit ? -0.001 : 0.001); try { const p = sing('썰렁한 농담', lv, [m]); pass(p, 2); assert(!m.statusEffects.freeze); pass(p, 1); assert.strictEqual(!!m.statusEffects.freeze, hit); assert(!p.statusEffects.joke); } finally { delete M.random; } }
assert.deepStrictEqual(F.skillTiming('썰렁한 농담', 5, {}), { cast: 0, delay: 4000 });
// 비명지르기: 3초 뒤 한 번, 30~50% 스턴, 4초 대기
for (let lv = 1; lv <= 5; lv++) for (const hit of [true, false]) { const m = mob(); M.random = () => (25 + 5 * lv) / 100 + (hit ? -0.001 : 0.001); try { const p = sing('비명지르기', lv, [m]); pass(p, 2); assert(!m.statusEffects.stun); pass(p, 1); assert.strictEqual(!!m.statusEffects.stun, hit); assert(!p.statusEffects.scream); } finally { delete M.random; } }
assert.deepStrictEqual(F.skillTiming('비명지르기', 5, {}), { cast: 0, delay: 4000 });
// 울부짖는 로키: 60초, 뒤에 나온 적도 막고 보스형은 막지 못한다
{ const p = sing('울부짖는 로키', 1, [mob()]); assert(!F.mobCanCast(mob({ vit: 99 }))); assert(F.mobCanCast(mob({ bossType: '보스형' }))); pass(p, 60); assert(F.mobCanCast(mob())); }
// 막춤: 몬스터에게 효과 없음
{ const m = mob(); sing('막춤', 5, [m], { sp: 999 }); assert.strictEqual(m.currentHp, 1e5); }
// 자동 사냥은 소용없을 때 고르지 않는다
const boss = mob({ bossType: 'MVP' }), idle = (n, ...ms) => F.debuffIsIdle(n, ms[0], ms);
assert(idle('막춤', mob())); for (const n of ['자장가', '울부짖는 로키', '썰렁한 농담', '비명지르기']) { assert(idle(n, boss)); assert(!idle(n, boss, mob())); }
assert(idle('나를 잊지 말아요', mob({ distance: 1 }))); assert(!idle('나를 잊지 말아요', mob({ distance: 1 }), mob())); assert(!idle('불협화음', boss));
for (const [n, k] of [['불협화음', 'dissonance'], ['나를 잊지 말아요', 'dontForget'], ['자장가', 'lullaby'], ['썰렁한 농담', 'joke'], ['비명지르기', 'scream'], ['울부짖는 로키', 'lokiWail']]) { assert.strictEqual(make(n).buffKey, k); assert(new RegExp('\\n  ' + k + ': +\\{ emoji').test(html)); }
console.log('OK - 적에게 거는 노래와 춤 여섯 개');
