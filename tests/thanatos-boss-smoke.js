'use strict';
// 타나토스 타워 13층(봉인 → 중보스 넷 → 타나토스의 기억)과 보스형 구분. 실제 template.html 함수를 추출해 실행한다.
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const { extractBetween, extractFunction, html } = require('./_item-effect-harness');
const J = (...p) => JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'source', ...p), 'utf8').replace(/^﻿/, ''));
const monsters = J('data', 'db-monsters.json'), items = J('data', 'db-items.json'), drops = J('reference', 'rathena-pre-re', 'monster-drops.json');
const pilot = J('data', 'db-prt-pilot.json').maps, maps = J('data', 'db-maps.json'), cls = J('reference', 'rathena-pre-re', 'monster-class.json').class;
const DB = { monsters, items, maps, mvpRespawn: J('data', 'db-mvp-respawn.json') };
const KEYS = { 320: '고뇌의 파편', 319: '슬픔의 파편', 321: '절망의 파편', 322: '증오의 파편' };

// 1. 파편: 5~11층에 나오는 넷이 각자 100%, 기준 자료와 같고 아이템이 있다
const spawned = new Set(Object.entries(pilot).filter(([id]) => /^tha_t(0[5-9]|1[01])$/.test(id)).flatMap(([, m]) => m.spawns.map(([i]) => String(i)).concat(m.mvp ? [String(m.mvp)] : [])));
for (const [id, key] of Object.entries(KEYS)) {
  assert.strictEqual(monsters[id].drops[key], 100, key);
  assert.strictEqual(drops.drops[id][key][1], 100, key);
  assert(items[key] && !items[key]._krPending, key);
  assert(spawned.has(id), `${monsters[id].name}이 5~11층에 나온다`);
  // 13층에서 깨어나는 쪽은 파편·카드를 떨어뜨리지 않는다(파편이 되돌아오지 않게)
  assert.deepStrictEqual(Object.keys(monsters[id].summoned.drops), ['브리간', '다이아몬드 2캐럿', '다이아몬드 3캐럿']);
}

// 2. 봉인: 입장 → 넷 → 보스 → 닫힘과 재가동
function world(inv) {
  const G = { currentMap: 'tha_t12', battles: [], autoHunt: true, player: { inventory: inv, killCount: {} } }, logs = [];
  const getMap = (m) => (m === 'tha_t12' ? { displayName: '타나토스 타워 12층' } : maps[m]);
  const api = new Function('G', 'DB', 'logEvent', 'notify', 'toggleHunt', 'log', 'getMap', 'mapKey', 'mapLabel', 'updateUI', 'logSep', 'renderMonsters', 'ensureCombatRecord', 'createCombatMonster', 'josa', 'logMvpAppear', 'recordCombatEvent', 'joinOpeningFollowers', 'updateContextActions',
    extractFunction(html, 'function summonedForm(m){') + '\n' + extractBetween(html, 'const BOSS_SIGHT_CHANCE', 'function spawnMonsters(){')
    + '\nreturn { bossRoomLock, openBossRoom, spawnBossRoom, noteBossRoomKill, noteBossDefeat, syncBossRoom };')(
    G, DB, () => {}, () => {}, () => { G.autoHunt = !G.autoHunt; }, (m) => logs.push(m), getMap, (m) => m, (m) => m, () => api.syncBossRoom(G.player), () => {}, () => {}, () => {},
    (id, m, x) => Object.assign({}, m, x, { sourceId: String(id) }), () => '이', () => {}, () => {}, () => {}, () => {});
  const enter = () => { const l = api.bossRoomLock('thana_boss', G.player); if (l) return l.msg; api.openBossRoom('thana_boss', G.player); G.currentMap = 'thana_boss'; api.syncBossRoom(G.player); return ''; };
  const kill = () => { const m = G.battles.pop(); api.noteBossRoomKill(m); if (m.isMvp) api.noteBossDefeat(m); return m; };
  return { G, p: G.player, api, logs, enter, kill };
}
const full = (n) => Object.fromEntries(Object.values(KEYS).map((k) => [k, n]));
{
  const inv = full(1); delete inv['슬픔의 파편'];
  const w = world(inv), msg = w.enter();
  assert(msg.includes('슬픔의 파편') && !msg.includes('고뇌의 파편'), '모자란 파편만 알려 준다');
  assert.strictEqual(w.p.inventory['고뇌의 파편'], 1, '거절되면 쓰지 않는다');
}
{
  const w = world(full(2));
  assert.strictEqual(w.enter(), '');
  assert.deepStrictEqual(w.p.inventory, full(1), '하나씩만 쓴다');
  const seen = [];
  for (let i = 0; i < 4; i++) { w.api.spawnBossRoom(w.p, 'thana_boss', 5); const m = w.kill(); assert(!m.isMvp && m.exp === 10000); seen.push(m.sourceId); }
  assert.deepStrictEqual(seen.sort(), Object.keys(KEYS).sort());
  w.api.spawnBossRoom(w.p, 'thana_boss', 5);
  const boss = w.kill();
  assert(boss.isMvp && boss.name === '타나토스의 기억');
  assert(!w.p.bossRoomRun, '보스를 잡으면 닫힌다');
  w.api.spawnBossRoom(w.p, 'thana_boss', 5);
  assert.strictEqual(w.G.currentMap, 'tha_t12'); assert.strictEqual(w.G.autoHunt, false); assert.strictEqual(w.G.battles.length, 0);
  assert(/봉인이 아직/.test(w.enter()), '두 시간 동안 다시 열 수 없다');
  assert.deepStrictEqual(w.p.inventory, full(1));
  const real = Date.now; Date.now = () => real() + 7200001;
  try { assert.strictEqual(w.enter(), ''); } finally { Date.now = real; }
}
{ // 떠나면 닫히고, 새로고침은 떠난 것이 아니다
  const w = world(full(1)); w.enter(); w.G.currentMap = 'tha_t12'; w.api.syncBossRoom(w.p);
  assert(!w.p.bossRoomRun); assert(w.enter().includes('고뇌의 파편'));
  const r = world(full(1)); r.enter(); r.G.bossRoomIn = null; r.G.currentMap = 'prontera'; r.api.syncBossRoom(r.p);
  assert(r.p.bossRoomRun); assert.strictEqual(r.enter(), '');
}

