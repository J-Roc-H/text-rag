'use strict';
// 포이즌 리액트(pre-re): 물리 피해를 받으면 50%로 인베넘 5레벨, 독속성 평타는 한 번 막고 다음 평타 강화 (2027-01-01)
const assert = require('assert'), fs = require('fs'), { html } = require('./_item-effect-harness');
const src = fs.readFileSync('source/item-effects.js', 'utf8');
const calls = [], DB = { elementMatrix: JSON.parse(html.match(/id="db-element"[^>]*>([\s\S]*?)<\/script>/)[1]), items: {},
  skills: { '인베넘': { effect(p, s, t, lv) { calls.push(lv); t.currentHp -= 100; return { msg: '', type: '' }; } } } };
const F = new Function('DB', 'G', src + '\nreturn { poisonReactBlocks, poisonReactBonus, poisonReactSpend, poisonReactCounter };')(DB, { battles: [] });
const at = html.indexOf('"포이즌 리액트":{ rank:'), sk = new Function('return ' + html.slice(html.indexOf('{', at), html.indexOf('\n}}', at) + 3))();
const cast = lv => { const p = { hp: 1000, maxHp: 1000, baseLv: 80, skills: { '포이즌 리액트': lv }, statusEffects: {}, equip: {} }; sk.effect(p, {}, null, lv); return p; };
const mob = x => ({ name: '적', element: '무속성', elementLv: 1, currentHp: 1e5, hp: 1e5, statusEffects: {}, vit: 0, luk: 0, lv: 1, ...x }), no = () => {};
const hurt = (p, m, r = 0, d = 10) => F.poisonReactCounter(p, { itemEffects: null }, m, DB, no, d, () => r);

// 지속시간과 반격 횟수
for (const [lv, turns, count] of [[1, 20, 1], [3, 30, 1], [5, 40, 2], [9, 60, 4], [10, 60, 5]]) assert.deepStrictEqual(cast(lv).statusEffects.poisonReact, { turns, count, lv });
// 중독되지 않아도 반격하고, 횟수를 다 쓰면 끝난다
{ const p = cast(4), m = mob(); hurt(p, m); assert.strictEqual(m.currentHp, 1e5 - 100); assert.strictEqual(p.statusEffects.poisonReact.count, 1); hurt(p, m); assert(!p.statusEffects.poisonReact); hurt(p, m); assert.deepStrictEqual(calls, [5, 5]); }
// 50% 밖 · 피해 없음 · 쓰러진 뒤에는 횟수도 그대로
{ const p = cast(10), m = mob(); hurt(p, m, 0.5); hurt(p, m, 0, 0); p.hp = 0; hurt(p, m); assert.strictEqual(p.statusEffects.poisonReact.count, 5); assert.strictEqual(m.currentHp, 1e5); }
// 기절하면 반격은 못 하고 횟수만 준다
{ const p = cast(10), m = mob(); p.statusEffects.stun = { turns: 3 }; hurt(p, m); assert.strictEqual(m.currentHp, 1e5); assert.strictEqual(p.statusEffects.poisonReact.count, 4); }
// 독속성 적의 평타만 한 번 막고, 다음 평타가 레벨당 30% 강해진다. 강해진 동안에도 반격은 남는다
{ const p = cast(10), se = p.statusEffects, m = mob({ element: '독속성' });
  assert.strictEqual(F.poisonReactBlocks(p, mob(), no), false); assert.strictEqual(F.poisonReactBonus(p, se), 0);
  assert.strictEqual(F.poisonReactBlocks(p, m, no), true); assert.strictEqual(F.poisonReactBlocks(p, m, no), false); assert.strictEqual(F.poisonReactBonus(p, se), 3);
  hurt(p, m); assert.strictEqual(se.poisonReact.count, 4); F.poisonReactSpend(p, { luk: 1 }, mob(), no); assert(!se.poisonReact); assert.strictEqual(F.poisonReactBonus(p, se), 0); }
// 강해지기 전 평타는 포이즌 리액트를 끝내지 않는다
{ const p = cast(10); F.poisonReactSpend(p, {}, mob(), no); assert(p.statusEffects.poisonReact); }
assert.strictEqual(html.split('poisonReactCounter(p,s,m,DB,log,mdg)').length, 3); assert(html.includes('if(!inf&&poisonReactBlocks(p,m,log)) continue;'));
console.log('OK - 포이즌 리액트: 반격 50%, 독 평타 막기, 다음 평타 강화');
