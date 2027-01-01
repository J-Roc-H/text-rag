'use strict';
// 그랜드 크로스(pre-re): 현재 HP의 20%를 쓰고, 0.3초 간격 3번 때리며, 쓴 사람도 매번 절반을 입는다 (2027-01-01)
const assert = require('assert'), fs = require('fs'), { html } = require('./_item-effect-harness');
const src = fs.readFileSync('source/item-effects.js', 'utf8');
const DB = { elementMatrix: JSON.parse(html.match(/id="db-element"[^>]*>([\s\S]*?)<\/script>/)[1]), items: {} };
const api = new Function('DB', 'G', src + '\nreturn { grandCross, grandCrossSelfDamage, grandCrossRisky };')(DB, { battles: [] });
const P = x => ({ baseLv: 80, hp: 1e6, maxHp: 1e6, skills: {}, statusEffects: {}, equip: {}, weaponElement: '무속성', ...x });
const S = x => ({ baseAtk: 200, weaponAtk: 0, matk: 300, hardDef: 0, softDef: 0, hardMDef: 0, softMDef: 0, itemEffects: null, ...x });
const mob = x => ({ distance: 1, element: '무속성', elementLv: 1, race: '무형', size: '중형', def: 0, softDef: 0, vit: 0, lv: 1, currentHp: 1e6, hp: 1e6, statusEffects: {}, ...x });
const self = (p, s, lv = 10) => api.grandCrossSelfDamage(P(p), S(s), lv, DB);
const cast = (p, s, mobs, lv = 10) => api.grandCross(p, S(s), mobs, lv, DB, () => {});

// 세 번 때리고 세 번 입는다. 상성을 한 번만 거치는 내 피해는 적이 입는 피해의 절반
{ const p = P(), m = mob(), r = cast(p, {}, [m]); assert.deepStrictEqual([r.hits, r.dealt, r.hurt], [3, 7500, 3750]); assert.strictEqual(m.currentHp, 1e6 - 7500); assert.strictEqual(p.hp, 1e6 - 3750); }
// 쓰러지면 그 자리에서 끝난다. HP는 0 밑으로 내려가지 않는다
{ const p = P({ hp: 2000 }), m = mob(), r = cast(p, {}, [m]); assert.strictEqual(r.hits, 2); assert.strictEqual(p.hp, 0); assert.strictEqual(m.currentHp, 1e6 - 5000); }
// 먼저 죽은 적은 더 맞지 않고 나머지는 세 번 맞는다
{ const a = mob({ currentHp: 10 }), b = mob(); cast(P(), {}, [a, b]); assert.strictEqual(a.currentHp, 10 - 2500); assert.strictEqual(b.currentHp, 1e6 - 7500); }
// 내 방어: 물리 방어는 공격력 몫에서, 마법 방어는 마법력 몫에서
assert.strictEqual(self({}, { hardDef: 50, softDef: 20 }), (100 - 20 + 300) * 5 / 2);
assert.strictEqual(self({}, { hardMDef: 50, softMDef: 20 }), (200 + 150 - 20) * 5 / 2);
// 갑옷 속성 · 성속성 저항 · 인간형 저항 · 마법 면역 · 보호 버프
const holy = DB.elementMatrix[1].성속성;
assert.strictEqual(self({}, { itemEffects: { combat: { armorElement: '성속성' }, skill: {} } }), Math.floor(Math.max(0, holy.성속성) / 100 * 2500 / 2));
assert.strictEqual(self({}, { itemEffects: { combat: { armorElement: '불사속성' }, skill: {} } }), Math.floor(holy.불사속성 / 100 * 2500 / 2));
assert.strictEqual(self({}, { cardElemReduce: { 성속성: 50 } }), 625); assert.strictEqual(self({}, { cardRaceDmgReduce: { 인간형: 30 } }), 875);
assert.strictEqual(self({}, { cardMagicImmune: true }), 0); assert.strictEqual(self({ statusEffects: { assumptio: {} } }, {}), 625);
assert.strictEqual(self({ statusEffects: { devotion: { dmgReduce: 0.3 } } }, {}), 875);
// 자동 사냥: 쓰고 나서 최대 HP의 20%를 넘게 남길 때만 쓴다. 가장 세게 맞는 경우로 잰다
const risky = hp => api.grandCrossRisky(P({ hp, maxHp: 6000 }), S(), 10, DB);
assert.strictEqual(risky(6000), true); assert.strictEqual(api.grandCrossRisky(P({ hp: 6200, maxHp: 6000 }), S(), 10, DB), false);
{ const s = S({ weaponAtk: 200, weaponPower: 200, weaponMin: 0 }); assert.strictEqual(api.grandCrossRisky(P({ hp: 8000, maxHp: 8000 }), s, 10, DB), true); assert.strictEqual(api.grandCrossRisky(P({ hp: 9000, maxHp: 9000 }), s, 10, DB), false); }
// 실제 스킬: 현재 HP의 20%가 먼저 빠진다
{ const at = html.indexOf('"그랜드 크로스":{ rank:'), code = html.slice(html.indexOf('{', at), html.indexOf('\n}},', at) + 3), G = { battles: [] };
  const sk = new Function('DB', 'G', 'log', src + '\nreturn ' + code + ';')(DB, G, () => {}); assert(sk.needsTarget);
  for (const [hp, left] of [[1000, 800], [99, 80], [4, 4], [1, 1]]) { const p = P({ hp, maxHp: 5000 }); sk.effect(p, S({ cardMagicImmune: true }), null, 10); assert.strictEqual(p.hp, left); } }
// 쓰러지면 처치 보상까지만 챙기고 사망 처리로 간다. 자동·수동 모두
assert(/const fell=p\.hp<=0;[^]*?if\(!fell&&_endTurnIfBattlesEmpty\(\)\) return;[^]*?if\(fell\)\{ updateUI\(\); playerDown\(p,s\); return; \}/.test(html));
assert(/if\(fell\) playerDown\(p,s\);\r?\n  updateUI\(\); if\(!sk\.opensModal\)/.test(html));
console.log('OK - 그랜드 크로스: 3회 타격, 자기 피해, 사망, 자동 사냥 제한');
