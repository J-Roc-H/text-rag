#!/usr/bin/env node
/*
 * 세계지도 입구·실맵 계층 회귀 게이트
 *
 * 개요 지도에는 도시·필드와 실제 던전 입구를 함께 둔다. 입구를 고르면 그 던전의 원작 층이 펼쳐진다.
 * 2026-12-12: 옛 압축 묶음이 모두 원작 맵이 되어 묶음 처리(kind:'group')를 걷어냈다.
 */
const assert = require('assert');
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const read = (...parts) => fs.readFileSync(path.join(ROOT, ...parts), 'utf8');
const source = read('source', 'world-map.js');

assert(source.includes('isDungeonEntrance(name)'), 'overview must retain actual dungeon entrances');
assert(source.includes('overviewDungeonEntries()'), 'overview must build the entrance layer');
assert(source.includes('detailDungeonMaps(name)'), 'physical floors belong in the selected-dungeon detail');
assert(source.includes('worldMapToggleEntrances'), 'overview must offer a non-destructive entrance visibility control');
assert(source.includes('worldMapFocus'), 'overview must offer current/selected-map focus controls');
assert(/closest\('\.modal-body'\)[\s\S]{0,400}body\.scrollTop=/.test(source), '세로로는 바깥 창을 현재 위치까지 내린다(2026-12-31)');
assert(!source.includes("'group'"), 'legacy compression-group handling removed');
assert(!source.includes('worldMapOpenGroup'), 'world map must not reopen legacy compression-group detail');
new Function(source);

const maps = {
  '프론테라': {type:'마을', emoji:'🏰', level:1, safe:true, connected:['알데바란', '페이욘 동굴 1층']},
  '알데바란': {type:'마을', emoji:'🕰️', level:40, safe:true, connected:['프론테라', 'c_tower1']},
  '루티에': {type:'마을', emoji:'🎄', level:40, safe:true, connected:['루티에 장난감 공장']},
  '페이욘 동굴 1층': {type:'던전', emoji:'⚰', level:20, connected:['페이욘 동굴 3층']},
  '페이욘 동굴 3층': {type:'던전', emoji:'🦊', level:40, connected:[]},
  '루티에 장난감 공장': {type:'던전', emoji:'🎁', level:45, connected:[]},
  c_tower1: {kind:'map', mapId:'c_tower1', displayName:'시계탑 지상 1층', type:'던전', emoji:'⌛', level:40, connected:['c_tower2','alde_dun01']},
  c_tower2: {kind:'map', mapId:'c_tower2', displayName:'시계탑 지상 2층', type:'던전', emoji:'⌛', level:40, connected:['c_tower3']},
  c_tower3: {kind:'map', mapId:'c_tower3', displayName:'시계탑 지상 3층', type:'던전', emoji:'⌛', level:40, connected:['c_tower4']},
  c_tower4: {kind:'map', mapId:'c_tower4', displayName:'시계탑 지상 4층', type:'던전', emoji:'⌛', level:40, connected:[]},
  alde_dun01: {kind:'map', mapId:'alde_dun01', displayName:'시계탑 지하 1층', type:'던전', emoji:'⌛', level:40, connected:['alde_dun02']},
  alde_dun02: {kind:'map', mapId:'alde_dun02', displayName:'시계탑 지하 2층', type:'던전', emoji:'⌛', level:40, connected:['alde_dun03']},
  alde_dun03: {kind:'map', mapId:'alde_dun03', displayName:'시계탑 지하 3층', type:'던전', emoji:'⌛', level:40, connected:['alde_dun04']},
  alde_dun04: {kind:'map', mapId:'alde_dun04', displayName:'시계탑 지하 4층', type:'던전', emoji:'⌛', level:40, connected:[]}
};

