'use strict';
// 스킬 최대 레벨은 원작과 같고, 넘겨 찍은 포인트는 한 번만 돌려준다 (2027-01-01)
const assert = require('assert'), fs = require('fs'), { html, extractBetween } = require('./_item-effect-harness');
const ref = JSON.parse(fs.readFileSync('source/reference/rathena-pre-re/skill-max-level.json', 'utf8')).skills, max = {}, reqs = [];
for (const m of html.matchAll(/^ *,?\s*"([^"\n]+)":\s*\{ rank:\d, ?job:"\w+", ?type:"[^"]+",([^\n]*)/gm)) {
  max[m[1]] = Number(m[2].match(/maxLv:(\d+)/)[1]);
  const r = m[2].match(/req:(\{[^}]*\})/); if (r) for (const [n, lv] of Object.entries(JSON.parse(r[1]))) reqs.push([m[1], n, lv]);
}
for (const [n, [, lv]] of Object.entries(ref)) assert.strictEqual(max[n], lv, n);
assert.strictEqual(Object.keys(ref).length, 217);
for (const [who, n, lv] of reqs) assert(max[n] >= lv, `${who}의 선행 ${n} Lv.${lv}를 채울 수 없다`);
const fn = new Function(extractBetween(html, 'function refundOverMaxSkills', '// 버전과 무관하게') + '\nreturn refundOverMaxSkills;')();
const S = Object.fromEntries(Object.entries(max).map(([n, m]) => [n, { maxLv: m }]));
const p = { skillPoints: 2, skills: { 연환전신장: 10, 흡기: 5, 맹룡과강: 5, '노점 개설': 3, 없는스킬: 99 } };
assert.strictEqual(fn(p, S), true);
assert.deepStrictEqual([p.skills, p.skillPoints, p._skillRefund.length], [{ 연환전신장: 5, 흡기: 1, 맹룡과강: 5, '노점 개설': 3, 없는스킬: 99 }, 11, 2]);
assert.strictEqual(fn(p, S), false); assert.strictEqual(p.skillPoints, 11, '두 번째에는 돌려주지 않는다');
assert.strictEqual(fn({}, S), false);
assert(html.includes('refundOverMaxSkills(p, DB.skills);') && html.includes("'_skillRefund', '_stallRefund'") && html.includes('let slotCount=2+(lv||1);'));
console.log('OK - 스킬 최대 레벨', Object.keys(ref).length, '종 원작과 일치');
