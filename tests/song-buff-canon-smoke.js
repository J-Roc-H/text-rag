'use strict';
// 나에게 거는 노래와 춤 일곱 개, 앵콜(pre-re) (2027-01-01)
const assert = require('assert'), fs = require('fs'), { html } = require('./_item-effect-harness');
const DB = { skills: {} }, G = { player: null, battles: [] };
const F = new Function('DB', 'G', fs.readFileSync('source/item-effects.js', 'utf8') + '\nreturn { songBuff, healIdun, tickSongs, encoreCost, encoreBlock, combatSkillBlock, SONGS };')(DB, G);
const make = n => { const i = html.indexOf('"' + n + '":{ rank'), j = html.indexOf('\n}}', i) + 3; return new Function('G', 'DB', 'songBuff', 'healIdun', 'encoreCost', 'return ({' + html.slice(i, j) + '})')(G, DB, F.songBuff, F.healIdun, F.encoreCost)[n]; };
const s = { agi: 59, dex: 48, int: 64, luk: 61, vit: 45 };
// [열쇠, Lv1 · 능력치 0 · 수련 0, Lv10 · 능력치 s · 수련 10]
for (const [key, low, high] of [
  ['whistle', { turns: 60, flee: 1, pd: 1 }, { turns: 60, flee: 20, pd: 9 }],
  ['sunsetCross', { turns: 120, rate: 0.06 }, { turns: 120, rate: 0.22 }],
  ['bragi', { turns: 180, castReduce: 0.03, delayReduce: 0.03 }, { turns: 180, castReduce: 0.44, delayReduce: 0.82 }],
  ['idunApple', { turns: 180, sec: 0, hpPct: 7, heal: 35 }, { turns: 180, sec: 0, hpPct: 39, heal: 152 }],
  ['humming', { turns: 60, hit: 3 }, { turns: 60, hit: 35 }],
  ['luckyKiss', { turns: 120, crit: 11 }, { turns: 120, crit: 31 }],
  ['serviceForYou', { turns: 180, spPct: 16, spReduce: 23 }, { turns: 180, spPct: 36, spReduce: 61 }]
]) { assert.deepStrictEqual(F.songBuff(key, 1, {}, 0), low, key); assert.deepStrictEqual(F.songBuff(key, 10, s, 10), high, key); }
assert.strictEqual(F.songBuff('bragi', 9, {}, 0).delayReduce, 0.27);
// 스킬이 맞는 수련을 읽고, 고정 대기는 없다
for (const [n, key, lesson] of [['휘파람', 'whistle', '악기 수련'], ['석양의 어쌔신 크로스', 'sunsetCross', '악기 수련'], ['브라기의 시', 'bragi', '악기 수련'], ['이둔의 사과', 'idunApple', '악기 수련'],
  ['흥얼거림', 'humming', '채찍 수련'], ['행운의 키스', 'luckyKiss', '채찍 수련'], ['당신을 위한 서비스', 'serviceForYou', '채찍 수련']]) {
  const k = DB.skills[n] = make(n), p = { hp: 1, maxHp: 1000, skills: { [lesson]: 10 }, statusEffects: {} }; assert(!k.cooldown && k.buffKey === key);
  k.effect(p, s, null, 10); assert.deepStrictEqual(p.statusEffects[key], F.songBuff(key, 10, s, 10)); assert.strictEqual(p.hp, n === '이둔의 사과' ? 153 : 1);
}
// 이둔의 사과: 시작할 때와 6초마다 모두 30번, 최대 HP를 넘지 않고 버서크 중에는 쉰다
{ const p = { hp: 0, maxHp: 1e6, skills: {}, statusEffects: {} }; DB.skills['이둔의 사과'].effect(p, {}, null, 1); for (let i = 0; i < 180; i++) F.tickSongs(p, [], DB, () => {}); assert.strictEqual(p.hp, 35 * 30);
  const q = { hp: 990, maxHp: 1000, statusEffects: {} }; assert.strictEqual(F.healIdun(q, { heal: 35 }), 10); assert.strictEqual(q.hp, 1000); q.hp = 1; q.statusEffects.berserk = {}; assert.strictEqual(F.healIdun(q, { heal: 35 }), 0); }
// 앵콜
{ const e = make('앵콜'), p = G.player = { hp: 1, maxHp: 1, skills: {}, statusEffects: {}, weaponType: '단검' }; DB.skills['앵콜'] = e;
  assert.strictEqual(F.combatSkillBlock('앵콜', e, p, {}, null), '악기나 채찍을 장착하세요.'); p.weaponType = '채찍';
  assert.strictEqual(F.combatSkillBlock('앵콜', e, p, {}, null), '다시 부를 노래가 없습니다.'); assert.strictEqual(e.spCost(1), 1);
  p.lastSong = { name: '휘파람', lv: 7 }; assert.strictEqual(e.spCost(1), 24); p.skills['휘파람'] = 6; assert(F.encoreBlock(p)); p.skills['휘파람'] = 7; assert.strictEqual(F.encoreBlock(p), '');
  const r = e.effect(p, {}, null, 1); assert(r.msg.includes('앵콜') && r.msg.includes('휘파람 Lv.7')); assert.strictEqual(p.statusEffects.whistle.flee, 7);
  for (const n of ['앵콜', '임기응변']) assert(new RegExp('"' + n + '":\\{ rank:2, job:"JOB_BRD"[^\\n]*alsoJob:"JOB_DNC"').test(html), n + ': 댄서도 배운다');
  for (const n of F.SONGS) assert(html.includes('"' + n + '":{ rank'), n); }
// 계산에 연결
for (const x of ["bonus.pd=(bonus.pd||0)+se.whistle.pd", "(se.idunApple.hpPct||0)", "(se.serviceForYou.spPct||0)", "-(se.serviceForYou?.spReduce||0)", "p.weaponType!=='활'&&se.sunsetCross?.rate"]) assert(html.includes(x), x);
assert(!/hpBonus|spBonus:/.test(html));
console.log('OK - 나에게 거는 노래와 춤, 앵콜');
