'use strict';
// 몬스터의 부하 소환·부르기와 기 구체 피해(rAthena e985006 pre-re mob_summonslave, mob_skill_db, battle_get_spiritball_damage). (2027-01-02)
const assert = require('assert'), fs = require('fs'), { html, extractFunction, extractBetween, runCalcStats, makeDB } = require('./_item-effect-harness'), elementMatrix = JSON.parse(html.match(/id="db-element"[^>]*>([\s\S]*?)<\/script>/)[1]);
const J = p => JSON.parse(fs.readFileSync('source/' + p, 'utf8'));
const src = fs.readFileSync('source/item-effects.js', 'utf8'), monsters = J('data/db-monsters.json'), slaves = J('data/db-slaves.json'), items = J('data/db-items.json');
const ref = J('reference/rathena-pre-re/mob-skills.json'), sref = J('reference/rathena-pre-re/mob-slaves.json');
const byName = n => Object.keys(monsters).find(k => monsters[k].name === n);

// ── 1. 자료 ──
assert.strictEqual(Object.keys(slaves).length, Object.keys(sref.slaves).length); assert.ok(Object.keys(slaves).length >= 89);
assert.ok(!Object.values(monsters).some(m => m.slaves || m.slaveWaveMs), '손으로 적은 부하 목록은 없다');
for (const [k, m] of Object.entries(slaves)) {
  assert.ok(m.name && m.emoji && m.hp > 0 && m.walkMs > 0 && !monsters[k], k); assert.ok(!Number.isNaN(m.atk + m.def + m.hit + m.flee + m.atkDelay), k);
  for (const n of Object.keys(m.drops)) assert.ok(items[n], k + ' ' + n);
  if (m.copy && !m.exp) assert.deepStrictEqual(m.zeny, [0, 0], k);
}
// 원작의 전투 중 소환 줄이 빠짐없이 옮겨졌다
for (const [id, [orig, , name]] of Object.entries(ref.pairs)) {
  const want = ref.mobs[orig].filter(r => /^NPC_SUMMON(SLAVE|MONSTER)$/.test(r[0]) && r[10].length).map(r => [r[1], r[10].length]);
  assert.deepStrictEqual((monsters[id].inflict || []).filter(e => e.summon).map(e => [e.n, e.summon.length]), want, name);
}

// ── 2. 소환 규칙 ──
const LOG = [], G = { battles: [], player: {} }, DB = { monsters, slaves, elementMatrix, statusEffects: {} };
const part = extractBetween(html, 'function bossFollowers(boss){', '// ══════════════════════════════════════════════');
const api = new Function('G', 'DB', 'log', 'josa', 'recordCombatEvent', 'ensureCombatWorld', 'createCombatMonster', 'evaluateMonsterAi', src + part +
  '\nreturn { summonIds, openingFollowers, keepsSummoning, followersOf, rollMobInflict, castMobSelf, advanceMobCast, joinOpeningFollowers, spawnFollowers, dismissBossFollowers, recallFollowers, masteryDamage, noMastery, physicalCardDamage, normalWeaponDamage };')(
  G, DB, m => LOG.push(m), () => '이', () => {}, () => G.battles.forEach(m => m.entityId = m.entityId || 'e' + ++seq), (id, b, x) => ({ ...b, ...x, sourceId: String(id), entityId: null }), () => ({ walkMs: 130 }));