function render({runtimeMaps=maps, currentMap='프론테라'}={}) {
  let rendered='';
  const detail={innerHTML:''};
  const windowObj={};
  const documentObj={
    querySelectorAll(){ return []; },
    getElementById(id){ return id==='wm-quick' ? {innerHTML:''} : detail; }
  };
  const execute = new Function('DB', 'G', 'window', 'document', 'openModal', 'closeModal', 'setTimeout', 'getMap', `${source}\nreturn window;`);
  const world = execute(
    {maps:runtimeMaps}, {currentMap}, windowObj, documentObj,
    (_title, html)=>{ rendered=html; }, ()=>{}, callback=>callback(), ref=>runtimeMaps[ref] || null
  );
  world.showWorldMapModal();
  return {world, detail, get html(){ return rendered; }};
}

function globalNodeNames(html) {
  return Array.from(html.matchAll(/data-name="([^"]+)"/g), match=>match[1]);
}
function worldLabels(html) {
  return Array.from(html.matchAll(/<text class="wm-label"[^>]*>([^<]*)<\/text>/g), match=>match[1]);
}

const main = render();
const overviewNodes = globalNodeNames(main.html);
assert(overviewNodes.includes('루티에 장난감 공장'), 'Toy Factory remains on the world overview');
assert(overviewNodes.includes('페이욘 동굴 1층'), 'Payon Cave entrance remains on the world overview');
assert(overviewNodes.includes('c_tower1'), 'clock-tower physical entrance remains on the world overview');
assert(!overviewNodes.includes('c_tower2') && !overviewNodes.includes('alde_dun01'), 'inner floors stay off the overview');

// A dense world overview can fold entrance markers for orientation, but this
// must be presentation-only: one action restores the same physical entries.
main.world.worldMapToggleEntrances();
const geographyNodes=globalNodeNames(main.detail.innerHTML);
assert(!geographyNodes.includes('루티에 장난감 공장'), 'geographic view can hide an entrance marker without deleting the dungeon');
assert(!geographyNodes.includes('페이욘 동굴 1층'), 'geographic view can hide an independent entrance marker without deleting it');
main.world.worldMapToggleEntrances();
const restoredNodes=globalNodeNames(main.detail.innerHTML);
assert(restoredNodes.includes('루티에 장난감 공장'), 'entrance toggle restores Toy Factory');
assert(restoredNodes.includes('페이욘 동굴 1층'), 'entrance toggle restores Payon Cave');

main.world.worldMapSelect('c_tower1');
const clockLabels=['시계탑 지상 1층','시계탑 지상 2층','시계탑 지상 3층','시계탑 지상 4층','시계탑 지하 1층','시계탑 지하 2층','시계탑 지하 3층','시계탑 지하 4층'];
clockLabels.forEach(label=>assert(main.detail.innerHTML.includes(label), `${label}: clock-tower physical map is listed in the entry detail`));
main.world.worldMapSelect('페이욘 동굴 1층');
assert(main.detail.innerHTML.includes('페이욘 동굴 3층'), 'ordinary dungeon floors remain reachable from their entrance detail');

// Run the renderer against the actual migration output, not only the compact mock.
const template=read('source','template.html');
function section(from, to) {
  const start=template.indexOf(from);
  const end=template.indexOf(to,start);
  assert(start>=0 && end>=0, `template section missing: ${from}`);
  return template.slice(start,end);
}
const resolver=section('const DB = {};','\nfunction loadDB()');
const live=new Function(`
  const STAT_KEYS=[];
  function totalStatPointsAt(){ return 0; }
  ${resolver}
  return {DB,installMapSpawns,installMapConnections,installPilotMaps,rebuildMapIndex,getMap,mapKey};
`)();
live.DB.maps=JSON.parse(read('source','data','db-maps.json'));
live.DB.mapSpawns=JSON.parse(read('source','data','db-map-spawns.json'));
live.DB.mapConnections=JSON.parse(read('source','data','db-map-connections.json'));
live.DB.prtPilot=JSON.parse(read('source','data','db-prt-pilot.json'));
live.DB.monsters=JSON.parse(read('source','data','db-monsters.json'));
// loadDB와 같은 순서: 출현 결속 → 원작 맵 → 연결 규칙(시계탑 열쇠)
live.rebuildMapIndex();
live.installMapSpawns(); live.rebuildMapIndex();
live.installPilotMaps(); live.rebuildMapIndex();
live.installMapConnections(); live.rebuildMapIndex();

