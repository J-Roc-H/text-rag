'use strict';
// HP·기 구체 소모는 원작(rAthena pre-re HpCost · SpiritSphereCost)을 따른다 (2027-01-01)
const assert = require('assert'), fs = require('fs'), { html } = require('./_item-effect-harness');
const ref = JSON.parse(fs.readFileSync('source/reference/rathena-pre-re/skill-body-cost.json', 'utf8')), got = { hp: {}, sphere: {} }, skills = {};
for (const m of html.matchAll(/^ *,?\s*"([^"\n]+)":\s*\{ rank:\d, ?job:"\w+", ?type:"[^"]+",([^\n]*)/gm)) {
  const head = m[2].split(/effect\(p|effect:/)[0], max = Number((head.match(/maxLv:(\d+)/) || [])[1]);
  const v = k => { const r = head.match(new RegExp(k + ':((?:\\(l\\)=>)?(?:\\[[^\\]]*\\]\\[[^\\]]*\\]|\\w+))')); return r && eval(r[1]); };
  const sk = skills[m[1]] = { hpCost: v('hpCost'), sphereCost: v('sphereCost'), spherePartial: /spherePartial:true/.test(head), sphereFreeBuff: (head.match(/sphereFreeBuff:"(\w+)"/) || [])[1] };
  for (const [k, c] of [['hp', sk.hpCost], ['sphere', sk.sphereCost]]) if (c) got[k][m[1]] = Array.from({ length: max }, (_, i) => (typeof c === 'function' ? c(i + 1) : c));
}
for (const k of ['hp', 'sphere']) assert.deepStrictEqual(got[k], Object.fromEntries(Object.keys(got[k]).map(n => [n, ref[k][n] && ref[k][n][1]]))), assert.deepStrictEqual(Object.keys(got[k]).sort(), Object.keys(ref[k]).sort());
const i = html.indexOf('function skillBodyCost('), F = new Function(html.slice(i, html.indexOf('// 배운 스킬이 쓰는 재료는', i)) + '\nreturn { skillBodyCost, skillBodyBlock, paySkillBody };')();
const use = (n, lv, orbs, hp = 100, se = {}) => { const p = { hp, statusEffects: { ...se, ...(orbs ? { spiritSphere: orbs } : {}) } }; if (F.skillBodyBlock(p, skills[n], lv)) return null; F.paySkillBody(p, F.skillBodyCost(p, skills[n], lv)); return [p.hp, p.statusEffects.spiritSphere || 0]; };
assert.deepStrictEqual([use('금강불괴', 5, 4), use('금강불괴', 5, 5), use('맹룡과강', 10, 5), use('맹룡과강', 1, 0)], [null, [100, 0], [100, 4], null]);
assert.deepStrictEqual([use('탄지신통', 3, 5), use('탄지신통', 5, 2), use('탄지신통', 5, 0)], [[100, 2], [100, 0], null], '모자라면 가진 만큼만');
assert.deepStrictEqual([use('궁신탄영', 1, 0), use('궁신탄영', 1, 0, 100, { explosion: {} }), use('궁신탄영', 1, 3, 100, { explosion: {} })], [null, [100, 0], [100, 3]], '폭기 중에는 공짜');
assert.deepStrictEqual([use('민첩성 증가', 1, 0, 15), use('민첩성 증가', 1, 0, 16), use('매그넘 브레이크', 10, 0), use('발경', 1, 0)], [null, [1, 0], [84, 0], [90, 0]], 'HP가 소모량 이하면 못 쓴다');
assert(F.skillBodyBlock({ hp: 9, statusEffects: {} }, skills['탄지신통'], 5).includes('필요: 1개')); assert.strictEqual(F.skillBodyCost({}, skills['탄지신통'], 5).sphere, 5, '설명 화면은 레벨만큼');
assert.deepStrictEqual(use('힐', 1, 2, 1), [1, 2]);
// 사용 경로 두 곳이 모두 확인하고 뺀다
assert.strictEqual(html.split('paySkillBody(p, bodyCost);').length - 1, 2); assert(html.includes('|| skillBodyBlock(p,skill,lv)) return false;') && html.includes('const bodyError=skillBodyBlock(p,sk,slv);'));
assert.strictEqual(html.split('statusEffects.spiritSphere=0').length - 1, 2, '흡기와 진기주입만 effect에서 기를 모두 비운다'); assert(!html.includes('Empty Bottle'));
console.log('OK - HP 소모', Object.keys(got.hp).length, '종, 기 구체 소모', Object.keys(got.sphere).length, '종 원작과 일치');
