'use strict';
// 리저렉션 부활 HP와 약화 스킬 SP가 원작(rAthena pre-re)과 같은지 (2027-01-01)
const assert = require('assert'), { html } = require('./_item-effect-harness');
const line = n => { const m = html.match(new RegExp('\\n,?"' + n + '":\\{[^\\n]*')); assert(m, n); return m[0]; };
const sp = (n, l) => { const f = eval(line(n).match(/spCost:((?:\(l\)=>)?[^,]+),/)[1]); return typeof f === 'function' ? f(l) : f; };
const want = { '민첩성 감소': [10, 15, 33], '스트립 헬름': [5, 12, 20], '스트립 쉴드': [5, 12, 20], '스트립 아머': [5, 17, 25], '스트립 웨폰': [5, 17, 25], '풀 스트립': [5, 22, 30], '매혹의 윙크': [1, 40, 40], '프로보크': [10, 4, 13], '시그넘 크루시스': [10, 35, 35] };
for (const [n, [max, a, b]] of Object.entries(want)) assert.deepStrictEqual([sp(n, 1), sp(n, max)], [a, b], n);
const i = html.indexOf('effect(', html.indexOf('"리저렉션":{')), effect = eval('(function ' + html.slice(i, html.indexOf('\n}},', i) + 3).replace(/,$/, '').replace(/\}\}$/, '}') + ')');
for (const [lv, hp] of [[1, 10], [2, 30], [3, 50], [4, 80]]) { const p = {}, r = effect(p, {}, null, lv); assert.strictEqual(p.statusEffects.resurrectBuff.hp, hp / 100); assert(r.msg.includes(`HP ${hp}%`), r.msg); assert(line('리저렉션').includes(`Lv${lv}:${hp}%`)); }
console.log('OK - 리저렉션 부활 HP · 약화 스킬 SP');
