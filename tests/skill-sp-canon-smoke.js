'use strict';
// 모든 액티브·버프 스킬의 SP 소모가 레벨마다 원작과 같은지 (2027-01-01)
const assert = require('assert'), fs = require('fs'), { html } = require('./_item-effect-harness');
const ref = JSON.parse(fs.readFileSync('source/reference/rathena-pre-re/skill-sp.json', 'utf8')), seen = new Set();
const row = /^ *,?\s*"([^"\n]+)":\s*\{ rank:\d, ?job:"\w+", ?type:"([^"]+)"([^\n]*)/gm;
for (let m; (m = row.exec(html));) {
  const [, name, type, rest] = m; if (type === '패시브') continue;
  const max = Number(rest.match(/maxLv:(\d+)/)[1]), sp = eval(rest.match(/spCost:((?:\(l\)=>)?.*?), ?(?:cooldown|req|emoji|desc)/)[1]);
  seen.add(name);
  const got = Array.from({ length: max }, (_, i) => (typeof sp === 'function' ? sp(i + 1) : sp));
  assert(got.every(n => Number.isInteger(n) && n >= 0), `${name} ${got}`);
  if (typeof sp === 'function') assert(sp(max + 1) >= 0, `최대 레벨을 넘으면 값이 없다 ${name}`);
  if (ref.own[name]) continue;
  assert(ref.skills[name], `기준표에 없는 스킬 ${name}`); assert.deepStrictEqual(got, ref.skills[name][1], name);
}
assert.deepStrictEqual([...seen].sort(), Object.keys(ref.skills).concat(Object.keys(ref.own)).sort());
assert(seen.size === 221 && Object.keys(ref.own).length === 4);
console.log('OK - 스킬 SP', Object.keys(ref.skills).length, '종 원작과 일치');