// 2-1. 얼음 동굴 한가운데: 눈가루나 비늘 하나로 불길을 끄면 지킴이 없이 바로 크툴라낙스, 두 시간 뒤 다시
{
  const visit = (w) => { const l = w.api.bossRoomLock('ice_boss', w.p); if (l) return l.msg; w.api.openBossRoom('ice_boss', w.p); w.G.currentMap = 'ice_boss'; w.api.syncBossRoom(w.p); return ''; };
  const none = world({}); assert(visit(none).includes('냉동 눈가루') && !none.p.bossRoomRun);
  const w = world({ '냉동 눈가루': 2, '얼음 비늘': 1 }); assert.strictEqual(visit(w), '');
  assert.deepStrictEqual(w.p.inventory, { '냉동 눈가루': 1, '얼음 비늘': 1 }, '하나만 쓴다');
  w.api.spawnBossRoom(w.p, 'ice_boss', 5); const b = w.kill(); assert(b.isMvp && b.name === '크툴라낙스'); assert(!w.p.bossRoomRun);
  w.api.spawnBossRoom(w.p, 'ice_boss', 5); assert.strictEqual(w.G.currentMap, 'ice_dun03');
  assert(/불길이 아직/.test(visit(w)), '두 시간 동안 다시 열 수 없다');
  const s = world({ '얼음 비늘': 1 }); assert.strictEqual(visit(s), ''); assert.deepStrictEqual(s.p.inventory, {});
  s.G.currentMap = 'ice_dun03'; s.api.syncBossRoom(s.p); assert(!s.p.bossRoomRun, '물러나면 불길이 되살아난다');
}

// 3. 보스형 구분은 원작 표시와 같고, 업적은 그 표시로 센다
const got = Object.fromEntries(Object.entries(monsters).filter(([, m]) => m.bossType).map(([id, m]) => [id, m.bossType]));
assert.deepStrictEqual(got, cls);
const A = new Function('DB', extractFunction(require('fs').readFileSync(require('path').join(__dirname, '..', 'source', 'item-effects.js'), 'utf8'), 'function isBossType(m) {') + extractFunction(html, 'function killedBossKinds(p, mvpOnly){')
  + extractBetween(html, 'const ACHIEVEMENTS = [', '];') + '];return ACHIEVEMENTS;')(DB);
const req = (id, names) => A.find((a) => a.id === id).req({ killCount: Object.fromEntries(names.map((n) => [n, 1])) });
assert.strictEqual(req('boss1', ['피빛의 기사', '신벌의 대행자'].filter((n) => !Object.values(monsters).some((m) => m.name === n && m.bossType))), false, 'HP만 높은 몬스터는 아니다');
assert.strictEqual(req('boss1', ['이클립스']), true);
const mvps = Object.values(monsters).filter((m) => m.bossType === 'MVP').map((m) => m.name);
assert.strictEqual(req('mvp5', mvps.slice(0, 5)), true);
assert.strictEqual(req('mvp5', mvps.slice(0, 4).concat('이클립스')), false);
console.log('thanatos boss smoke: PASS');
