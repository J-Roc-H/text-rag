'use strict';
// 리플렉트 쉴드·디펜더·신의 뜻은 원작(rAthena pre-re)을 따른다 (2027-01-01)
const assert = require('assert'), fs = require('fs'), { html } = require('./_item-effect-harness');
const src = fs.readFileSync('source/item-effects.js', 'utf8');
const F = new Function('G', 'DB', 'log', src + '\nreturn { reflectShieldBack, applyIncomingItemReduction, make: code => eval("(" + code + ")") };')({}, { items: {} }, () => {});
function make(name) {
  const at = html.indexOf('"' + name + '":{ rank:'); assert(at >= 0, name);
  for (let e = html.indexOf('}}', at); ; e = html.indexOf('}}', e + 1)) { try { return F.make(html.slice(html.indexOf('{', at), e + 2)); } catch (err) { if (!(err instanceof SyntaxError)) throw err; } }
}
const P = o => ({ hp: 50, maxHp: 1000, equip: { 방패: '버클러' }, ...o }), use = (n, lv) => { const p = P(), r = make(n).effect(p, {}, null, lv); return { p, se: p.statusEffects, msg: r.msg }; };
// 1. 리플렉트 쉴드: 직접 쓰는 강화 스킬. 300초, 13~40%, 방패가 있을 때 근거리 물리만
{
  const sk = make('리플렉트 쉴드'); assert.deepStrictEqual([sk.type, sk.shieldOnly, sk.buffKey], ['버프', true, 'reflectShield']);
  for (let lv = 1; lv <= 10; lv++) {
    const { p, se, msg } = use('리플렉트 쉴드', lv); assert.deepStrictEqual(se.reflectShield, { turns: 300, rate: (10 + 3 * lv) / 100 }); assert.ok(msg.includes(` ${10 + 3 * lv}%`));
    const m = { name: '적', range: 1, currentHp: 1e6 }; assert.strictEqual(F.reflectShieldBack(p, m, 10000, () => {}), 1000 + 300 * lv); assert.strictEqual(m.currentHp, 1e6 - 1000 - 300 * lv);
  }
  const { p } = use('리플렉트 쉴드', 10), hit = (o, pl, d = 1000, ranged) => F.reflectShieldBack(pl || p, { name: '적', range: 1, currentHp: 1e6, ...o }, d, () => {}, ranged);
  assert.deepStrictEqual([hit({}), hit({ range: 3 }), hit({ range: 4 }), hit({}, null, 1000, true), hit({}, null, 0), hit({}, null, 1)], [400, 400, 0, 0, 0, 1]);
  assert.strictEqual(hit({}, { ...p, equip: {} }), 0, '방패를 벗으면 반사하지 않는다'); assert.strictEqual(hit({}, P({ skills: { '리플렉트 쉴드': 10 }, statusEffects: {} })), 0, '배우기만 해서는 반사하지 않는다');
  assert.ok(html.includes("if(!isSkillMagic) reflectShieldBack(p,m,mdg,log,inf?.ranged);") && html.includes('          reflectShieldBack(p,m,mdg,log,inf?.ranged);'), '물리 스킬과 평타 두 곳');
}
// 2. 디펜더: 180초, 20~80%, 공격은 20~0% 느려진다. 방어력은 그대로
for (let lv = 1; lv <= 5; lv++) assert.deepStrictEqual(use('디펜더', lv).se.defender, { turns: 180, reduce: (5 + 15 * lv) / 100, slow: (25 - 5 * lv) / 100 });
assert.ok(!/if\(se\.defender\)\s*\{\s*bonus\.def/.test(html));
{
  const line = html.match(/ *(if\(se\.defender&&p\.equip[^\n]*)/)[1], f = new Function('se', 'p', 'aspdDelay', line + '\nreturn aspdDelay;'), eq = { equip: { 방패: 'x' } };
  assert.deepStrictEqual([f({ defender: { slow: 0.2 } }, eq, 1000), f({ defender: { slow: 0 } }, eq, 1000), f({ defender: { slow: 0.2 } }, { equip: {} }, 1000), f({ defender: {} }, eq, 1000), f({ defender: { slow: 0.2 } }, eq, 1900)], [1200, 1000, 1000, 1000, 2000]);
}
// 3. 신의 뜻: 180초, 성속성·악마형 5~25%, 회복 없음. 카드 저항과는 더한다
for (let lv = 1; lv <= 5; lv++) { const { p, se } = use('신의 뜻', lv); assert.deepStrictEqual(se.godsBless, { turns: 180, holyRes: lv * 0.05 }); assert.strictEqual(p.hp, 50); }
{
  const line = html.match(/ *(if\(se\.godsBless\)[^\n]*)/)[1], f = (se, bonus) => { new Function('se', 'bonus', line)(se, bonus); return bonus; };
  const base = { elemReduce: { 성속성: 10 }, raceDmgReduce: { 악마: 30, 용족: 5 } }, b = f({ godsBless: { holyRes: 0.25 } }, { ...base });
  assert.deepStrictEqual(b, { elemReduce: { 성속성: 35 }, raceDmgReduce: { 악마: 55, 용족: 5 } }); assert.strictEqual(base.raceDmgReduce.악마, 30, '원본은 그대로');
  const s = { cardElemReduce: f({ godsBless: { holyRes: 0.25 } }, {}).elemReduce, cardRaceDmgReduce: f({ godsBless: { holyRes: 0.25 } }, {}).raceDmgReduce };
  const dmg = (race, element) => Math.round(F.applyIncomingItemReduction(1000, { attackerRace: race, element, kind: 'physical' }, s));
  assert.deepStrictEqual([dmg('악마', '무속성'), dmg('인간형', '성속성'), dmg('악마', '성속성'), dmg('인간형', '무속성')], [750, 750, 563, 1000]);
  const mons = JSON.parse(fs.readFileSync('source/data/db-monsters.json', 'utf8')); assert.ok(Object.values(mons).some(m => m.race === '악마'), '몬스터 자료가 쓰는 종족 이름과 같다');
}
console.log('OK - 리플렉트 쉴드, 디펜더, 신의 뜻');
