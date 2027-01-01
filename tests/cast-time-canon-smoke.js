'use strict';
// 그랜드 크로스와 베넘 스플래셔의 시전 · 대기(pre-re skill_db) (2027-01-01)
const assert = require('assert'), fs = require('fs'), { html } = require('./_item-effect-harness');
const F = new Function(fs.readFileSync('source/item-effects.js', 'utf8') + '\nreturn { skillTiming, castingStats, SECOND_CASTS };')();
for (let lv = 1; lv <= 10; lv++) {
  assert.deepStrictEqual(F.skillTiming('그랜드 크로스', lv, {}), { cast: 3000, delay: 1500 });
  assert.deepStrictEqual(F.skillTiming('베넘 스플래셔', lv, {}), { cast: 1000, delay: 0, wait: 7000 + 500 * lv });
}
// 시전은 DEX 등으로, 시전 뒤 대기는 브라기의 시로 줄고 재사용 대기는 그대로
assert.deepStrictEqual(F.skillTiming('그랜드 크로스', 10, { castReduction: 0.5, bragiDelayReduce: 0.5 }), { cast: 1500, delay: 750 });
assert.deepStrictEqual(F.skillTiming('베넘 스플래셔', 10, { castReduction: 1, bragiDelayReduce: 0.5 }), { cast: 0, delay: 0, wait: 12000 });
// 시전 중에만 장비 방어력이 33% 준다. 원본 능력치는 그대로
const s = { hardDef: 50, softDef: 20 };
assert.deepStrictEqual(F.castingStats(s, { name: '그랜드 크로스' }), { hardDef: 34, softDef: 20 }); assert.strictEqual(s.hardDef, 50);
for (const c of [null, undefined, { name: '베넘 스플래셔' }, { name: '화이어 볼트' }]) assert.strictEqual(F.castingStats(s, c), s);
assert.deepStrictEqual(Object.keys(F.SECOND_CASTS).filter(n => F.SECOND_CASTS[n].self), ['그랜드 크로스']);
for (const n of ['그랜드 크로스', '베넘 스플래셔']) { const i = html.indexOf('"' + n + '":{ rank:'); assert(!/ cooldown:/.test(html.slice(i, html.indexOf('\n', i))), n + ': 고정 재사용 대기는 없다'); }
assert(html.includes('runMonsterTurn(p, castingStats(s,combatWorld.cast))')); assert(html.includes('if(timing.wait) G.cooldowns[pick]=Date.now()+timing.wait;'));
console.log('OK - 그랜드 크로스·베넘 스플래셔의 시전과 대기 시간');
