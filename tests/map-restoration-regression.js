#!/usr/bin/env node
/*
 * 지도·몬스터 원작 복원 P5 회귀 게이트
 *
 * 범위: P1 mapId 해석, P3 확정 출현군, P4 기존 세이브 이관, P6 확정 연결.
 * 2026-12-12: 마지막 옛 압축 묶음(게페니아)을 원작 맵으로 바꿔 묶음 장치(P2 그룹 UI·묶음 보류 이관)를 걷어냈다.
 * 2026-12-11: 글래스트 헤임 기사단·지하수로·시계탑은 원작 맵(db-prt-pilot.json)으로 옮겨 loadDB와 같은 순서로 설치한다.
 * 브라우저 API 없이 template.html의 실제 함수를 평가한다. 따라서 별도 구현을
 * 복제하지 않고, 다음 P3 스폰 반영 뒤에도 같은 경로를 검사한다.
 */
const assert = require('assert');
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const read = (...parts) => fs.readFileSync(path.join(ROOT, ...parts), 'utf8');
const source = read('source', 'template.html');
const baseMaps = JSON.parse(read('source', 'data', 'db-maps.json'));
const mapSpawns = JSON.parse(read('source', 'data', 'db-map-spawns.json'));
const mapConnections = JSON.parse(read('source', 'data', 'db-map-connections.json'));
const restorationLedger = JSON.parse(read('source', 'data', 'db-map-restoration-ledger.json'));
const monsters = JSON.parse(read('source', 'data', 'db-monsters.json'));
const prtPilot = JSON.parse(read('source', 'data', 'db-prt-pilot.json'));

for (const gone of ['installMapGroups', 'COMPRESSED_MAP_GROUPS', 'showMapGroupModal', 'split-group', 'db-map-groups'])
  assert(!source.includes(gone), `legacy group machinery removed: ${gone}`);
assert(!fs.existsSync(path.join(ROOT, 'source', 'data', 'db-map-groups.json')), 'legacy group data removed');

function section(from, to) {
  const start = source.indexOf(from);
  const end = source.indexOf(to, start);
  assert(start >= 0 && end >= 0, `template section missing: ${from}`);
  return source.slice(start, end);
}

const resolver = section('const DB = {};', '\nfunction loadDB()');
const migration = section('const SAVE_SCHEMA_VERSION =', '\n// 버전과 무관하게');
const runtime = new Function(`
  const STAT_KEYS=[];
  function totalStatPointsAt(){ return 0; }
  function baseExpNeed(){ return 1; } function jobExpNeed(){ return 1; } function getJobLvCap(){ return 50; } function normalizeJob(j){ return j; }
  ${resolver}
  ${migration}
  return { DB, installMapSpawns, installMapConnections, installPilotMaps, rebuildMapIndex, getMap, mapKey, mapLabel, mapConnections, getMapMoveRule, unmetMapMoveRequirement, validateMapRestorationLedger, resolveLegacyMapRef, migrateSave, SAVE_SCHEMA_VERSION };
`)();

runtime.DB.maps = structuredClone(baseMaps);
runtime.DB.mapSpawns = mapSpawns;
runtime.DB.mapConnections = mapConnections;
runtime.DB.mapRestorationLedger = restorationLedger;
runtime.DB.monsters = monsters;
runtime.DB.prtPilot = prtPilot;
runtime.rebuildMapIndex();
runtime.installMapSpawns();
runtime.rebuildMapIndex();
runtime.installPilotMaps();
runtime.rebuildMapIndex();
runtime.installMapConnections();
runtime.rebuildMapIndex();

const groups = Object.values(runtime.DB.maps).filter(map => map && map.kind === 'group');
const physicalMaps = Object.values(runtime.DB.maps).filter(map => map && map.kind === 'map');

assert.strictEqual(runtime.SAVE_SCHEMA_VERSION, 2, 'P4 schema version');
assert.strictEqual(groups.length, 0, 'no compressed UI group left (모두 원작 맵으로)');
const pilotCount = Object.keys(prtPilot.maps).length;
// 원작 출현표에 없는 보스 방(타나토스 타워 13층, 얼음 동굴 한가운데 — 스크립트 소환)만 따로 있다
const bossRooms = physicalMaps.filter(map => map.bossRoom).map(map => map.mapId);
assert.deepStrictEqual(bossRooms, ['thana_boss', 'ice_boss']);
assert.strictEqual(physicalMaps.length, pilotCount + 2, 'every other physical map is an original pilot map');
assert(physicalMaps.every(map => map.mapId && map.displayName), 'physical map schema');

