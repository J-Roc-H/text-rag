'use strict';
// 원작 대조 때 「아직 작동 안 함」으로 남겨 두었던 카드 효과가 실제로 작동하는지 (소스 함수를 그대로 실행)
const assert = require('assert'), fs = require('fs'), path = require('path');
const h = require('./_item-effect-harness.js');
const { extractFunction, runCalcStats, makeDB, makePlayer, items } = h;
const root = path.join(__dirname, '..');
const html = fs.readFileSync(path.join(root, 'source/template.html'), 'utf8').replace(/\r\n/g, '\n');
const src = fs.readFileSync(path.join(root, 'source/item-effects.js'), 'utf8');
const monsters = JSON.parse(fs.readFileSync(path.join(root, 'source/data/db-monsters.json'), 'utf8'));
const statusEffects = JSON.parse(html.match(/id="db-status"[^>]*>([\s\S]*?)<\/script>/)[1]);
const elementMatrix = JSON.parse(html.match(/id="db-element"[^>]*>([\s\S]*?)<\/script>/)[1]);
const names = 'castWithMdefIgnore,skillCastReduction,CARD_SPELLS,pneumaBlocks,tickBerserk,isBerserk,triggerCardHurt,getCardKillDrops,rollCardKillZeny,CARD_DROP_GROUPS,triggerWeaponCardHit,transformMonster,applyIncomingItemReduction,applyOutgoingRaceElemSizeBossAtk,getCardDmgMul';
let now = 1e6;
const load = (G, extra) => new Function('Date', 'G', src + '\n' + (extra || '') + '\nreturn {' + names.split(',').map(n => `${n}:typeof ${n}==='undefined'?undefined:${n}`) + '};')({ now: () => now }, G);
const G = { battles: [] }, F = load(G), log = () => {};
const DB = Object.assign(makeDB(items), { statusEffects, elementMatrix, monsters });
const mob = o => Object.assign({ name: '표적', race: '동물', element: '무속성', size: '중형', lv: 50, hp: 1000, maxHp: 1000, currentHp: 1000, atk: 200, hit: 200, luk: 0, def: 0, softDef: 0, range: 1, distance: 1, statusEffects: {} }, o);
function wear(card, over) {
  DB.items['테스트무기'].wType = (over && over.weaponType) || '단검';
  const p = Object.assign(makePlayer('테스트무기 [1] <' + card.replace(/ 카드$/, '') + '>'), { hp: 1000, maxHp: 1000, sp: 10, maxSp: 500, statusEffects: {} }, over || {});
  return { p, s: runCalcStats(DB, { player: p }) };
}
const seq = a => { let i = 0; return () => a[Math.min(i++, a.length - 1)]; };

