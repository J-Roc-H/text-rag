#!/usr/bin/env node
/*
 * 세계지도 권역·입구·실맵 계층 회귀 게이트
 *
 * 세계 화면은 권역 16개, 권역 화면은 맵 타일과 던전 목록. 던전을 고르면 원작 층이 펼쳐진다(2027-01-01).
 * 어떤 맵도 지도에서 사라지지 않는 것이 이 시험의 목적이다: 새 맵이 어느 권역에도 없으면 실패한다.
 */
const assert = require('assert');
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const read = (...parts) => fs.readFileSync(path.join(ROOT, ...parts), 'utf8');
const source = read('source', 'world-map.js');

assert(!source.includes("'group'"), 'legacy compression-group handling removed');
assert(!source.includes('worldMapOpenGroup'), 'world map must not reopen legacy compression-group detail');
new Function(source);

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


// 창 하나를 흉내 낸다: openModal과 modal-body가 같은 글을 들고 있는다.
function open({maps=live.DB.maps, currentMap='프론테라', dest, getMap=live.getMap, G={}}={}) {
  const body={innerHTML:'', scrollTop:0};
  const results={innerHTML:''};
  const document={querySelector(){ return null; }, querySelectorAll(){ return []; },
    getElementById(id){ return id==='modal-body' ? body : id==='wm-results' ? results : null; }};
  const moves=[];
  const world=new Function('DB','G','window','document','openModal','closeModal','setTimeout','getMap','tryMove',`${source}\nreturn window;`)(
    Object.assign({},live.DB,{maps}), Object.assign({currentMap},G), {}, document,
    (_title,html)=>{ body.innerHTML=html; }, ()=>{}, callback=>callback(), getMap, to=>moves.push(to));
  world.showWorldMapModal(dest);
  return {world, results, moves, get html(){ return body.innerHTML; }};
}
const attrs=(html,cls,attr)=>Array.from(html.matchAll(new RegExp(`<button[^>]*class="${cls}[ "][^>]*>`,'g')), m=>(new RegExp(`${attr}="([^"]*)"`).exec(m[0])||[])[1]);
const tiles=html=>attrs(html,'wm-tile','data-name');
const floors=html=>attrs(html,'wm-floor','data-name');
const dungeons=html=>attrs(html,'wm-dungeon-row','data-dungeon');
const exits=html=>attrs(html,'wm-chip wm-exit','data-region');
const places=html=>attrs(html,'wm-chip wm-place','data-name');
const selected=html=>Array.from(html.matchAll(/<button[^>]*class="[^"]* selected[ "][^>]*data-name="([^"]+)"/g), m=>m[1]);
const regionTitle=html=>(/<div class="wm-title"><b>([^<]*)<\/b>/.exec(html)||[])[1];

// ── 전수: 교통 3곳을 뺀 모든 맵이 정확히 한 권역에 있고 화면에서 찾아갈 수 있다 ──
const transport=Object.keys(live.DB.maps).filter(k=>live.DB.maps[k].transport);
assert.strictEqual(transport.length,3,`transport maps: ${transport}`);
const walkable=Object.keys(live.DB.maps).filter(k=>!live.DB.maps[k].transport);
const main=open();
const audit=main.world.worldMapRegionAudit();
assert.strictEqual(audit.regions.length,16);
assert.deepStrictEqual(audit.unassigned,[],'어느 권역에도 없는 맵 — world-map.js WM_REGIONS groups에 묶음을 추가');
assert.deepStrictEqual(audit.unplacedFields,[],'지도 칸이 없는 필드 — WM_LAYOUT에 칸을 추가');
assert.deepStrictEqual(audit.misplaced,[]);
assert.deepStrictEqual(audit.duplicateGroups,[]);
assert.deepStrictEqual(audit.overlaps,[],'같은 칸을 차지한 타일');
assert.strictEqual(audit.regions.reduce((n,r)=>n+r.total,0),walkable.length);

// 감사 결과만 믿지 않고 실제로 그려진 단추를 권역마다 모두 눌러 센다
const found=new Map();
const see=(name,where)=>{ if(!found.has(name)) found.set(name,[]); found.get(name).push(where); };
for(const r of audit.regions){
  main.world.worldMapOpenRegion(r.id);
  const html=main.html;
  tiles(html).forEach(n=>see(n,`${r.id}:tile`));
  places(html).forEach(n=>see(n,`${r.id}:place`));
  assert(exits(html).length>0,`${r.id}: 다른 권역으로 나가는 출구가 있어야 한다`);
  assert(!/>(NaN|undefined)|NaN%|undefined%/.test(html),`${r.id}: 깨진 값`);
  const names=dungeons(html);
  assert.strictEqual(names.length,r.dungeons.length);
  for(const d of r.dungeons){
    // 이미 펼쳐져 있으면 접히므로 권역을 다시 연다
    main.world.worldMapSelect(tiles(html)[0]);
    main.world.worldMapOpenDungeon(d.name);
    const shown=d.maps.length>1 ? floors(main.html) : attrs(main.html,'wm-dungeon-row','data-name').filter(n=>n===d.maps[0]);
    assert.deepStrictEqual(shown,d.maps,`${d.name}: 층 목록`);
    shown.forEach(n=>see(n,`${r.id}:floor`));
  }
}
walkable.forEach(k=>assert.strictEqual((found.get(k)||[]).length,1,`${k}: 지도에서 정확히 한 번 찾을 수 있어야 한다 (${found.get(k)||'없음'})`));
transport.forEach(k=>assert(!found.has(k),`${k}: 교통 맵은 타일이 아니다`));

// 나중에 들어온 맵이 권역 표에 없으면 감사가 잡고, 화면에서는 그래도 가까운 권역에 보인다
{
  const added={type:'필드', groupLabel:'새 필드', displayName:'새 필드 01', mapId:'new_fild01', emoji:'🌿', level:'1~5', connected:['프론테라']};
  const maps=Object.assign({},live.DB.maps,{new_fild01:added});
  const view=open({maps, getMap:ref=>ref==='new_fild01' ? added : live.getMap(ref), dest:'new_fild01'});
  const a=view.world.worldMapRegionAudit();
  assert.deepStrictEqual(a.unassigned,['new_fild01']);
  assert.deepStrictEqual(a.unplacedFields,['new_fild01']);
  assert(places(view.html).includes('new_fild01') && regionTitle(view.html).includes('프론테라'));
}

// ── 세계 화면 ──
main.world.worldMapShowWorld();
const regionIds=attrs(main.html,'wm-region','data-region');
assert.strictEqual(new Set(regionIds).size,16,'세계 화면은 권역 16개');
assert.strictEqual(tiles(main.html).length,0,'세계 화면에 맵을 늘어놓지 않는다');
assert(/class="wm-region [^"]*current"[^>]*data-region="prontera"/.test(main.html),'현재 위치 권역 표시');

// ── 던전 입구와 층 ──
const at=(dest,currentMap)=>open({dest,currentMap}).html;
[['루티에 장난감 공장','루티에 장난감 공장'],['페이욘 동굴 1층','페이욘 동굴'],['알데바란 시계탑 1층','알데바란 시계탑'],['글래스트 헤임 입구','글래스트 헤임']]
  .forEach(([ref,group])=>{ const html=at(ref); assert(dungeons(html).includes(group) && selected(html).includes(live.mapKey(ref)),`${ref}: 던전이 펼쳐지고 선택된다`); });
const clock=at('c_tower1');
['시계탑 지상 1층','시계탑 지상 2층','시계탑 지상 3층','시계탑 지상 4층','시계탑 지하 1층','시계탑 지하 2층','시계탑 지하 3층','시계탑 지하 4층']
  .forEach(label=>assert(clock.includes(`aria-label="${label},`),`${label}: 시계탑 층 목록`));
// 게페니아: 게펜에서 네 층 모두 들어가지만(원작 분수 무작위) 입구는 하나, 고르면 네 층이 펼쳐진다
const geffen=at('게펜');
assert.strictEqual(dungeons(geffen).filter(n=>n==='게페니아').length,1,'게페니아 입구는 하나');
assert(!floors(geffen).some(n=>/^gefenia/.test(n)),'고르기 전에는 층을 펼치지 않는다');
const gefenia=at('gefenia01');
assert.deepStrictEqual(floors(gefenia),['gefenia01','gefenia02','gefenia03','gefenia04']);
['게페니아 1층','게페니아 2층','게페니아 3층','게페니아 4층'].forEach(label=>assert(gefenia.includes(`aria-label="${label},`),label));
// 옛 압축 묶음 이름(맵 열쇠가 아닌 옛 지명)은 타일·층 이름으로 나오지 않는다
found.forEach((_where,name)=>assert(live.DB.maps[name],`${name}: 실제 맵만 보인다`));

// ── 여는 곳: 현재 위치 · 목적지 · 던전 안쪽 · 비공정 ──
assert(regionTitle(at(undefined,'moc_fild20')).includes('소그라트 사막'));
assert(regionTitle(at('pay_dun03','프론테라')).includes('페이욘'));
const deep=at(undefined,'pay_dun03');
assert(regionTitle(deep).includes('페이욘') && /class="wm-floor [^"]*current selected[^"]*" data-name="pay_dun03"/.test(deep),'던전 안쪽 층에서 열면 그 층이 현재 위치');
assert(regionTitle(at(undefined,transport[0])).includes('유노'));
assert(selected(at('없는 맵','게펜')).includes('게펜'),'모르는 목적지는 현재 위치로');
assert(selected(at('프론테라 남쪽 평원','게펜')).includes('prt_fild08'),'퀘스트가 넘기는 옛 지명도 맞는 타일을 고른다');

// ── 연결 표시 ──
const bridges=html=>Array.from(html.matchAll(/class="wm-bridge[^"]*"/g)).length;
{
  // 맞닿은 왕복 연결만 다리로 잇는다: 리히타르젠 필드 03과 마을은 맞닿았지만 길이 없다
  const html=at('리히타르젠');
  assert.strictEqual(bridges(html),3,'리히타르젠 권역의 맞닿은 연결은 셋');
  assert(/class="wm-oneway/.test(at('코모도')),'단방향(코모도 필드 07 → 04)은 화살표');
  assert(!/class="wm-oneway/.test(html));
}
// 권역 밖으로 나가는 경로는 출구에 「가는 길」이 표시된다
{
  const view=open({dest:'게펜'});
  view.world.worldMapOpenRegion('prontera','프론테라'); // 현재 위치를 고르면 경로가 없다
  assert(!/wm-exit route/.test(view.html));
  view.world.worldMapSelect('게펜');
  assert(/wm-tile [^"]*route/.test(view.html),'도착 권역 안의 길이 강조된다');
  view.world.worldMapShowWorld();
  assert(/wm-link route/.test(view.html),'세계 화면에서도 가는 길이 강조된다');
}

// ── 찾기 ──
{
  const view=open();
  const search=q=>{ view.world.worldMapSearch(q); return attrs(view.results.innerHTML,'wm-result','data-name'); };
  assert.strictEqual(search('prt_fild08')[0],'prt_fild08');
  assert.strictEqual(search('PRT_FILD08')[0],'prt_fild08');
  assert.strictEqual(search('프론테라 08')[0],'prt_fild08');
  assert(search('지하수로').length>=8);
  assert(search('게페니아').includes('gefenia01'));
  assert.deepStrictEqual(search(''),[]);
  assert.deepStrictEqual(search('없는곳'),[]);
  assert(view.results.innerHTML.includes('찾는 맵이 없습니다'));
  transport.forEach(k=>assert.deepStrictEqual(search(live.DB.maps[k].displayName||k),[]));
  view.world.worldMapSelect('gef_fild10');
  assert(regionTitle(view.html).includes('게펜') && selected(view.html).includes('gef_fild10'));
}

// ── 이동 단추: 이웃이면 바로 이동 ──
{
  const view=open({dest:'prt_fild08'});
  assert(view.html.includes('이 지역으로 이동'));
  view.world.worldMapMoveSelected();
  assert.deepStrictEqual(view.moves,['prt_fild08']);
  view.world.worldMapFocus('current');
  assert(selected(view.html).includes('프론테라'));
}

const built = read('index.html');
assert(built.includes('id="world-map-v1"'), 'built page includes the world-map bundle');
assert(built.includes('worldMapRegionAudit'), 'built page includes the region map');
assert(!built.includes('worldMapOpenGroup'), 'built page does not expose discarded group drilldown');

console.log(`PASS world-map region regression: ${walkable.length} maps in 16 regions, each reachable exactly once`);
audit.regions.forEach(r=>console.log(`  ${r.name}: ${r.total} (타일 ${r.tiles}, 마을 안 ${r.places.length}, 던전 ${r.dungeons.length}묶음 ${r.dungeons.reduce((n,d)=>n+d.maps.length,0)}곳)`));