const mapIds = physicalMaps.map(map => map.mapId);
assert.strictEqual(new Set(mapIds).size, mapIds.length, 'mapId must be unique');
assert.strictEqual(runtime.mapKey('gl_knt01'), 'gl_knt01', 'mapId lookup');
assert.strictEqual(runtime.mapLabel('gl_knt01'), '글래스트 헤임 기사단 1층', 'mapId display label');
assert.strictEqual(runtime.mapKey('c_tower1'), 'c_tower1', 'existing direct map gets original mapId');
for (const [old, id] of [['글래스트 헤임 입구', 'glast_01'], ['글래스트 헤임 기사단', 'gl_knt01'], ['글래스트 헤임 지하수로', 'gl_sew01'],
  ['알데바란 시계탑 1층', 'c_tower1'], ['알데바란 시계탑 심층', 'alde_dun01']]) assert.strictEqual(runtime.mapKey(old), id, `${old} -> ${id}`);
assert.strictEqual(runtime.resolveLegacyMapRef('프론테라 평원').mapId, 'prt_fild08', 'one-to-one legacy alias follows the pilot alias (프론테라 남쪽 평원 → prt_fild08)');

// P3 확정 출현군은 원작 맵 변환으로 비었다 — 출현은 원작 마릿수(spawnWeights)
assert.deepStrictEqual(mapSpawns.placements, {}, 'P3 placements moved to original pilot maps');
assert.deepStrictEqual(mapSpawns.directMaps, [], 'P3 direct maps moved to original pilot maps');
const convertedIds = ['c_tower1','c_tower2','c_tower3','c_tower4','alde_dun01','alde_dun02','alde_dun03','alde_dun04','gl_knt01','gl_knt02','gl_sew01','gl_sew02','gl_sew03','gl_sew04'];
convertedIds.forEach(mapId=>{
  const map=runtime.getMap(mapId);
  assert.strictEqual(map.spawnSource, 'rathena-pre-re', `${mapId}: original pilot map`);
  assert(map.monsters.length && map.monsters.every(id=>monsters[String(id)]), `${mapId}: spawns bound to TextRag monsters`);
});
assert(['gl_knt01', 'gl_knt02'].every(id=>runtime.getMap(id).monsters.includes(296)) && !monsters['313'], '앨리스 둘을 296으로 합쳐 기사단에 원작대로 나온다(2026-12-31)');

for (const to of ['알데바란', 'c_tower2', 'alde_dun01']) assert(runtime.mapConnections('c_tower1').includes(runtime.mapKey(to)), `c_tower1 -> ${to} (original warp)`);
assert(runtime.mapConnections('c_tower3').includes('c_tower4'), 'c_tower3 -> c_tower4 (original key NPC)');
assert.strictEqual(runtime.getMapMoveRule('c_tower3', 'c_tower4').requires.items[0], '시계탑의 열쇠', 'fourth-floor route preserves key condition');
assert.strictEqual(runtime.unmetMapMoveRequirement('c_tower3', 'c_tower4', {inventory:{}}), '시계탑의 열쇠', 'key route blocks without item');
assert.strictEqual(runtime.unmetMapMoveRequirement('c_tower3', 'c_tower4', {inventory:{'시계탑의 열쇠':1}}), null, 'key route opens with item');
assert.strictEqual(runtime.getMapMoveRule('c_tower2', 'alde_dun03'), null, 'random warp destination carries no move rule');

assert(!Object.hasOwn(restorationLedger, 'groups'), 'ledger has no split map group left');
assert.deepStrictEqual(runtime.validateMapRestorationLedger(), [], 'ledger permits only confirmed current map/spawn/connection data');
runtime.getMap('gefenia01').spawnVerified = true;
assert(runtime.validateMapRestorationLedger().includes('unlisted verified spawn:gefenia01'), 'ledger fails closed on an unlisted verified spawn');
delete runtime.getMap('gefenia01').spawnVerified;

