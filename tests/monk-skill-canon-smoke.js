'use strict';
// 몽크 스킬 피해·아수라의 폭기 조건·축기는 원작(rAthena pre-re)을 따른다 (2027-01-01)
const assert = require('assert'), fs = require('fs'), { html } = require('./_item-effect-harness');
const ref = JSON.parse(fs.readFileSync('source/reference/rathena-pre-re/monk-skills.json', 'utf8')), calls = [], G = { battles: [] };
const src = fs.readFileSync('source/item-effects.js', 'utf8');
const real = new Function(src + '\nreturn { physicalCardDamage };')();
let damage = raw => raw;
const pick = n => { const i = html.indexOf(`"${n}":{ rank:`), j = html.indexOf('}}', i); assert(i > 0 && j > i, n); return html.slice(i, j + 2); };
const names = [...Object.keys(ref.ratio), '아수라 패황권', '축기', '폭기', '금강불괴'];
const i = html.indexOf('function skillBodyCost('), F = new Function('G', 'elemDmg', 'skillAttack', 'physicalCardDamage', 'plainPhysicalDamage', 'DB', 'meleeSkillHits', 'skillHits', 'landed', 'missTail', 'missed', 'farShot', 'noMastery', 'pierced',
  html.slice(i, html.indexOf('// 배운 스킬이 쓰는 재료는', i)) + `\nreturn { S:{${names.map(pick).join(',\n')}}, skillBodyBlock, sphereReserved };`)(
  G, (DB, el, t, d) => { calls.push(el); return d; }, () => 1000, (...a) => damage(...a), (...a) => damage(...a), {}, () => true, () => true, (n, s, mobs) => mobs, () => '', () => ({}), s => s, s => s, s => s);
const mob = (o = {}) => ({ currentHp: 1e9, def: 0, softDef: 0, statusEffects: {}, ...o });
const hit = (n, lv, p = {}, m = mob()) => { G.battles = [m]; const was = m.currentHp; F.S[n].effect({ sp: 0, statusEffects: { spiritSphere: 5 }, weaponElement: '화속성', ...p }, {}, m, lv); return Math.round(was - m.currentHp); };
for (const [n, [, r]] of Object.entries(ref.ratio)) r.forEach((v, k) => assert.strictEqual(hit(n, k + 1), v * 10 * (n === '탄지신통' ? k + 1 : 1), `${n} ${k + 1}`));
assert.strictEqual(hit('탄지신통', 5, { statusEffects: { spiritSphere: 2 } }), 7000, '가진 기만큼만 맞는다');
// 아수라: 남은 SP 1마다 10%p, 고정 피해, 방어 무시, 쓰고 나면 SP 0에 폭기 해제
ref.asura.flat.forEach((f, k) => { const p = { sp: 600, statusEffects: { explosion: { turns: 9 }, spiritSphere: 5 } }, m = mob(); damage = (raw, t, s, soft, hard) => { assert.deepStrictEqual([soft, hard], [0, 0]); return raw; };
  F.S['아수라 패황권'].effect(p, {}, m, k + 1); assert.strictEqual(Math.round(1e9 - m.currentHp), 68000 + f); assert.deepStrictEqual([p.sp, p.statusEffects.explosion, p.statusEffects.asuraAfter, calls.at(-1)], [0, undefined, { turns: ref.asura.spRegenStopSec }, '무속성']); });
// 폭기·금강불괴의 지속 시간과 수치, 계산 자리
for (let lv = 1; lv <= 5; lv++) { const p = {}; F.S['폭기'].effect(p, {}, null, lv); F.S['금강불괴'].effect(p, {}, null, lv);
  assert.deepStrictEqual(p.statusEffects, { explosion: { turns: ref.fury.sec, crit: ref.fury.crit[lv - 1] }, diamondBody: { turns: ref.steelbody.sec[lv - 1] } }); }
for (const x of ['if(se.diamondBody) hardDef=hardMDef=90;', 'if(se.diamondBody) aspdDelay = Math.min(2000, Math.floor(aspdDelay * 1.25));', 'bonus.crit+=(se.explosion.crit||0)', 'spRegen:(weightNoRegen||noRegenSe||se.explosion||se.asuraAfter||(', 'if(se.diamondBody){skipped=\'금강불괴 중 · 스킬 사용 불가\';return null;}', 'clearPlayerBad(p); if(p.statusEffects) delete p.statusEffects.asuraAfter;']) assert(html.includes(x), x);
assert(!/explosion\.atkRate|diamondBody\.dmgReduce/.test(html));
// 침투경: 방어력이 높을수록 세다
damage = real.physicalCardDamage;
assert.deepStrictEqual([hit('침투경', 5, {}, mob({ def: 50, softDef: 50 })), hit('침투경', 5, {}, mob({ def: 10, softDef: 5 })), hit('침투경', 5)], [9500, 1425, 1]);
// 축기: 한 번에 1개, 레벨 수까지
{ const p = { statusEffects: {} }, S = F.S['축기'], got = []; while (!F.skillBodyBlock(p, S, 3)) { S.effect(p, {}, null, 3); got.push(p.statusEffects.spiritSphere); } assert.deepStrictEqual(got, [1, 2, 3]); assert(F.skillBodyBlock(p, S, 3).includes('가득')); assert.strictEqual(F.skillBodyBlock(p, S, 4), ''); }
const five = { hp: 9, sp: 99, statusEffects: { spiritSphere: 5 } };
assert(F.skillBodyBlock(five, F.S['아수라 패황권'], 5).includes('폭기 상태')); five.statusEffects.explosion = {}; assert.strictEqual(F.skillBodyBlock(five, F.S['아수라 패황권'], 5), '');
// 자동 사냥에서 기 아끼기
const keep = (names, o = {}) => F.sphereReserved({ sp: o.sp ?? 300, statusEffects: { spiritSphere: o.have ?? 3, ...(o.se || {}) } }, F.S[o.sk || '맹룡과강'], 5, names, { 축기: o.lv ?? 5, 맹룡과강: 5, 폭기: 5, '아수라 패황권': 5, 금강불괴: 5 }, F.S, o.cd || {});
const all = ['축기', '맹룡과강', '폭기', '아수라 패황권'];
assert.deepStrictEqual([keep(all), keep(all, { se: { explosion: {} } }), keep(all, { se: { explosion: {} }, cd: { '아수라 패황권': 3 } }), keep(['축기', '맹룡과강', '폭기'], { se: { explosion: {} } }), keep(all, { sk: '폭기' })], [true, true, false, false, false]);
assert.deepStrictEqual([keep(['축기', '맹룡과강']), keep(all.slice(1)), keep(all, { lv: 4 }), keep(all, { have: 5 }), keep(['축기', '금강불괴'], { sp: 100 }), keep(['축기', '금강불괴'])], [false, false, false, false, false, true]);
assert(html.includes('&& sphereReserved(p,skill,lv,'));
console.log('OK - 몽크 피해', Object.keys(ref.ratio).length + 1, '종 · 폭기 조건 · 축기 1개씩 원작과 일치');
