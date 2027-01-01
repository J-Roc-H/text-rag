'use strict';
// 합주 버프 네 개(pre-re): 전장의 북소리 · 니벨룽겐의 반지 · 불사신 지그프리드 · 김서방 돈벌었네 (2027-01-01)
const assert = require('assert'), fs = require('fs'), { html, extractFunction } = require('./_item-effect-harness');
const DB = { skills: {} }, G = { player: null, battles: [] };
const F = new Function('DB', 'G', 'log', 'josa', fs.readFileSync('source/item-effects.js', 'utf8') + '\nreturn { SONGS, playingSong, stopSongs, tickSongs, songBuff, combatSkillBlock, incomingDamage, isBossType, getCardExpMul };')(DB, G, () => {}, () => '가');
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
{ const p = { weaponType: '악기', statusEffects: {}, skills: { '니벨룽겐의 반지': 5 }, lastSong: { name: '니벨룽겐의 반지', lv: 5 } }; DB.skills['앵콜'] = {};
  for (const n of ['니벨룽겐의 반지', '앵콜']) { assert(F.combatSkillBlock(n, DB.skills[n], p, { weaponLevel: 3 }, null).includes('4레벨')); assert(!F.combatSkillBlock(n, DB.skills[n], p, { weaponLevel: 4 }, null)); } }
// 지그프리드: 무속성을 뺀 속성에, 장비 내성과 더해서 한 번
const hit = (element, s) => F.incomingDamage(1000, { element, kind: 'magic' }, s);
assert.strictEqual(hit('화속성', { songElemReduce: 80 }), 200); assert.strictEqual(hit('무속성', { songElemReduce: 80 }), 1000);
assert.strictEqual(hit('화속성', { songElemReduce: 60, cardElemReduce: { 화속성: 20 } }), 200); assert.strictEqual(hit('화속성', { songElemReduce: 80, cardElemReduce: { 화속성: 30 } }), 0);
// 김서방: 경험치에만, 보스형 제외
{ const exp = new Function('returnerMult', 'getCardExpMul', 'isBossType', extractFunction(html, 'function monsterExp(') + '\nreturn monsterExp;')(() => 1, F.getCardExpMul, F.isBossType), p = { statusEffects: { richManKim: { expPct: 80 } } };
  assert.deepStrictEqual(exp(p, { exp: 1000, jexp: 500 }, {}, {}), { exp: 1800, jexp: 900 }); assert.deepStrictEqual(exp(p, { exp: 1000, jexp: 500, bossType: true }, {}, {}), { exp: 1000, jexp: 500 }); }
