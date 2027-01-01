'use strict';
// 그림투스·베넘 스플래셔의 주변 피해, 슈링크, 영원의 혼돈은 원작(rAthena pre-re)을 따른다 (2027-01-01)
const assert = require('assert'), fs = require('fs'), { html } = require('./_item-effect-harness');
const src = fs.readFileSync('source/item-effects.js', 'utf8');
const DB = { elementMatrix: JSON.parse(html.match(/id="db-element"[^>]*>([\s\S]*?)<\/script>/)[1]), items: {} }, G = { battles: [], combatTick: 7 };
const F = new Function('G', 'DB', 'log', 'evaluateMonsterAi', src + '\nreturn { splashVenom, tickMobStatus, monsterAttackTime, plainPhysicalDamage, mobSoftDef, mobHardDef, mobCanApproach, applyMobStatus, debuffIsIdle, autoGuardBlocks, knockBack, monsterInRange, make: code => eval("(" + code + ")") };')(G, DB, () => {}, m => ({ canMove: !m.plant }));
function make(name) {
  const at = html.indexOf('"' + name + '":{ rank:'); assert(at >= 0, name);
  for (let e = html.indexOf('}}', at); ; e = html.indexOf('}}', e + 1)) { try { return F.make(html.slice(html.indexOf('{', at), e + 2)); } catch (err) { if (!(err instanceof SyntaxError)) throw err; } }
}
const mob = o => ({ distance: 1, name: '적', element: '무속성', elementLv: 1, race: '무형', size: '중형', def: 0, softDef: 0, vit: 0, int: 0, luk: 0, agi: 0, flee: 0, lv: 50, maxHp: 1e9, currentHp: 1e9, statusEffects: {}, ...o });
const stat = { hit: 9999, crit: 0, baseAtk: 100, weaponAtk: 0, matk: 100, int: 10, luk: 0, itemEffects: null }, real = Math.random;
const rolls = (seq, fn) => { let i = 0; Math.random = () => seq[Math.min(i++, seq.length - 1)]; try { return fn(); } finally { Math.random = real; } };
const P = o => ({ baseLv: 50, hp: 100, maxHp: 100, sp: 99, weaponElement: '무속성', weaponType: '카타르', equip: {}, skills: {}, inventory: {}, statusEffects: { hiding: { turns: 9 } }, ...o });
const cast = (name, lv, mobs, t, st) => { G.battles = mobs; const p = P(), res = rolls([0.5], () => make(name).effect(p, { ...stat, ...st }, t, lv)); return { p, res, lost: mobs.map(m => 1e9 - m.currentHp) }; };
const boom = (lv, mobs, t) => { G.battles = mobs; const res = rolls([0.5], () => F.splashVenom(P(), stat, t, lv, DB, () => {})); return { res, lost: mobs.map(m => 1e9 - m.currentHp) }; };
// 1. 그림투스: 대상과 그 둘레 1칸. 나누지 않고 각각 같은 피해, 적마다 따로 빗나간다
{
  const at = ds => ds.map(d => mob({ distance: d }));
  let ms = at([5, 4, 6, 3, 7]), r = cast('그림투스', 5, ms, ms[0]); assert.deepStrictEqual(r.lost, [200, 200, 200, 0, 0]); assert.match(r.res.msg, /3마리/); assert.strictEqual(r.p.statusEffects.hiding.raidTick, 7);
  ms = at([5]); r = cast('그림투스', 5, ms, ms[0]); assert.deepStrictEqual(r.lost, [200]); assert.ok(!/마리/.test(r.res.msg));
  ms = [mob({ distance: 3, flee: 9999999 }), mob({ distance: 3 })]; r = cast('그림투스', 1, ms, ms[0]); assert.deepStrictEqual(r.lost, [0, 120]); assert.match(r.res.msg, /빗나감 1마리/);
  ms = [mob(), mob({ bossType: '보스형' })]; assert.deepStrictEqual(cast('그림투스', 5, ms, ms[0]).lost, [200, 200], '보스형도 휘말린다');
}
// 맞은 적은 1초 동안 걸음만 50% 느려진다. 보스형과 피해가 없던 적은 제외
{
  const ms = [mob({ distance: 3 }), mob({ distance: 3, bossType: '보스형' }), mob({ distance: 3, element: '유령속성', elementLv: 4 })]; cast('그림투스', 5, ms, ms[0]);
  assert.deepStrictEqual(ms.map(m => m.statusEffects.slowed || 0), [1, 0, 0]);
  const walk = se => { const m = mob({ distance: 9, statusEffects: se }); F.monsterAttackTime(m, { canMove: true, walkMs: 200 }, 1200); return 9 - m.distance; };
  assert.deepStrictEqual([walk({}), walk({ slowed: 1 }), walk({ slowed: 1, decAgi: 5 }), walk({ decAgi: 5 })], [6, 4, 4, 4]);
}
// 2. 베넘 스플래셔: 둘레 2칸, 회피 무시, 맞은 적은 모두 중독(보스형은 피해만)
{
  const ms = [mob({ distance: 1 }), mob({ distance: 3, flee: 9999999 }), mob({ distance: 4 }), mob({ distance: 2, bossType: '보스형' })], r = boom(10, ms, ms[0]);
  assert.deepStrictEqual(r.lost, [1000, 1000, 0, 1000]); assert.deepStrictEqual(ms.map(m => !!m.statusEffects.poison), [true, true, false, false]); assert.match(r.res.msg, /3마리/);
}
// 쓰는 순간에는 피해가 없고 12-Lv초 뒤에 한 번만 터진다. 이미 달린 적에게는 자동으로 다시 쓰지 않는다
for (let lv = 1; lv <= 10; lv++) {
  const m = mob(), now = Date.now, r = cast('베넘 스플래셔', lv, [m], m); assert.deepStrictEqual([r.lost[0], m.statusEffects.splasher, m._splashLv, F.debuffIsIdle('베넘 스플래셔', m, [m])], [0, 12 - lv, lv, true]);
  let t = m._seAt, n = 0; Date.now = () => t; try { for (let i = 1; i <= 15; i++) { t += 1000; if (F.tickMobStatus(m, () => {})) { n++; assert.strictEqual(i, 12 - lv); } } } finally { Date.now = now; }
  assert.strictEqual(n, 1); assert.ok(!F.debuffIsIdle('베넘 스플래셔', m, [m]));
}
assert.ok(/if\(tickMobStatus\(m, log\)\) explodeVenom\(p,s,m\);[^\n]*\n\s*if\(m\.currentHp<=0\) continue;/.test(html), '터져서 쓰러진 적은 공격하지 않는다');
// 3. 슈링크: 막았을 때만 5×오토 가드 레벨 %로 2칸. 맞으면 아무 일도 없다
{
  const guard = (seq, se, m = mob(), equip = { 방패: '버클러' }) => [rolls(seq, () => F.autoGuardBlocks(P({ equip, statusEffects: se }), m, () => {})), m.distance, Object.keys(m.statusEffects).length];
  const g = { autoGuard: { turns: 9, rate: 0.3, lv: 5 }, shrink: { turns: 9 } };
  assert.deepStrictEqual(guard([0.29, 0.249], g), [true, 3, 0]); assert.deepStrictEqual(guard([0.29, 0.25], g), [true, 1, 0]); assert.deepStrictEqual(guard([0.3, 0], g), [false, 1, 0]);
  assert.deepStrictEqual(guard([0, 0], { autoGuard: g.autoGuard }), [true, 1, 0], '슈링크가 없으면 막기만'); assert.deepStrictEqual(guard([0, 0], { shrink: g.shrink }), [false, 1, 0]); assert.deepStrictEqual(guard([0, 0], g, mob(), {}), [false, 1, 0], '방패가 없으면 못 막는다');
  assert.deepStrictEqual(guard([0, 0.249], { ...g, autoGuard: { turns: 9, rate: 0.21 } }), [true, 3, 0], '에디터 값은 확률로 레벨을 찾는다'); assert.deepStrictEqual(guard([0, 0.25], { ...g, autoGuard: { turns: 9, rate: 0.21 } }), [true, 1, 0]);
  for (const o of [{ bossType: '보스형' }, { plant: true }, { statusEffects: { ankle: 3 } }]) assert.strictEqual(guard([0, 0], g, mob(o))[1], 1, JSON.stringify(o));
  const p = P({ equip: { 방패: '버클러' } }); make('슈링크').effect(p, stat, null, 1); assert.strictEqual(p.statusEffects.shrink.turns, 300); make('오토 가드').effect(p, stat, null, 7); assert.strictEqual(p.statusEffects.autoGuard.lv, 7);
  assert.ok(!/statusEffects\.shrink&&p\.equip/.test(html), '피격 스턴은 없어졌다'); assert.ok(html.includes('if(autoGuardBlocks(p,m,log)){ if(!monsterInRange(m)) break; continue; }'));
}
// 오토 가드: 5~30%, 300초. 평타와 물리 스킬만 막고 마법은 못 막는다
{
  const pct = [5, 10, 14, 18, 21, 24, 26, 28, 29, 30];
  pct.forEach((v, i) => {
    const p = P({ equip: { 방패: '버클러' } }); assert.match(make('오토 가드').effect(p, stat, null, i + 1).msg, new RegExp(` ${v}%`)); assert.deepStrictEqual(p.statusEffects.autoGuard, { turns: 300, rate: v / 100, lv: i + 1 });
    assert.strictEqual(rolls([v / 100 - 0.001], () => F.autoGuardBlocks(p, mob(), () => {})), true); assert.strictEqual(rolls([v / 100 + 0.001], () => F.autoGuardBlocks(p, mob(), () => {})), false);
  });
  assert.strictEqual(html.split('autoGuardBlocks(p,m,log)').length - 1, 2, '평타와 물리 스킬 두 곳');
  assert.match(html, /let isSkillMagic = [^\n]*\n\s*if\(!isSkillMagic&&autoGuardBlocks\(p,m,log\)\)/);
}
// 4. 영원의 혼돈: VIT 방어만 0, 혼란은 없다. 보스형에게도 걸리고 자동 사냥은 되풀이하지 않는다
{
  const ms = [mob({ def: 20, softDef: 50, vit: 50 }), mob({ softDef: 30, bossType: '보스형' })], hit = m => F.plainPhysicalDamage(1000, m, stat, m.softDef, m.def, true);
  assert.strictEqual(hit(ms[0]), 750); assert.strictEqual(F.debuffIsIdle('영원의 혼돈', ms[0], ms), false);
  cast('영원의 혼돈', 1, ms, ms[0]); assert.deepStrictEqual(ms.map(m => m.statusEffects), [{ eternalChaos: 60 }, { eternalChaos: 60 }]);
  assert.strictEqual(hit(ms[0]), 800); assert.strictEqual(F.mobHardDef(ms[0], 20), 20); assert.strictEqual(F.mobSoftDef(ms[1], 30), 0); assert.ok(F.mobCanApproach(ms[0]), '이제 다가오는 것은 막지 못한다');
  assert.strictEqual(F.debuffIsIdle('영원의 혼돈', ms[0], ms), true); assert.strictEqual(F.debuffIsIdle('영원의 혼돈', ms[0], [...ms, mob({ softDef: 1 })]), false); assert.strictEqual(F.debuffIsIdle('영원의 혼돈', null, [mob()]), true);
}
// 강화 스킬을 고르는 곳에서 헛되이 되풀이하지 않는다
assert.match(html.slice(html.indexOf('for(let sn of buffCandidates)'), html.indexOf('buffPick=sn; break;')), /sn==='슈링크'&&!se\.autoGuard[\s\S]*debuffIsIdle\(sn,t,G\.battles\)/);
console.log('OK - 네 스킬의 효과 원작과 일치');