let seq = 0;
const meet = (name, d = 5) => { const id = byName(name), b = monsters[id]; G.battles = [{ ...b, sourceId: id, currentHp: b.hp, maxHp: b.hp, statusEffects: {}, distance: d, entityId: 'boss' + ++seq }]; api.joinOpeningFollowers(G.battles[0], d); return G.battles[0]; };
const tally = () => G.battles.slice(1).reduce((o, m) => (o[m.sourceId] = (o[m.sourceId] || 0) + 1, o), {});
assert.deepStrictEqual(api.summonIds({ n: 7, summon: ['a', 'b', 'c'] }, () => 0.9), ['a', 'b', 'c', 'a', 'b', 'c', 'a'], '차례로 돈다');
assert.deepStrictEqual(api.summonIds({ n: 2, summon: ['a', 'b', 'c', 'd'] }, () => 0.99), ['d', 'a'], '종류보다 적으면 아무 자리부터');
// 만날 때: 나타날 때 줄 → 모자라면 평소 줄
for (const [name, want] of [['바포메트', { 100: 4 }], ['마야', { 418: 10 }], ['황금도둑벌레', { 108: 10 }], ['드라큘라', { s1419: 16 }], ['심연의 기사', { 85: 2 }], ['오크 로드', { 130: 5 }], ['포링', {}], ['로리루리', {}]]) { meet(name); assert.deepStrictEqual(tally(), want, name); }
{ const b = meet('월야화'); assert.deepStrictEqual(tally(), { [byName('구미호')]: 3, s1471: 5 }, '등장 때 3마리면 3 이하라 더 부른다');
  assert.ok(G.battles.slice(1).every(m => m.isSlave && m.masterId === b.entityId && m.distance === 5 && m.walkMs === 130 && m.entityId)); assert.strictEqual(b.focused, true); }
assert.ok(!meet('심연의 기사').focused, '싸우는 동안 새로 부르지 않는 대장은 부하부터 잡아도 된다');
// 싸우는 동안: 부하가 정해진 수 이하일 때만, 시전과 대기 뒤에
{ const b = meet('바포메트', 1), ctx = { mobs: G.battles, foes: 1 }, only = b.inflict.filter(e => e.summon); b.inflict = only;
  assert.strictEqual(api.rollMobInflict(b, false, () => 0, ctx), null); assert.ok(!b._cast, '4마리면 부르지 않는다');
  G.battles.pop(); api.rollMobInflict(b, false, () => 0, ctx); assert.ok(b._cast && b._cast.e.left === 3);
  const e = api.advanceMobCast(b, 700, () => {}); assert.ok(e.summon); const before = G.battles.length; api.castMobSelf(b, e, () => {}, () => 0);
  assert.strictEqual(G.battles.length, before + 6); assert.strictEqual(G.battles.at(-1).distance, 1);
  G.battles.splice(1); b._clock = 5000; assert.ok(!api.rollMobInflict(b, false, () => 0, ctx) && !b._cast, '10초 대기'); b._clock = 20000; api.rollMobInflict(b, false, () => 0, ctx); assert.ok(b._cast);
  delete b._cast; b._clock = 90000; api.rollMobInflict(b, false, () => 0, {}); assert.ok(!b._cast, '혼자 겨루는 계산에서는 부르지 않는다'); }
// 평생 한 번에 가까운 소환은 만날 때 이미 썼다
{ const b = meet('오크 베이비'); assert.strictEqual(G.battles.length, 3); G.battles.splice(1); b._clock = 60000; b.inflict = b.inflict.filter(e => e.summon); assert.ok(!api.rollMobInflict(b, false, () => 0, { mobs: G.battles })); }
// 부르기: 떨어져 있는 부하를 대장 곁으로
{ const b = meet('바포메트', 4); b.inflict = b.inflict.filter(e => e.recall); assert.ok(!api.rollMobInflict(b, false, () => 0, { mobs: G.battles }), '모두 곁에 있다');
  G.battles[1].distance = 1; const e = api.rollMobInflict(b, false, () => 0, { mobs: G.battles }); api.castMobSelf(b, e, () => {}); assert.strictEqual(G.battles[1].distance, 4); }
// 주인 없는 몬스터(아몬 라)는 대장이 쓰러져도 남고, 부하와 부하의 부하는 함께 사라진다
{ const b = meet('아몬 라'); const e = b.inflict.find(x => x.free); api.castMobSelf(b, e, () => {}, () => 0); assert.strictEqual(G.battles.length, 6); assert.ok(G.battles.slice(1).every(m => !m.isSlave && m.copy)); api.dismissBossFollowers(b); assert.strictEqual(G.battles.length, 6); }
{ const b = meet('디타르데우르스'); const h = G.battles[1]; assert.strictEqual(h.sourceId, 's1756'); api.castMobSelf(h, h.inflict.find(x => x.summon), () => {}, () => 0); assert.strictEqual(G.battles.length, 6); api.dismissBossFollowers(b); assert.deepStrictEqual(G.battles, [b]); }

