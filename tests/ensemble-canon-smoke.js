'use strict';
// 합주 버프 네 개(pre-re): 전장의 북소리 · 니벨룽겐의 반지 · 불사신 지그프리드 · 김서방 돈벌었네 (2027-01-01)
const assert = require('assert'), fs = require('fs'), { html, extractFunction } = require('./_item-effect-harness');
const DB = { skills: {} }, G = { player: null, battles: [] };
const F = new Function('DB', 'G', fs.readFileSync('source/item-effects.js', 'utf8') + '\nreturn { songBuff, combatSkillBlock, incomingDamage, isBossType, getCardExpMul };')(DB, G);
for (const [n, key, one, five] of [
  ['전장의 북소리', 'warDrum', { turns: 60, atk: 50, def: 4 }, { turns: 60, atk: 150, def: 12 }],
  ['니벨룽겐의 반지', 'nibelung', { turns: 60, atk: 75 }, { turns: 60, atk: 175 }],
  ['불사신 지그프리드', 'siegfried', { turns: 60, eleRes: 0.6, statusRes: 0.1 }, { turns: 60, eleRes: 0.8, statusRes: 0.5 }],
  ['김서방 돈벌었네', 'richManKim', { turns: 60, expPct: 36 }, { turns: 60, expPct: 80 }]
]) {
  const i = html.indexOf('"' + n + '":{ rank'), k = DB.skills[n] = new Function('songBuff', 'return ({' + html.slice(i, html.indexOf('\n}}', i) + 3) + '})')(F.songBuff)[n], p = {};
  assert(!k.cooldown && k.buffKey === key, n); k.effect(p, {}, null, 1); assert.deepStrictEqual(p.statusEffects[key], one, n); k.effect(p, {}, null, 5); assert.deepStrictEqual(p.statusEffects[key], five, n);
}
// 니벨룽겐의 반지는 4레벨 무기에만. 앵콜로 다시 부를 때도 같다
{ const p = { statusEffects: {}, skills: { '니벨룽겐의 반지': 5 }, lastSong: { name: '니벨룽겐의 반지', lv: 5 } }; DB.skills['앵콜'] = {};
  for (const n of ['니벨룽겐의 반지', '앵콜']) { assert(F.combatSkillBlock(n, DB.skills[n], p, { weaponLevel: 3 }, null).includes('4레벨')); assert(!F.combatSkillBlock(n, DB.skills[n], p, { weaponLevel: 4 }, null)); } }
// 지그프리드: 무속성을 뺀 속성에, 장비 내성과 더해서 한 번
const hit = (element, s) => F.incomingDamage(1000, { element, kind: 'magic' }, s);
assert.strictEqual(hit('화속성', { songElemReduce: 80 }), 200); assert.strictEqual(hit('무속성', { songElemReduce: 80 }), 1000);
assert.strictEqual(hit('화속성', { songElemReduce: 60, cardElemReduce: { 화속성: 20 } }), 200); assert.strictEqual(hit('화속성', { songElemReduce: 80, cardElemReduce: { 화속성: 30 } }), 0);
// 김서방: 경험치에만, 보스형 제외
{ const exp = new Function('returnerMult', 'getCardExpMul', 'isBossType', extractFunction(html, 'function monsterExp(') + '\nreturn monsterExp;')(() => 1, F.getCardExpMul, F.isBossType), p = { statusEffects: { richManKim: { expPct: 80 } } };
  assert.deepStrictEqual(exp(p, { exp: 1000, jexp: 500 }, {}, {}), { exp: 1800, jexp: 900 }); assert.deepStrictEqual(exp(p, { exp: 1000, jexp: 500, bossType: true }, {}, {}), { exp: 1000, jexp: 500 }); }
for (const x of ["if(se.warDrum) wAtk+=(se.warDrum.atk||0);", "if(se.nibelung&&weaponLevel===4) wAtk+=(se.nibelung.atk||0);", "songElemReduce:(se.siegfried?.eleRes||0)*100"]) assert(html.includes(x), x);
console.log('OK - 합주 버프 네 개');