let fullHtml='';
const fullDetail={innerHTML:''};
const fullExecute=new Function('DB','G','window','document','openModal','closeModal','setTimeout','getMap',`${source}\nreturn window;`);
const fullWorld=fullExecute(
  live.DB, {currentMap:'프론테라'}, {},
  {querySelectorAll(){ return []; },getElementById(id){ return id==='wm-quick' ? {innerHTML:''} : fullDetail; }},
  (_title,html)=>{ fullHtml=html; }, ()=>{}, callback=>callback(), live.getMap
);
fullWorld.showWorldMapModal();
const liveNodes=globalNodeNames(fullHtml);
const liveLabels=worldLabels(fullHtml);

['루티에 장난감 공장','페이욘 동굴 1층','알데바란 시계탑 1층','글래스트 헤임 입구'].forEach(name=>assert(liveNodes.includes(live.mapKey(name)), `${name}: independent dungeon entrance remains visible in production data`));
assert(!liveLabels.includes('게페니아') && !liveNodes.includes('게페니아'), 'no legacy compression label on the overview');
// 게페니아: 게펜에서 네 층 모두 들어가지만(원작 분수 무작위) 개요 지도의 입구는 1층 하나, 고르면 네 층이 펼쳐진다
const gefNodes=liveNodes.filter(n=>/^gefenia/.test(n));
assert.deepStrictEqual(gefNodes, ['gefenia01'], `Geffenia shows one overview entrance: ${gefNodes}`);
fullWorld.worldMapSelect('gefenia01');
['게페니아 1층','게페니아 2층','게페니아 3층','게페니아 4층'].forEach(label=>assert(fullDetail.innerHTML.includes(label), `${label}: listed under the Geffenia entrance`));

// 노드 태그는 data-name 뒤에 data-x·data-y가 온다 — 예전 정규식(data-name 바로 뒤 transform)은 아무것도 못 잡아 아래 두 검사가 비어 있었다(2026-12-12)
const points=Array.from(fullHtml.matchAll(/data-name="([^"]+)"[^>]*? transform="translate\(([^,]+),([^\)]+)\)"/g), match=>[match[1],Number(match[2]),Number(match[3])]);
assert(points.length>100, `node positions parsed (${points.length})`);
for(const [name,x,y] of points){
  const map=live.getMap(name);
  if(map && map.type==='던전') assert(x>=100 && x<=1600 && y>=-595 && y<=1325, `${name}: dungeon entrance stays inside overview bounds (world-map.js WM_BOUNDS)`);
}
for(let i=0;i<points.length;i++) for(let j=i+1;j<points.length;j++) {
  const [a,ax,ay]=points[i], [b,bx,by]=points[j];
  const aMap=live.getMap(a), bMap=live.getMap(b);
  if(!aMap || !bMap || (aMap.type!=='던전' && bMap.type!=='던전')) continue;
  assert(Math.abs(ax-bx)>=88 || Math.abs(ay-by)>=58, `${a} and ${b}: dungeon entrance overlaps another map node`);
}

// 입구 밀림 기록(tools/world_map_audit.js가 읽음): 자동 배치 입구마다 기준 지역·기준점·자리
const audit=fullWorld.worldMapEntranceAudit();
assert(audit.length>0 && audit.every(e=>e.name && e.anchor && e.base.length===2 && e.point.length===2), 'entrance placement log for the build audit');
assert(audit.some(e=>e.name==='gefenia01') && !audit.some(e=>/^gefenia0[234]$/.test(e.name)), 'Geffenia logged once');

const built = read('index.html');
assert(built.includes('id="world-map-v1"'), 'built page includes the world-map bundle');
assert(built.includes('overviewDungeonEntries()'), 'built page includes independent dungeon entrances');
assert(built.includes('detailDungeonMaps(name)'), 'built page includes selected-dungeon physical-map lists');
assert(!built.includes('worldMapOpenGroup'), 'built page does not expose discarded group drilldown');

console.log(`PASS world-map entrance regression: ${liveNodes.length} overview nodes, physical floors listed under their entrances`);
