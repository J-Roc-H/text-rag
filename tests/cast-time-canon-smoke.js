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
for (const n of ['화이어 월', '썬더 스톰', '메테오 스톰', '그랜드 크로스', '마법력 증폭', '아숨프티오', '마니피캇', '에너지 코트']) assert(F.SECOND_CASTS[n].self, n + ': 노리던 적이 쓰러져도 시전을 잇는다');
for (const n of ['볼링 배쉬', '아수라 패황권', '침투경', '유피텔 썬더']) assert(!F.SECOND_CASTS[n].self, n);
// 시전표 전체가 원작과 같다(공격 마법은 magic-skill.json)
const dir = 'source/reference/rathena-pre-re/', ref = { ...JSON.parse(fs.readFileSync(dir + 'magic-skill.json', 'utf8')).skills, ...JSON.parse(fs.readFileSync(dir + 'cast-time.json', 'utf8')).skills };
for (const n of Object.keys(F.SECOND_CASTS)) { assert(ref[n], n); ref[n].castMs.forEach((cast, i) => { const t = F.skillTiming(n, i + 1, {}); assert.deepStrictEqual([t.cast, t.delay, t.wait || 0], [cast, ref[n].delayMs[i], ref[n].cooldownMs?.[i] || 0], n + ' Lv.' + (i + 1)); });
  const f = ref[n].castFlags || []; assert.deepStrictEqual([!!F.SECOND_CASTS[n].noDex, !!F.SECOND_CASTS[n].noItem], [f.includes('IgnoreDex'), f.includes('IgnoreItemBonus')], n); }
{ const s = { castReduction: 1, bragiDelayReduce: 0.8, castParts: { item: 0.1, bragi: 0.2, suffragium: 0.5, delayItem: 0.3 } }, t = n => F.skillTiming(n, 10, s);
  assert.strictEqual(t('마법력 증폭').cast, 280); assert.strictEqual(F.skillTiming('더블 캐스팅', 5, s).cast, 700); assert.strictEqual(t('소울 브레이커').cast, 0);
  assert.strictEqual(t('애로우 발칸').delay, 2100, '브라기는 빼고 장비만'); assert.strictEqual(t('소울 브레이커').delay, 560); }
// 시전을 늘리는 장비는 기본보다 길게 만든다
assert.strictEqual(F.skillTiming('그랜드 크로스', 10, { castReduction: -0.15 }).cast, 3450);
// 수프라기움: 다음 스킬 하나에서 사라진다. 자동 사냥은 줄어드는 시전이 대기보다 길 때만, 다른 버프 뒤에 쓴다
{ const at = html.indexOf('"수프라기움":{ rank:'), k = eval('(' + html.slice(html.indexOf('{', at), html.indexOf('}}', at) + 2) + ')'), p = {};
  [1, 2, 3].forEach(lv => { k.effect(p, {}, null, lv); assert.deepStrictEqual(p.statusEffects.suffragium, { turns: [30, 20, 10][lv - 1], castReduce: lv * 0.15 }); });
  assert(html.includes('if(left>0){\n            combatWorld.cast={'));
  for (const x of ['delete se.suffragium; // 시전 시간에 이미 반영했다\n          const lv=chosenLv||effSkills[pick];', 'delete se.suffragium; // 시전 없는 스킬을 써도 사라진다\n        let res = runSkillEffect(', 'delete p.statusEffects?.suffragium;\n  let result = runSkillEffect(', "if(sn==='수프라기움'&&!suffragiumPays()) continue;"]) assert(html.includes(x), x); }
for (const n of ['그랜드 크로스', '베넘 스플래셔']) { const i = html.indexOf('"' + n + '":{ rank:'); assert(!/ cooldown:/.test(html.slice(i, html.indexOf('\n', i))), n + ': 고정 재사용 대기는 없다'); }
assert(html.includes('runMonsterTurn(p, castingStats(s,combatWorld.cast))')); assert(html.includes('if(timing.wait) G.cooldowns[pick]=Date.now()+timing.wait;'));
console.log('OK - 그랜드 크로스·베넘 스플래셔의 시전과 대기 시간');