// ── 3. 처치 보상과 표적 ──
{ const kill = mon => { const p = { zeny: 0, records: { totalExp: 0, totalZeny: 0 } }, quest = []; let zone = 0, left = 0;
    new Function('recordCombatEvent', 'addZoneKill', 'noteBossRoomKill', 'dismissBossFollowers', 'noteBossDefeat', 'logMvpDefeat', 'monsterExp', 'log', 'rollDrops', 'idleTrack', 'logKillSummary', 'gainBaseExp', 'gainJobExp', 'checkQuestKill', 'checkJobQuestKill', extractFunction(html, 'function awardKillReward(p, mon, set, stats, deferLevel=false){') + '\nreturn awardKillReward;')(
      () => {}, () => zone++, () => {}, () => left++, () => {}, () => {}, (q, m) => ({ exp: m.exp, jexp: m.jexp }), () => {}, () => 0, () => {}, () => {}, () => {}, () => {}, n => quest.push(n), () => {})(p, mon, {}, {});
    return [p.totalKills || 0, zone, quest.length, left]; };
  assert.deepStrictEqual(kill({ ...slaves.s1431 }), [0, 0, 0, 1], '소환판은 처치 기록에 들지 않는다'); assert.deepStrictEqual(kill({ ...slaves.s1123 }), [1, 1, 1, 1], '고블린은 진짜 몬스터다'); assert.deepStrictEqual(kill({ ...monsters[1] }), [1, 1, 1, 1]); }
{ const ai = new Function('getMonsterAiProfile', extractFunction(html, 'function evaluateMonsterAi(m){') + '\nreturn evaluateMonsterAi;')(() => ({ wiringState: 'enabled', behaviors: { immobile: true, cannotCounterattack: true, aggression: 'passive', walkMs: 400 } }));
  const a = ai({ isSlave: true, walkMs: 130 }), b = ai({}); assert.deepStrictEqual([a.canMove, a.canCounterattack, a.passive, a.walkMs], [true, true, false, 130]); assert.deepStrictEqual([b.canMove, b.canCounterattack, b.passive, b.walkMs], [false, false, true, 400]); }

// ── 4. 기 구체: 1개마다 방어와 배율 뒤에 3 ──
{ const wear = n => runCalcStats(makeDB({}), { player: { name: 't', job: '몽크', baseLv: 60, jobLv: 1, hp: 100, maxHp: 100, sp: 10, maxSp: 10, str: 50, agi: 40, vit: 10, int: 10, dex: 40, luk: 10, skills: {}, inventory: {}, equip: {}, statusEffects: n ? { spiritSphere: n } : {} } });
  assert.deepStrictEqual([0, 1, 5].map(n => wear(n).sphereAtk), [0, 3, 15]);
  const m = d => ({ name: '적', race: '무형', size: '중형', element: '무속성', elementLv: 1, def: d, softDef: 0, currentHp: 1e9, statusEffects: {} }), p = { weaponType: '너클', weaponElement: '무속성', skills: {}, statusEffects: {} };
  const DB2 = { elementMatrix, sizeMatrix: {} }, s = o => ({ baseAtk: 100, weaponAtk: 100, weaponPower: 100, weaponMin: 100, ...o });
  for (const d of [0, 50]) { const hit = o => { const h = api.normalWeaponDamage(p, s(o), m(d), {}, DB2, false); return h.tot; }; assert.strictEqual(hit({ sphereAtk: 15 }) - hit({}), 15, '평타, 방어 ' + d); assert.strictEqual(api.physicalCardDamage(700, m(d), s({ sphereAtk: 15 }), 0, d, true) - api.physicalCardDamage(700, m(d), s(), 0, d, true), 15); }
  assert.strictEqual(api.masteryDamage(m(0), { sphereAtk: 6, mastery: { atk: 10, demon: 0, beast: 0 } }), 16); assert.strictEqual(api.masteryDamage(m(0), api.noMastery({ sphereAtk: 15 })), 0, '침투경·아수라 패황권');
  assert.ok(html.includes('sphereAtk:Math.max(0,(s.sphereAtk||0)-3)'), '맹룡과강은 쓰고 남은 기 구체만'); }
console.log('OK - 부하 소환과 기 구체 피해');