for (const x of ["if(se.warDrum) wAtk+=(se.warDrum.atk||0);", "if(se.nibelung&&weaponLevel===4) wAtk+=(se.nibelung.atk||0);", "songElemReduce:(se.siegfried?.eleRes||0)*100"]) assert(html.includes(x), x);
// 바드와 댄서가 모두 배운다(skill_tree): [바드 선행, 댄서 선행]
const head = n => { const i = html.indexOf('"' + n + '":{ rank'); assert(i > 0, n); return html.slice(i, html.indexOf('\n', i)); };
for (const [n, brd, dnc] of [['자장가', { 휘파람: 10 }, { 흥얼거림: 10 }], ['울부짖는 로키', { '석양의 어쌔신 크로스': 10 }, { '나를 잊지 말아요': 10 }], ['영원의 혼돈', { '울부짖는 로키': 1 }], ['불사신 지그프리드', { '브라기의 시': 10 }, { '행운의 키스': 10 }],
  ['김서방 돈벌었네', { '불사신 지그프리드': 3 }], ['전장의 북소리', { '이둔의 사과': 10 }, { '당신을 위한 서비스': 10 }], ['니벨룽겐의 반지', { '전장의 북소리': 3 }], ['심연속으로', { 자장가: 1 }]]) {
  const h = head(n), job = h.match(/ job:"(\w+)"/)[1], also = h.match(/alsoJob:"(\w+)"/)[1], req = JSON.parse(h.match(/[ ,]req:(\{[^}]*\})/)[1]), alt = h.match(/alternateReq:(\{[^}]*\})/), own = { [job]: req, [also]: alt ? JSON.parse(alt[1]) : req };
  assert.deepStrictEqual(own, { JOB_BRD: brd, JOB_DNC: dnc || brd }, n); assert(!/cooldown/.test(h), n); assert(F.SONGS.includes(n), n);
}
// 심연속으로: 60초 동안 젬스톤을 쓰지 않는다(미스트레스 카드와 같은 처리)
{ const i = html.indexOf('const SKILL_GEMS='), cost = new Function(html.slice(i, html.indexOf('function missingSkillItems', i)) + '\nreturn skillItemCost;')(), sk = { itemCost: { '블루 젬스톤': 1, 거미줄: 1 } }, two = { gemAlways: true, itemCost: { '블루 젬스톤': 2 } };
  assert.deepStrictEqual(F.songBuff('intoAbyss', 1), { turns: 60 }); const p = { statusEffects: {} }; assert.deepStrictEqual(cost(p, sk, {}), sk.itemCost); p.statusEffects.intoAbyss = { turns: 60 };
  assert.deepStrictEqual(cost(p, sk, {}), { 거미줄: 1 }); assert.deepStrictEqual(cost(p, two, {}), { '블루 젬스톤': 1 }); assert.deepStrictEqual(cost(null, sk, {}), sk.itemCost); }
// 모든 노래·춤·합주는 악기나 채찍이 있어야 하고, 부르는 중에 놓으면 내가 부른 것만 끊긴다
for (const n of F.SONGS) { const k = DB.skills[n] || (DB.skills[n] = { buffKey: head(n).match(/buffKey:"(\w+)"/)?.[1] }), p = { weaponType: '단검', statusEffects: {}, skills: {} };
  assert.strictEqual(F.combatSkillBlock(n, k, p, { weaponLevel: 4 }, null), '악기나 채찍을 장착하세요.', n); for (const w of ['악기', '채찍']) { p.weaponType = w; assert(!F.combatSkillBlock(n, k, p, { weaponLevel: 4 }, null), n); } }
{ const p = { weaponType: '채찍', baseLv: 50, statusEffects: { warDrum: { turns: 9, own: true }, whistle: { turns: 9 }, blessing: { turns: 9, own: true } } }; F.tickSongs(p, [], DB, () => {}); assert(p.statusEffects.warDrum);
  p.weaponType = '단검'; F.tickSongs(p, [], DB, () => {}); assert.deepStrictEqual(Object.keys(p.statusEffects), ['whistle', 'blessing']); }
assert(html.includes('sung.own=true; stopSongs(p,DB,song);'));
// 한 번에 한 곡: 바꿔 부르면 독창은 20초 남고 합주는 바로 끝난다. 자동 사냥은 부르던 노래가 끝날 때까지 기다린다
{ const p = { weaponType: '악기', statusEffects: { bragi: { turns: 150, own: true }, whistle: { turns: 9 }, warDrum: { turns: 50, own: true }, humming: { turns: 60, own: true } } };
  assert.strictEqual(F.playingSong(p, DB), '브라기의 시'); assert.deepStrictEqual(F.stopSongs(p, DB, '흥얼거림').sort(), ['브라기의 시', '전장의 북소리']);
  assert.deepStrictEqual(p.statusEffects, { bragi: { turns: 20 }, whistle: { turns: 9 }, humming: { turns: 60, own: true } }); assert.strictEqual(F.playingSong(p, DB), '흥얼거림');
  assert(html.includes("SONGS.includes(sn))&&playingSong(p,DB)) continue;")); }
console.log('OK - 합주 버프와 바드·댄서 습득');