const legacyMonsterIds = new Set([141, 151]);
const legacyRefs = Object.entries(runtime.DB.maps).flatMap(([mapKey, map]) =>
  (map.monsters || []).filter(id => legacyMonsterIds.has(id)).map(id => `${mapKey}:${id}`)
);
assert.deepStrictEqual(legacyRefs, [], 'legacy Bathory/Arclouze records are never active map spawns');
assert(!monsters['141'], '바토리 duplicate remains canonically removed');
assert(!monsters['151'], '아크로우즈는 418 아크라우스로 합쳤다(2026-12-31)');

// 마지막 옛 묶음(게페니아) 저장: 이제 묶음 보류 없이 1층으로 바로 옮긴다(옛 해금도 묶음 잠금의 해금 키 gefenia01로)
const gefSave = {
  name: '회귀검증', job: '노비스', statSystemV2: true,
  savedMap: '게페니아', currentMap: '게페니아',
  unlockedMaps: { '게페니아': true }, visitedMaps: { '게페니아': true },
  records: { mapTime: { '게페니아': 37 } }, offlineHunt: { map: '게페니아', at: 1 }
};
runtime.migrateSave(gefSave);
runtime.migrateSave(gefSave); // 반복 로드: 시간·기록 중복 금지
for (const [v, label] of [[gefSave.savedMap, 'savedMap'], [gefSave.currentMap, 'currentMap'], [gefSave.offlineHunt.map, 'offlineHunt']])
  assert.strictEqual(v, 'gefenia01', `게페니아 ${label} -> gefenia01`);
assert.strictEqual(gefSave.unlockedMaps.gefenia01, true, '게페니아 unlock -> gefenia01');
assert.strictEqual(gefSave.visitedMaps.gefenia01, true, '게페니아 visit -> gefenia01');
assert.strictEqual(gefSave.records.mapTime.gefenia01, 37, '게페니아 time -> gefenia01');
assert(!gefSave.unlockedMaps['게페니아'] && !Object.hasOwn(gefSave, 'mapGroupState'), 'no legacy group key or group mirror');

const directSave = {
  name:'직결 회귀검증', job:'노비스', statSystemV2:true,
  savedMap:'알데바란 시계탑 1층', currentMap:'알데바란 시계탑 1층',
  unlockedMaps:{'알데바란 시계탑 1층':true}, visitedMaps:{'알데바란 시계탑 1층':true},
  records:{mapTime:{'알데바란 시계탑 1층':12}}, offlineHunt:{map:'알데바란 시계탑 1층',at:1}
};
runtime.migrateSave(directSave);
runtime.migrateSave(directSave);
assert.strictEqual(directSave.savedMap, 'c_tower1', 'confirmed direct save map normalizes to mapId');
assert.strictEqual(directSave.currentMap, 'c_tower1', 'confirmed direct current map normalizes to mapId');
assert.strictEqual(directSave.offlineHunt.map, 'c_tower1', 'confirmed direct offline hunt normalizes to mapId');
assert.strictEqual(directSave.unlockedMaps.c_tower1, true, 'confirmed direct unlock normalizes to mapId');
assert.strictEqual(directSave.visitedMaps.c_tower1, true, 'confirmed direct visit normalizes to mapId');
assert.strictEqual(directSave.records.mapTime.c_tower1, 12, 'confirmed direct time normalizes to mapId');
assert(!directSave.unlockedMaps['알데바란 시계탑 1층'], 'legacy direct key does not persist after migration');

const buildScript = read('build.py');
const outputMatch = buildScript.match(/OUTPUT_PATH\s*=\s*os\.path\.join\(BASE,\s*"([^"]+)"\)/);
assert(outputMatch, 'build script declares an output path');
const built = read(outputMatch[1]);
assert(!built.includes('db-map-groups'), 'built output has no legacy map group block');
assert(!built.includes('{{__DATA_DB_MAP_SPAWNS__}}'), 'built output must inline map spawns');
assert(!built.includes('{{__DATA_DB_MAP_CONNECTIONS__}}'), 'built output must inline map connections');
let executableBlocks = 0;
for (const match of built.matchAll(/<script(?:\s[^>]*)?>([\s\S]*?)<\/script>/g)) {
  const code = match[1];
  if (!code.trim() || /^[\s\r\n]*[{\[]/.test(code)) continue;
  new Function(code);
  executableBlocks++;
}
console.log(`PASS map restoration regression: ${groups.length} groups, ${physicalMaps.length} maps, ${convertedIds.length} converted floors, ${executableBlocks} JS blocks`);