// 1. 무기 종류 조건
{
  const f = (c, w) => wear(c, { weaponType: w }).s, on = f('보우 가디언 카드', '활'), off = f('보우 가디언 카드', '단검');
  assert.strictEqual((on.itemEffects.skill.skillDmg || {})['애로우 샤워'], 50); assert.ok(!(off.itemEffects.skill.skillDmg || {})['애로우 샤워']);
}
// 2. 특정 몬스터: 주는 피해·받는 물리 피해
{
  const s = wear('에스터 카드').s;
  assert.ok(Math.abs(F.applyOutgoingRaceElemSizeBossAtk(1, mob({ name: '조개' }), s) - 1.3) < 1e-9); assert.strictEqual(F.applyOutgoingRaceElemSizeBossAtk(1, mob(), s), 1);
  const hit = (c, n, k) => F.applyIncomingItemReduction(100, { attackerName: n, kind: k || 'physical', element: '무속성', elementMatrix }, wear(c).s);
  assert.strictEqual(hit('본건 카드', '무낙'), 200); assert.strictEqual(hit('본건 카드', '포링'), 100); assert.strictEqual(hit('본건 카드', '무낙', 'magic'), 100);
  assert.strictEqual(hit('식양 카드', '소드 가디언'), 50);
}
// 3. 마법 방어 무시: 시전하는 동안만, 끝나면 되돌린다
{
  const t = mob({ softDef: 100 }), boss = mob({ softDef: 100, isMvp: true }), sk = { effect: (p, s, x) => x.softDef };
  const kat = wear('하이위자드 카트린느 카드').s, ves = wear('베스퍼 카드').s;
  assert.strictEqual(F.castWithMdefIgnore(sk, {}, kat, t, 1), 0); assert.strictEqual(F.castWithMdefIgnore(sk, {}, kat, boss, 1), 100);
  assert.strictEqual(F.castWithMdefIgnore(sk, {}, ves, boss, 1), 70); assert.strictEqual(F.castWithMdefIgnore({ ...sk, damageType: 'physical' }, {}, kat, t, 1), 100);
  assert.throws(() => F.castWithMdefIgnore({ effect() { throw new Error('x'); } }, {}, kat, t, 1)); assert.ok(t.softDef === 100 && boss.softDef === 100);
}
// 4. 캐스팅 한 스킬만
{ const s = wear('임프 카드').s; assert.ok(Math.abs(F.skillCastReduction(s, '화이어 볼트') - s.castReduction - 0.25) < 1e-9); assert.strictEqual(F.skillCastReduction(s, '콜드 볼트'), s.castReduction); }
// 5. 처치: 제니·묶음 드롭·상자
{
  const z = wear('크램프 카드').s; assert.strictEqual(F.rollCardKillZeny(z, seq([0.0099, 0.999])), 500); assert.strictEqual(F.rollCardKillZeny(z, seq([0.0101, 0.5])), 0); assert.strictEqual(F.rollCardKillZeny(wear('포링 카드').s, () => 0), 0);
  const t = wear('텐구 카드').s; assert.deepStrictEqual(F.getCardKillDrops(mob(), t, () => 0), [['마스텔라의 열매', 0.05]]); assert.deepStrictEqual(F.getCardKillDrops(mob(), t, () => 0.999), [['뻥튀기', 6]]);
  const w = wear('스템워름 카드').s; assert.deepStrictEqual(F.getCardKillDrops(mob(), w), [['폭우의 상자', 1]]); assert.deepStrictEqual(F.getCardKillDrops(mob({ race: '식물' }), w), []);
}
// 6. 맞았을 때: 자신에게도 상태이상, 텔레포트·아숨프티오·뉴마·어스퀘이크
{
  const hurt = (c, kind, r) => { const { p, s } = wear(c), m = mob(); G.battles = [m]; F.triggerCardHurt(p, s, m, DB, log, 10, kind || 'physical', r || (() => 0)); return { p, s, m }; };
  let r = hurt('스코글 카드'); assert.ok(r.p.statusEffects.bleeding && r.m.statusEffects.bleeding); assert.ok(!hurt('스코글 카드', 'magic').p.statusEffects.bleeding);
  assert.ok(hurt('안토니오 카드').p._cardWarp); assert.ok(!hurt('안토니오 카드', 'physical', () => 0.51).p._cardWarp);
  assert.strictEqual(hurt('하이프리스트 카드', 'magic').p.statusEffects.assumptio.turns, 20); assert.ok(!hurt('이렌드에베시 카드', 'magic').p.statusEffects.pneuma);
  r = hurt('이렌드에베시 카드'); assert.ok(F.pneumaBlocks(r.p, { range: 9 }) && !F.pneumaBlocks(r.p, { range: 1 }));
  const { p, s } = wear('이프리트 카드'), a = mob({ currentHp: 1e6, softDef: 999 }), b = mob({ currentHp: 1e6 }); G.battles = [a, b];
  F.CARD_SPELLS['어스퀘이크'](p, s, a, 2, DB); const one = Math.floor(Math.floor((s.baseAtk + s.weaponAtk) * 5) / 2);
  assert.strictEqual(1e6 - a.currentHp, one * 3); assert.strictEqual(a.currentHp, b.currentHp, '방어를 무시하고 고르게 나눈다');
  const buff = wear('호드렘린 카드'); F.triggerCardHurt(buff.p, buff.s, mob(), DB, log, 10, 'magic', () => 0); assert.ok(runCalcStats(DB, { player: buff.p }).pd >= buff.s.pd + 30, '마법에 맞아도 발동');
  const phys = wear('호드렘린 카드'); F.triggerCardHurt(phys.p, phys.s, mob(), DB, log, 10, 'physical', () => 0); assert.ok(runCalcStats(DB, { player: phys.p }).pd >= phys.s.pd + 30, '물리에 맞아도 발동');
}
// 7. 몬스터 변환: 보스 제외, HP 비율 유지
{
  const from = Object.values(monsters).find(m => m.name === '포링'), t = Object.assign({}, from, { maxHp: from.hp, currentHp: from.hp / 2, distance: 3, sourceId: 'x' });
  assert.ok(F.transformMonster(t, DB, log, () => 0.5)); const to = Object.values(monsters).find(m => m.name === t.name && m.hp === t.maxHp);
  assert.ok(to && t.name !== '포링' && !t.isMvp && t.distance === 3 && t.currentHp === Math.max(1, Math.floor(to.hp / 2)), t.name); assert.deepStrictEqual(t.drops, to.drops);
}
// 8. 버서크: 능력치와 끝나는 조건
{
  const over = { baseLv: 90, weaponType: '한손검' }, n = wear('로드나이트 세이렌 카드', over).s, z = wear('로드나이트 세이렌 카드', { ...over, statusEffects: { berserk: { turns: 300 } } }).s;
  assert.strictEqual(n.itemEffects.skill.grantSkill['버서크'], 1);
  assert.ok(z.maxHp > n.maxHp * 2 && z.softDef + z.hardDef + z.softMDef + z.hardMDef === 0 && z.flee === n.flee - Math.floor(n.flee / 2) && z.hpRegen + z.spRegen === 0);
  assert.ok(z.aspdDelay < n.aspdDelay || n.aspdDelay === 200);
  let p = { hp: 3000, maxHp: 3000, statusEffects: { berserk: { turns: 300 } } };
  for (let i = 0; i < 10; i++) { F.tickBerserk(p, log); p.statusEffects.berserk.turns--; } assert.strictEqual(p.hp, 2850);
  for (let i = 0; i < 290 && p.statusEffects.berserk; i++) { F.tickBerserk(p, log); if (p.statusEffects.berserk) p.statusEffects.berserk.turns--; }
  assert.ok(!p.statusEffects.berserk && p.hp === 100 && p.statusEffects.berserkAfter);
  p = { hp: 90, maxHp: 3000, statusEffects: { berserk: { turns: 200 } } }; F.tickBerserk(p, log); assert.ok(!F.isBerserk(p) && p.hp === 90);
}
// 9. 실제 몬스터 차례: 아숨프티오는 절반, 뉴마는 원거리 평타를 막는다
{
  const turn = extractFunction(html, 'function runMonsterTurn(p, s){');
  const run = (se, o) => {
    const { p, s } = wear('__없음', { statusEffects: se, hp: 1e5, maxHp: 1e5 }); Object.assign(s, { flee: 0, pd: 0, softDef: 0, hardDef: 0 }); const m = mob(o);
    const M = Object.create(Math); ['floor', 'max', 'min', 'round', 'trunc', 'abs'].forEach(k => M[k] = Math[k]); M.random = () => 0.5;
    new Function('Date', 'Math', 'G', 'DB', 'log', 'josa', 'recordCombatEvent', 'evaluateMonsterAi', 'combatWorld', 'p', 's', src + '\n' + turn + '\nreturn runMonsterTurn(p,s);')(
      { now: () => now }, M, { battles: [m], cooldowns: {} }, DB, log, () => '가', () => {}, () => ({ canCounterattack: true, canMove: true }), { entities: {} }, p, s);
    return 1e5 - p.hp;
  };
  const d = run({}, {}); assert.ok(d > 0); assert.strictEqual(run({ assumptio: { turns: 5 } }, {}), Math.floor(d / 2));
  assert.strictEqual(run({ pneuma: { turns: 5 } }, { range: 9 }), 0); assert.strictEqual(run({ pneuma: { turns: 5 } }, {}), d);
}
// 10. 새 음식·상자
{
  const p = { food_str: { turns: 9, v: 3 }, atkPotion: { turns: 9, v: 20 }, matkPotion: { turns: 9, v: 20 } }, a = wear('__없음').s, b = wear('__없음', { statusEffects: p }).s;
  assert.ok(b.str === a.str + 3 && b.totalMAtk === a.totalMAtk + 20 && b.weaponAtk + b.baseAtk > a.weaponAtk + a.baseAtk);
  assert.ok(items['봄버 스테이크'].buff.v === 3 && items['봄버 스테이크'].hpPct === 5 && items['초밥'].healMax === 60);
  Object.values(items).forEach(i => { [].concat(i.buff || []).forEach(b => assert.ok(html.includes('\n  ' + b.key + ':'), b.key)); });
}
console.log('OK - 남아 있던 카드 효과: 조건·몬스터별 피해·마법 방어 무시·처치 보상·피격 스킬·변환·버서크·음식');
