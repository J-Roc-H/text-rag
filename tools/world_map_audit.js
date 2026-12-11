// 세계지도 던전 입구 밀림 검사 (2026-12-12) — build.py가 부른다. 파일은 고치지 않는다.
// world-map.js가 자동 배치한 던전 입구(WM_LAYOUT에 없는 입구)가 기준 지역(가장 가까운 배치 지역)에서
// 격자 2칸(가로 95·세로 90)을 넘게 밀려났으면 한 줄씩 보인다 — 화면을 열어 보기 전에 잡으려는 것.
// 고치는 법: 그 입구를 WM_LAYOUT에 기준 지역 옆 칸으로 고정하거나(토르 화산 1층 전례), 주변 칸을 비운다.
// 사용: node tools/world_map_audit.js        (출력 첫 줄 OK/WARN, 종료 코드는 늘 0)
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const read = (...p) => fs.readFileSync(path.join(root, ...p), 'utf8');
const CELL_X = 95, CELL_Y = 90, LIMIT = 2;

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
const far = world.worldMapEntranceAudit().map((e) => {
  const cells = Math.max(Math.abs(e.point[0] - e.base[0]) / CELL_X, Math.abs(e.point[1] - e.base[1]) / CELL_Y);
  return { ...e, cells };
}).filter((e) => e.cells > LIMIT).sort((a, b) => b.cells - a.cells);

if (!far.length) console.log('OK - world map entrance audit');
else {
  console.log(`WARN - world map entrance audit: ${far.length} issue(s)`);
  // build.py 콘솔(cp949)에서도 깨지지 않게 줄표·화살표는 ASCII로
  far.forEach((e) => console.log(`  - ${label(e.name)}(${e.name}) ${e.cells.toFixed(1)}칸 밀림: 기준 ${label(e.anchor)} [${e.base}] -> [${e.point}]`));
}
