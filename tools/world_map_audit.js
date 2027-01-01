// 세계지도 권역 검사 (2026-12-12 입구 밀림 검사 → 2027-01-01 권역 검사) — build.py가 부른다. 파일은 고치지 않는다.
// 비공정 기내·환승구역을 뺀 모든 맵이 한 권역에 속하고 타일·던전 층 중 하나로 찾아갈 수 있는지, 같은 칸에 타일이 겹치지 않는지 본다.
// 고치는 법: source/world-map.js의 WM_REGIONS groups에 묶음 이름을 넣고, 필드는 WM_LAYOUT(또는 WM_REGION_CELLS)에 칸을 적는다.
// 사용: node tools/world_map_audit.js        (출력 첫 줄 OK/WARN, 종료 코드는 늘 0)
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const read = (...p) => fs.readFileSync(path.join(root, ...p), 'utf8');

const template = read('source', 'template.html');
const sec = (a, b) => { const s = template.indexOf(a); if (s < 0) throw new Error(`template section missing: ${a}`); return template.slice(s, template.indexOf(b, s)); };
const live = new Function(`const STAT_KEYS=[]; function totalStatPointsAt(){ return 0; }
${sec('const DB = {};', '\nfunction loadDB()')}
return {DB,installMapSpawns,installMapConnections,installPilotMaps,rebuildMapIndex,getMap};`)();
for (const [k, f] of [['maps', 'db-maps'], ['mapSpawns', 'db-map-spawns'], ['mapConnections', 'db-map-connections'],
  ['prtPilot', 'db-prt-pilot'], ['monsters', 'db-monsters']]) live.DB[k] = JSON.parse(read('source', 'data', `${f}.json`).replace(/^﻿/, ''));
// loadDB와 같은 순서
live.rebuildMapIndex(); live.installMapSpawns(); live.rebuildMapIndex();
live.installPilotMaps(); live.rebuildMapIndex(); live.installMapConnections(); live.rebuildMapIndex();

const world = new Function('DB', 'G', 'window', 'document', 'openModal', 'closeModal', 'setTimeout', 'getMap',
  `${read('source', 'world-map.js')}\nreturn window;`)(
  live.DB, { currentMap: '프론테라' }, {}, { querySelectorAll() { return []; }, getElementById() { return { innerHTML: '' }; } },
  () => {}, () => {}, (cb) => cb(), live.getMap);

const label = (n) => (live.getMap(n) || {}).displayName || n;
const audit = world.worldMapRegionAudit();
const issues = [
  ...audit.unassigned.map((n) => `${label(n)}(${n}) 권역 없음: WM_REGIONS groups에 묶음을 추가`),
  ...audit.unplacedFields.map((n) => `${label(n)}(${n}) 지도 칸 없음: WM_LAYOUT에 칸을 추가`),
  ...audit.misplaced.map((n) => `${label(n)}(${n}) 권역 화면에서 한 번만 나오지 않음`),
  ...audit.duplicateGroups.map((g) => `${g} 묶음이 두 권역에 적힘`),
  ...audit.overlaps.map(([r, a, b]) => `${r}: ${label(a)}(${a})와 ${label(b)}(${b}) 칸이 겹침`),
];

if (!issues.length) console.log(`OK - world map region audit (${audit.regions.length} regions, ${audit.regions.reduce((n, r) => n + r.total, 0)} maps)`);
else {
  console.log(`WARN - world map region audit: ${issues.length} issue(s)`);
  issues.forEach((e) => console.log(`  - ${e}`));
}
