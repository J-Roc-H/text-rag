// TextRAG dynamic world map v1
// Source of truth: DB.maps.connected. This file only owns presentation/layout.
(function(){
  'use strict';

  const WM_LAYOUT = {
    // 묘르닐 권역이 y=25~205를 차지해(2026-12-11) 알데바란 쪽 묶음을 그 위로 올렸다 — 알데바란은 원작대로 mjolnir_12 바로 북쪽.
    // 유노 필드 12장(2026-12-11): tools/world_grid_from_warps.py 격자 그대로 알데바란 북쪽. 유노 마을은 필드 04 서쪽,
    // 루티에(원작은 NPC 이동)는 옛 슈발츠발드 국경 칸으로.
    'yuno_fild05':[365,-425], 'yuno_fild06':[460,-425],
    '유노':[270,-335], 'yuno_fild04':[365,-335], 'yuno_fild03':[460,-335], 'yuno_fild02':[555,-335],
    'yuno_fild07':[460,-245], 'yuno_fild08':[555,-245], 'yuno_fild09':[650,-245], 'yuno_fild10':[745,-245],
    'yuno_fild11':[460,-155], 'yuno_fild12':[555,-155], 'yuno_fild01':[650,-155],
    '알데바란':[650,-65],
    'xmas_fild01':[745,-65], '루티에':[840,-65],  // 알데바란 → 루티에 필드 → 루티에 (2026-12-31)
    // 휘겔 필드 7장(2026-12-11): 원작 워프대로 유노 필드 06·02·09 북동쪽에 맞물린다(04는 06의 동쪽·02의 북쪽, 07은 02의 동쪽·09의 북쪽).
    // 한 줄(y=-515) 위로 넓혔다. 휘겔 마을은 필드 06 동쪽
    'hu_fild01':[460,-515], 'hu_fild02':[555,-515], 'hu_fild03':[650,-515],
    'hu_fild04':[555,-425], 'hu_fild05':[650,-425], 'hu_fild06':[745,-425], '휘겔':[840,-425],
    'hu_fild07':[650,-335],
    // 아인브로크 필드 10장(2026-12-11): tools/world_grid_from_warps.py 격자를 리히타르젠과 안 겹치게 한 줄 위로.
    // 마을은 필드 04(서)·08(남) 사이
    'ein_fild01':[1160,-185],
    'ein_fild02':[1160,-95],
    'ein_fild03':[970,-5], 'ein_fild04':[1065,-5], 'ein_fild05':[1160,-5], 'ein_fild06':[1255,-5],
    '아인브로크':[1065,85], 'ein_fild07':[1255,85],
    'ein_fild08':[1065,175], 'ein_fild09':[1160,175], 'ein_fild10':[1255,175],
    // 리히타르젠 필드 3장(2026-12-11): 03은 아인브로크 필드 08 남쪽, 02는 그 서쪽(북쪽 아인브로크 필드 03과 이어짐),
    // 01은 02 남쪽이고 마을과 맞닿는다
    'lhz_fild02':[970,265], 'lhz_fild03':[1065,265],
    'lhz_fild01':[970,355], '리히타르젠':[1065,355],
    // 라헬 필드 13장(2026-12-11): tools/world_grid_from_warps.py --ignore-layout 격자 그대로(필드끼리 상대 위치 유지).
    // 원작은 필드 06이 리히타르젠 필드 01과 이어지지만 그 서쪽은 프론테라 필드가 차지해, 리히타르젠 동쪽 빈 칸에 둔다.
    // 라헬 마을은 필드 11(서)·12(동) 사이, 베인스 필드(아직 변환 전)는 필드 11·마을 남쪽
    'ra_fild01':[1350,175],
    'ra_fild02':[1160,265], 'ra_fild03':[1255,265], 'ra_fild04':[1350,265], 'ra_fild05':[1445,265], 'ra_fild06':[1540,265],
    'ra_fild07':[1160,355], 'ra_fild08':[1350,355], 'ra_fild09':[1445,355],
    'ra_fild10':[1065,445], 'ra_fild11':[1160,445], '라헬':[1255,445], 'ra_fild12':[1350,445],
    'ra_fild13':[1350,535],
    // 베인스 필드(2026-12-12): tools/world_grid_from_warps.py --relocate 제안 그대로 — 원작 모양 유지, 라헬 남동쪽
    // (원작은 라헬 필드 11·13 바로 남쪽이나 서쪽 열은 페이욘 필드가 차지). 토르 화산은 던전 자동 배치
    've_fild01':[1255,625], 've_fild02':[1350,625],
    've_fild03':[1160,715], 've_fild04':[1255,715], 've_fild06':[1350,715], '베인스':[1445,715],
    've_fild05':[1160,805], 've_fild07':[1445,805],
    // 토르 화산 1층: 자동 배치는 서쪽(페이욘 필드)·주변이 차서 라헬 북서쪽 멀리 밀려난다 — 입구(베인스 필드 03) 남동쪽 빈 칸에 고정
    'thor_v01':[1255,805],

    // 묘르닐 산맥 원작 필드 12장(2026-12-11): tools/world_grid_from_warps.py 제안 그대로(필드끼리 겹침·갈림 없음).
    'mjolnir_12':[650,25],
    'mjolnir_01':[270,115], 'mjolnir_02':[365,115], 'mjolnir_03':[460,115], 'mjolnir_04':[555,115], 'mjolnir_05':[650,115],
    'mjolnir_06':[365,205], 'mjolnir_07':[460,205], 'mjolnir_08':[555,205], 'mjolnir_10':[650,205], 'mjolnir_11':[745,205],
    'mjolnir_09':[555,295],
    // 게펜 권역 원작 필드 15장(2026-12-11): 같은 칸 체계, 원작 워프 가장자리 기준(gef_fild00 동쪽=prt_fild00,
    // gef_fild01 동쪽=prt_fild04, gef_fild02 동쪽=prt_fild07·남쪽=prt_fild10, gef_fild03 남쪽·gef_fild11 동쪽=prt_fild11).
    // 서쪽 끝 열(gef_fild06·08·12)이 x=80이라 지도 왼쪽 경계를 넓혔다.
    'gef_fild06':[80,205], 'gef_fild05':[175,205], 'gef_fild04':[270,205],
    'gef_fild08':[80,295], 'gef_fild07':[175,295], '게펜':[270,295], 'gef_fild00':[365,295],
    'gef_fild12':[80,385], 'gef_fild13':[175,385], 'gef_fild09':[270,385], 'gef_fild01':[365,385],
    'gef_fild14':[175,475], 'gef_fild10':[270,475], 'gef_fild03':[365,475], 'gef_fild02':[460,475],
    'gef_fild11':[270,565],
    '프론테라':[650,385],
    // P9 원작 맵 1:1 프론테라 시범: 원작 필드 12장. 원작 워프가 맵 어느 가장자리에 있는지로
    // 칸을 정했다(프론테라 기준 가로 95·세로 90). 이즈루드·소그라트 사막
    // 동부(moc_fild01)·게펜 필드도 같은 칸 체계에 둔다.
    'prt_fild00':[460,295], 'prt_fild01':[650,295], 'prt_fild02':[745,295], 'prt_fild03':[840,295],
    'prt_fild04':[460,385], 'prt_fild05':[555,385], 'prt_fild06':[745,385],
    'prt_fild07':[555,475], 'prt_fild08':[650,475],
    'prt_fild11':[365,565], 'prt_fild10':[460,565], 'prt_fild09':[555,565],
    // 페이욘 권역 원작 필드 11장: 원작 워프 가장자리 기준 칸(페이욘 기준 가로 95·세로 90, 북쪽이 위).
    // pay_fild04는 소그라트 사막(moc_fild01·02) 쪽에 붙은 칸이다.
    '페이욘':[840,655], 'pay_fild08':[935,655], 'pay_fild09':[1030,655],
    'pay_fild01':[840,745], 'pay_fild07':[935,745], 'pay_fild10':[1030,745],
    'pay_fild11':[745,835], 'pay_fild02':[840,835], 'pay_fild03':[935,835], '알베르타':[1030,835],
    'pay_fild05':[840,925], 'pay_fild06':[935,925],
    'pay_fild04':[745,565],

    '이즈루드':[745,475],
    // 소그라트 사막 원작 필드 11장(2026-11-24): 같은 칸 체계, 원작 워프 가장자리 기준.
    // moc_fild20은 옛 필드 여러 장을 합친 넓은 사막이라 칸 사이(모로크 동쪽)에 둔다.
    'moc_fild01':[650,565],
    'moc_fild07':[460,655], 'moc_fild02':[650,655],
    'moc_fild20':[555,700],
    '모로크':[460,745], 'moc_fild13':[650,745], 'moc_fild03':[745,745],
    'moc_fild12':[460,835], 'moc_fild11':[555,835],
    'moc_fild18':[460,925], 'moc_fild17':[555,925], 'moc_fild16':[650,925],
    // 코모도 원작 필드 9장(2026-12-11): tools/world_grid_from_warps.py 격자 그대로(소그라트 사막 서쪽)
    'cmd_fild01':[80,745], 'cmd_fild03':[175,745], 'cmd_fild05':[270,745],
    'cmd_fild02':[80,835], 'cmd_fild04':[175,835], 'cmd_fild06':[270,835], 'cmd_fild08':[365,835],
    'cmd_fild07':[270,925], 'cmd_fild09':[365,925],
    '코모도':[260,1005],
    // 움발라 원작 필드 4장(2026-12-11): 워프 격자 그대로 코모도 필드 01 북쪽·서쪽, 마을은 필드 04 북쪽
    'um_fild01':[-110,655], 'um_fild02':[-15,655], 'um_fild03':[80,655],
    'um_fild04':[-15,565],
    '움발라':[-15,475],
    '이그드라실 줄기':[690,1020],
    // 원작 순서: 이그드라실 줄기 → 니플헤임 필드 01 → 02 → 니플헤임 마을 (2026-12-11 원작 맵)
    'nif_fild01':[805,1020],
    'nif_fild02':[920,1020],
    '니플헤임':[1035,1020],

    // 새 세계 묶음(로컬라이징 투어 포함): 2026-12-12 베인스 필드 자리(원작 라헬 남쪽)를 비우려 225 아래 빈 칸으로
    // 옛 지역 6곳(2026-12-31): 차원 균열은 옛 칸과 그 남쪽, 쿤룬·모스코비아 필드는 항구(로컬라이징 투어) 동쪽,
    // 항구 묶음은 알베르타 둘레가 꽉 차 던전 입구들이 밀려나므로 지도 맨 아래 두 줄로 모았다(화면을 아래로 넓힘).
    // 마누크 필드는 원작 워프대로 01의 동쪽이 02·서쪽이 03
    'moc_fild21':[1210,970], 'moc_fild22':[1210,1060],
    'ama_dun01':[900,1150], 'ama_fild01':[1000,1150], '로컬라이징 투어':[1100,1150], 'gon_fild01':[1200,1150], 'mosk_fild02':[1300,1150],
    'lou_dun01':[900,1235], 'lou_fild01':[1000,1235], '포트말라야':[1100,1235], 'gon_dun01':[1200,1235], 'mosk_dun01':[1300,1235],
    // 아유타야(2026-12-31): 항구 묶음 아래 한 줄을 더 쓴다(화면을 85 넓힘)
    'ayo_dun01':[800,1320], 'ayo_fild02':[900,1320], 'ayo_fild01':[1000,1320],
    '이세계 캠프(아쉬바쿰)':[1340,970],
    // 스플렌디드 필드(2026-12-31): 원작 워프대로 02의 북쪽이 01, 남쪽이 03
    'spl_fild01':[1545,780], 'spl_fild02':[1545,870], 'spl_fild03':[1545,960],
    'man_fild01':[1450,1040], 'man_fild02':[1545,1040], 'man_fild03':[1355,1040]
  };

  const WM_REGION_LABELS = [
    {x:700,y:-575,text:'룬 미드가츠 · 슈발츠발드'},
    {x:1450,y:140,text:'아루나펠츠'},
    {x:1450,y:1120,text:'이세계'}
  ];
  // 던전 입구는 본 지도 안에서 도시·필드 곁에 보인다. 실제 층별 맵은 선택
  // 패널에서만 펼친다. 모든 층을 전역 캔버스에 뿌려 지도를 망가뜨리지 않는다.
  // 던전 입구 자동 배치 범위. 게펜 서쪽 끝 열(x=80)은 고정 배치라 이 범위와 무관하고, 화면(viewBox)만 왼쪽으로 넓혔다 —
  // 입구까지 왼쪽 끝으로 밀려나지 않게 자동 배치 범위는 그대로 둔다(2026-12-11). 움발라 필드(x=-110)까지 보이게 화면을 x=-160부터.
  const WM_BOUNDS = {minX:100,maxX:1600,minY:-595,maxY:1080};

  // Keep every original dungeon entrance available, while allowing the player
  // to temporarily read the geographic backbone without 40+ entrance labels.
  // The filter only affects the overview canvas; it never removes a map,
  // dungeon detail, monster roster, or movement route.
  const WM_STATE = {selected:null, showDungeonEntrances:true};

  function esc(v){
    return String(v == null ? '' : v)
      .replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;')
      .replace(/"/g,'&quot;').replace(/'/g,'&#39;');
  }

  // DB/G는 block-engine에서 최상위 const/let로 선언된다 — 클래식 <script>의 최상위
  // let/const 바인딩은 window에 올라가지 않는다(var와 다름). 그래서 window.DB로는
  // 항상 undefined만 나온다 — typeof로 전역 바인딩 존재 여부를 확인해야 한다.
  function mapData(name){
    if(typeof DB==='undefined' || !DB.maps) return null;
    if(DB.maps[name]) return DB.maps[name];
    // Connections in the legacy map graph may still use a Korean floor name.
    // Resolve it to its mapId record before doing presentation-only graph work.
    return typeof getMap==='function' ? getMap(name) : null;
  }
  function allNames(){ return (typeof DB!=='undefined' && DB.maps) ? Object.keys(DB.maps) : []; }
  function canonicalMapName(name){
    const m=mapData(name);
    if(!m) return String(name);
    if(m.mapId) return m.mapId;
    if(typeof DB!=='undefined' && DB.mapKeyByRecord) return DB.mapKeyByRecord.get(m) || String(name);
    return String(name);
  }
  function mapConnections(name){
    const m=mapData(name);
    return m && Array.isArray(m.connected)
      ? m.connected.map(canonicalMapName).filter(ref=>!!mapData(ref))
      : [];
  }
  function displayNameFor(name){
    const m=mapData(name);
    return m ? (m.displayName || name) : String(name);
  }
  function isDungeonMap(name){
    const m=mapData(name);
    return !!(m && m.type==='던전');
  }
  function dungeonAnchor(name){
    return nearestBase(name);
  }
  function dungeonPosition(base, occupied){
    // 입구끼리는 겹치지 않되, 전역 지도 바깥으로 흩어지지 않게 배치한다.
    // 원작 칸이 빽빽해진 뒤(2026-12-11 게펜 권역)에는 「같은 고리 안에서 왼쪽 위부터」 고르면 입구가 기준점에서
    // 수백 px 떨어진 곳으로 밀려났다 — 반 칸 간격 후보 중 기준점에 가장 가까운 빈자리를 고른다.
    let best=null, bestD=Infinity;
    for(let ix=-16;ix<=16;ix++){
      for(let iy=-20;iy<=20;iy++){
        if(!ix && !iy) continue;
        const point=[base[0]+ix*50, base[1]+iy*36];
        if(point[0]<WM_BOUNDS.minX || point[0]>WM_BOUNDS.maxX || point[1]<WM_BOUNDS.minY || point[1]>WM_BOUNDS.maxY) continue;
        const d=Math.hypot(ix*50, iy*36);
        if(d>=bestD) continue;
        const clear=occupied.every(other=>Math.abs(point[0]-other[0])>=88 || Math.abs(point[1]-other[1])>=58);
        if(clear){ best=point; bestD=d; }
      }
    }
    if(best) return best;
    // Last-resort scan also preserves the no-overlap rule.
    for(let y=WM_BOUNDS.minY+36;y<=WM_BOUNDS.maxY-36;y+=72){
      for(let x=WM_BOUNDS.minX+50;x<=WM_BOUNDS.maxX-50;x+=100){
        const point=[x,y];
        const clear=occupied.every(other=>Math.abs(point[0]-other[0])>=88 || Math.abs(point[1]-other[1])>=58);
        if(clear) return point;
      }
    }
    return [base[0],base[1]];
  }

  function undirectedNeighbors(name){
    const out = new Set();
    const key=canonicalMapName(name);
    mapConnections(name).forEach(n=>out.add(n));
    allNames().forEach(n=>{
      if(mapConnections(n).includes(key)) out.add(n);
    });
    return Array.from(out);
  }

  function nearestBase(name){
    if(WM_LAYOUT[name]) return name;
    const q=[name], seen=new Set([name]);
    while(q.length){
      const cur=q.shift();
      for(const n of undirectedNeighbors(cur)){
        if(seen.has(n)) continue;
        if(WM_LAYOUT[n]) return n;
        seen.add(n); q.push(n);
      }
    }
    return '프론테라';
  }

  function isNonDungeonRegion(name){
    const m=mapData(name);
    return !!(m && m.type!=='던전');
  }

  // 개요 지도에는 실제로 마을/필드에서 닿는 던전 입구만 놓는다. 2·3층처럼
  // 내부에서만 이어지는 맵은 아래 detailDungeonMaps()에서 원작 층별 목록으로 보여 준다.
  function isDungeonEntrance(name){
    if(!isDungeonMap(name)) return false;
    return undirectedNeighbors(name).some(isNonDungeonRegion);
  }

  function overviewDungeonEntries(){
    const entries=new Map();
    allNames().forEach(name=>{
      if(!isDungeonEntrance(name)) return;
      const key=canonicalMapName(name);
      entries.set(key,key);
    });
    // 한 던전의 여러 층이 같은 마을에서 바로 이어지면(게페니아: 게펜 분수 → 1~4층 무작위) 입구 노드는 첫 층 하나만 —
    // 나머지 층은 그 입구를 고르면 펼쳐지는 층 목록에 있다(2026-12-12). 필드에서 들어가는 입구(개미 지옥 1·2층 등)는 그대로
    const seen=new Map();
    Array.from(entries.keys()).sort().forEach(key=>{
      const m=mapData(key);
      if(!m || !m.groupLabel) return;
      const outsideMaps=undirectedNeighbors(key).filter(isNonDungeonRegion);
      if(!outsideMaps.every(n=>(mapData(n)||{}).safe)) return;
      const outside=outsideMaps.map(canonicalMapName).sort().join('|');
      const sig=m.groupLabel+'>'+outside;
      if(seen.has(sig)) entries.delete(key); else seen.set(sig,key);
    });
    return Array.from(entries.values()).sort((a,b)=>displayNameFor(a).localeCompare(displayNameFor(b),'ko'));
  }

  // A selected entry unfolds only its own original maps.
  function detailDungeonMaps(name){
    const result=[], queued=[canonicalMapName(name)], seen=new Set();
    while(queued.length){
      const current=canonicalMapName(queued.shift());
      if(seen.has(current)) continue;
      seen.add(current);
      const m=mapData(current);
      if(!m) continue;
      if(m.type!=='던전') continue;
      result.push(current);
      mapConnections(current).forEach(next=>{
        const target=mapData(next);
        if(target && target.type==='던전') queued.push(next);
      });
    }
    return result;
  }

  // 자동 배치한 던전 입구 기록(기준 지역·기준점·놓인 자리) — tools/world_map_audit.js가 밀림을 검사한다(2026-12-12)
  let entranceLog=[];
  function visibleLayout(){
    const result={};
    Object.keys(WM_LAYOUT).forEach(n=>{
      if(mapData(n)) result[n]=WM_LAYOUT[n].slice();
    });
    const clusters={};
    // Preserve every independent dungeon entrance (e.g. Payon Cave and Toy
    // Factory) in the overview.
    overviewDungeonEntries().filter(n=>!result[n]).forEach(n=>{
      const anchor=dungeonAnchor(n);
      (clusters[anchor]||(clusters[anchor]=[])).push(n);
    });

    const occupied=Object.values(result).map(point=>point.slice());
    entranceLog=[];
    Object.keys(clusters).sort((a,b)=>a.localeCompare(b,'ko')).forEach(anchor=>{
      const base=result[anchor] || WM_LAYOUT[anchor] || [650,385];
      clusters[anchor].forEach(name=>{
        const point=dungeonPosition(base,occupied);
        result[name]=point;
        occupied.push(point);
        entranceLog.push({name, anchor, base:base.slice(), point:point.slice()});
      });
    });
    return result;
  }

  function shortestPath(start, goal){
    if(start===goal) return [start];
    if(!mapData(start) || !mapData(goal)) return [];
    const q=[start], prev=new Map([[start,null]]);
    while(q.length){
      const cur=q.shift();
      const next=mapConnections(cur);
      for(const n of next){
        if(prev.has(n) || !mapData(n)) continue;
        prev.set(n,cur);
        if(n===goal){
          const path=[goal]; let p=cur;
          while(p){ path.push(p); p=prev.get(p); }
          return path.reverse();
        }
        q.push(n);
      }
    }
    return [];
  }

  function edgeKey(a,b){ return a<b ? a+'||'+b : b+'||'+a; }

  function typeClass(m){
    if(!m) return 'unknown';
    if(m.type==='마을') return 'town';
    if(m.type==='던전') return 'dungeon';
    return 'field';
  }

  function routeText(path){
    if(!path.length) return '현재 데이터 기준 이동 경로 없음';
    if(path.length===1) return '현재 위치';
    const short=path.length>7 ? path.slice(0,3).concat(['…'],path.slice(-3)) : path;
    return short.map(displayNameFor).join(' → ') + ` · ${path.length-1}구간`;
  }

  function monsterRoster(name){
    const m=mapData(name);
    const monsters=(m&&m.monsters||[]).map(id=>{
      const row=(typeof DB!=='undefined' && DB.monsters) ? DB.monsters[String(id)] : null;
      return row && row.name;
    }).filter(Boolean);
    if(!monsters.length && typeof companionGatherSpot==='function' && companionGatherSpot(name)) return `몬스터 없음 · 채집 ${companionGatherInfo(name).names.join(', ')}`;
    if(!monsters.length) return m&&m.spawnVerified ? '출현군 확인 · 기록 없음' : '출현군 근거 보류';
    const gi=(typeof companionGatherInfo==='function') ? companionGatherInfo(name) : null; // [P3-11]
    return `${m&&m.spawnVerified?'출현군 확인':'출현 몬스터'} · ${monsters.join(', ')}${gi?` · 채집 ${gi.names.join(', ')}`:''}`;
  }

  function dungeonDetailList(name){
    if(!isDungeonMap(name)) return '';
    const maps=detailDungeonMaps(name);
    if(!maps.length) return '';
    const cards=maps.map(mapName=>{
      const m=mapData(mapName);
      return `<li><b>${esc(displayNameFor(mapName))}</b><span>${esc(monsterRoster(mapName))}</span></li>`;
    }).join('');
    return `<div class="wm-dungeon-list"><div class="wm-list-title">원작 실맵 · ${maps.length}곳</div><ul>${cards}</ul></div>`;
  }

  // ── 목적지로 빠른 이동 (볼트 설계_원작맵1대1_프론테라시범 §5-1) ─────────────────────────
  // 순간이동이 아니다: 방문한 맵만으로 이어진 최단 경로를 칸당 1초씩 tryMove로 실제로 걷는다.
  // 처음 가는 맵이 끼면 불가(탐험 보존) · 자동사냥·전투 중 불가 · 막히면 그 자리에서 멈춤.
  function visitedRoute(start, goal, isVisited){
    const s=canonicalMapName(start), g=canonicalMapName(goal);
    if(!mapData(s) || !mapData(g) || s===g) return null;
    const prev=new Map([[s,null]]), q=[s];
    while(q.length){
      const cur=q.shift();
      if(cur===g) break;
      mapConnections(cur).forEach(n=>{ if(!prev.has(n) && isVisited(n)){ prev.set(n,cur); q.push(n); } });
    }
    if(!prev.has(g)) return null;
    const path=[];
    for(let c=g; c!=null; c=prev.get(c)) path.unshift(c);
    return path;
  }
  function playerVisited(ref){
    const v=(typeof G!=='undefined' && G.player && G.player.visitedMaps) || {};
    return !!(v[ref] || v[canonicalMapName(ref)] || v[displayNameFor(ref)]);
  }
  function walkActionHtml(name){
    const cur=(typeof G!=='undefined' && G.currentMap) ? G.currentMap : '프론테라';
    const route=visitedRoute(cur, name, playerVisited);
    return route
      ? `<button class="wm-action primary" data-dest="${esc(canonicalMapName(name))}" onclick="worldMapWalkTo(this.dataset.dest)">🚶 여기로 걸어가기 (${route.length-1}칸)</button>`
      : '<button class="wm-action" disabled>처음 가는 길이 끼어 있어 한 칸씩 걸어가야 합니다</button>';
  }
  const WALK={timer:null};
  function stopWalk(msg){
    if(WALK.timer){ clearInterval(WALK.timer); WALK.timer=null; }
    if(typeof document!=='undefined'){ const b=document.getElementById('wm-walk-stop'); if(b) b.remove(); }
    if(msg && typeof log==='function') log(msg,'system');
  }
  window.worldMapVisitedRoute=visitedRoute;
  window.worldMapActionHtml=walkActionHtml;
  window.worldMapStopWalk=()=>stopWalk('🚶 걷기를 멈췄습니다.');
  window.worldMapWalkTo=function(dest){
    if(typeof G==='undefined' || !G.player) return;
    if(G.autoHunt){ if(typeof log==='function') log('⚠️ 자동사냥 중에는 걸어갈 수 없습니다. 자동사냥을 멈춘 뒤 다시 시도하세요.','warning'); return; }
    const route=visitedRoute(G.currentMap, dest, playerVisited);
    if(!route){ if(typeof log==='function') log('🚶 가 본 길로 이어져 있지 않습니다. 처음 가는 곳은 한 칸씩 걸어가야 합니다.','warning'); return; }
    stopWalk();
    if(typeof closeModal==='function') closeModal();
    if(typeof log==='function') log(`🚶 <b>${esc(displayNameFor(dest))}</b>까지 걸어갑니다 (${route.length-1}칸)`,'system');
    if(typeof document!=='undefined' && document.body){
      const b=document.createElement('button');
      b.id='wm-walk-stop'; b.textContent='🚶 걷기 멈추기';
      b.style.cssText='position:fixed;left:50%;bottom:86px;transform:translateX(-50%);z-index:900;padding:8px 14px;border-radius:16px;border:1px solid var(--border);background:var(--bg-dark);color:var(--text);box-shadow:0 2px 8px rgba(0,0,0,.2);cursor:pointer';
      b.onclick=()=>window.worldMapStopWalk();
      document.body.appendChild(b);
    }
    let i=1;
    WALK.timer=setInterval(()=>{
      if(G.autoHunt || (G.battles && G.battles.length)) return stopWalk('🚶 걷기를 멈췄습니다.');
      const before=canonicalMapName(G.currentMap);
      if(typeof tryMove==='function') tryMove(route[i]);
      if(canonicalMapName(G.currentMap)===before) return stopWalk(`🚶 ${esc(displayNameFor(route[i]))}(으)로 갈 수 없어 멈췄습니다.`);
      i++;
      if(i>=route.length) stopWalk(`🚶 <b>${esc(displayNameFor(dest))}</b>에 도착했습니다.`);
    },1000);
  };

  function actionHtml(name){
    const cur=(typeof G!=='undefined' && G.currentMap) ? G.currentMap : '프론테라';
    const adjacent=cur!==name && mapConnections(cur).includes(canonicalMapName(name));
    return cur===name ? '<button class="wm-action" disabled>현재 위치</button>'
      : adjacent ? `<button class="wm-action primary" onclick="worldMapMoveSelected()">이 지역으로 이동</button>`
      : walkActionHtml(name);
  }
  // 모바일: 상세 패널이 지도 아래로 밀려 이동 단추가 안 보인다 → 창 아래에 붙는 막대로 같은 단추를 띄운다.
  function quickHtml(name){
    if(!mapData(name)) return '';
    return `<div class="wm-quick-name">📍 <b>${esc(displayNameFor(name))}</b></div><div class="wm-quick-act">${actionHtml(name)}</div>`;
  }
  window.worldMapQuickHtml=quickHtml;

  function detailHtml(name){
    const m=mapData(name);
    if(!m) return '<div class="wm-empty">지역 정보를 찾을 수 없습니다.</div>';
    const cur=(typeof G!=='undefined' && G.currentMap) ? G.currentMap : '프론테라';
    const path=shortestPath(cur,name);
    const mvp=m.hasMvp ? '<span class="wm-badge danger">MVP</span>' : '';
    const safe=m.safe ? '<span class="wm-badge safe">안전</span>' : '';
    const gi=(typeof companionGatherInfo==='function') ? companionGatherInfo(name) : null; // [P3-11] 펫 채집
    const gather=gi ? `<span class="wm-badge" title="${esc(gi.names.join(', '))}">🌿 채집 ${esc(gi.level)}</span>` : '';
    const action=actionHtml(name);

    return `<div class="wm-detail-head"><div class="wm-detail-icon">${esc(m.emoji||'📍')}</div><div><b>${esc(displayNameFor(name))}</b><div class="wm-sub">${esc(m.type||'미상')} · 권장 Lv.${esc(m.level||'?')}</div></div></div>
      <div class="wm-badges">${safe}${mvp}${gather}</div>
      ${gi?`<div class="wm-sub">채집 · ${esc(gi.names.join(', '))}</div>`:''}
      <p class="wm-desc">${esc(m.desc||'')}</p>
      ${dungeonDetailList(name)}
      ${typeof airshipRouteInfoHtml==='function'?airshipRouteInfoHtml(name):''}
      ${cur===name && typeof airshipAvailableLines==='function' && airshipAvailableLines(name).length?'<button class="wm-action" onclick="showAirshipModal()">🛫 공항 안내</button>':''}
      <div class="wm-route-label">현재 위치에서 · 도보 경로</div>
      <div class="wm-route">${esc(routeText(path))}</div>
      ${action}`;
  }

  function renderSvg(){
    const layout=visibleLayout();
    const current=(typeof G!=='undefined' && G.currentMap) ? G.currentMap : '프론테라';
    const currentAnchor=layout[current] ? current : (Object.keys(layout).find(entry=>detailDungeonMaps(entry).includes(canonicalMapName(current)) && isDungeonMap(entry)) || nearestBase(current));
    const selected=WM_STATE.selected && mapData(WM_STATE.selected) ? WM_STATE.selected : current;
    // A compact geographic view still retains the current/selected entrance so
    // the player never loses the context of the map they are inspecting.
    const names=Object.keys(layout).filter(name=>
      WM_STATE.showDungeonEntrances || !!WM_LAYOUT[name] || name===currentAnchor || name===selected
    );
    const visible=new Set(names);
    const path=shortestPath(current,selected);
    const routeEdges=new Set();
    for(let i=0;i<path.length-1;i++) routeEdges.add(edgeKey(path[i],path[i+1]));

    const edges=[];
    const seen=new Set();
    names.forEach(a=>{
      const m=mapData(a);
      if(!m) return;
      mapConnections(a).forEach(b=>{
        if(!layout[b] || !visible.has(b)) return;
        const key=edgeKey(a,b);
        if(seen.has(key)) return;
        seen.add(key);
        const [x1,y1]=layout[a], [x2,y2]=layout[b];
        const route=routeEdges.has(key) ? ' route' : '';
        const oneWay=!mapConnections(b).includes(a);
        edges.push(`<line class="wm-edge${route}${oneWay?' one-way':''}" x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" />`);
      });
    });

    // Flight links are presentation only: never insert them in the walking graph.
    const flights=[];
    const routes=(typeof DB!=='undefined' && DB.airships && DB.airships.routes)||{};
    // 정박지는 옛 지명일 수 있다(라헬 필드 → 원작 공항 맵 ra_fild12) — 원작 맵 키로 맞춘다
    const portKey=s=>(typeof mapKey==='function' && mapKey(s)) || s;
    const at=s=>layout[s]||layout[portKey(s)];
    const selectedPort=portKey((mapData(selected)||{}).transport
      ? ((typeof G!=='undefined' && G.player && G.player.airshipTrip && G.player.airshipTrip.origin)||'유노')
      : selected);
    Object.entries(routes).forEach(([id,r])=>{
      if(!r.stops.some(s=>portKey(s)===selectedPort)) return;
      const seenFlights=new Set();
      r.stops.forEach((a,i)=>{
        const b=r.stops[(i+1)%r.stops.length],key=edgeKey(a,b);
        if(!at(a)||!at(b)||seenFlights.has(key)) return;
        seenFlights.add(key);
        const [x1,y1]=at(a),[x2,y2]=at(b);
        flights.push(`<line class="wm-flight ${id}" x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}"><title>${esc(r.name)} · ${esc(a)} — ${esc(b)}</title></line>`);
      });
    });
    const labels=WM_REGION_LABELS.map(r=>`<text class="wm-region-label" x="${r.x}" y="${r.y}">${esc(r.text)}</text>`).join('');
    const nodes=names.map(name=>{
      const m=mapData(name), [x,y]=layout[name];
      const cls=typeClass(m);
      const isCurrent=(name===currentAnchor);
      const isSelected=(name===selected);
      const compact=!WM_LAYOUT[name];
      const displayName=displayNameFor(name);
      const label=displayName.length>12 ? displayName.slice(0,11)+'…' : displayName;
      return `<g class="wm-node ${cls}${isCurrent?' current':''}${isSelected?' selected':''}${compact?' compact':''}" data-name="${esc(name)}" data-x="${x}" data-y="${y}" transform="translate(${x},${y})" onclick="worldMapSelect(this.getAttribute('data-name'))">
        <circle class="wm-ring" r="${compact?18:23}"></circle>
        <circle class="wm-core" r="${compact?14:18}"></circle>
        <text class="wm-emoji" text-anchor="middle" y="5">${esc(m.emoji||'📍')}</text>
        <text class="wm-label" text-anchor="middle" y="${compact?32:39}">${esc(label)}</text>
        ${m.hasMvp?`<text class="wm-mvp" x="${compact?10:14}" y="${compact?-10:-14}">◆</text>`:''}
      </g>`;
    }).join('');

    return `<svg class="wm-svg" viewBox="-160 -610 1760 1985" role="img" aria-label="룬 미드가츠 세계지도">
      ${labels}<g class="wm-edges">${edges.join('')}</g><g class="wm-flights">${flights.join('')}</g><g class="wm-nodes">${nodes}</g>
    </svg>`;
  }

  function mapHtml(){
    const current=(typeof G!=='undefined' && G.currentMap) ? G.currentMap : '프론테라';
    if(!WM_STATE.selected || !mapData(WM_STATE.selected)) WM_STATE.selected=current;
    const entranceCount=overviewDungeonEntries().length;
    const entranceLabel=WM_STATE.showDungeonEntrances
      ? `던전 입구 ${entranceCount}곳 숨기기`
      : `던전 입구 ${entranceCount}곳 표시`;
    return `<style>
      .wm-shell{display:grid;grid-template-columns:minmax(0,1fr) 260px;gap:12px;min-height:560px;color:var(--text)}
      .wm-toolbar{display:flex;flex-wrap:wrap;gap:6px;align-items:center;margin-bottom:8px;font-size:11px}
      .wm-legend{display:flex;gap:10px;flex-wrap:wrap;color:var(--text-dim)}
      .wm-view-controls{display:flex;gap:5px;margin-left:auto}.wm-control{padding:4px 7px;border:1px solid var(--border);border-radius:4px;background:var(--bg-panel);color:var(--text);font-size:11px;cursor:pointer}.wm-control.active{background:var(--blue-light);border-color:var(--blue-light);color:#fff}
      .wm-dot{display:inline-block;width:9px;height:9px;border-radius:50%;margin-right:3px;vertical-align:-1px}.wm-dot.town{background:#4f8c77}.wm-dot.field{background:#5d87a4}.wm-dot.dungeon{background:#9a6060}
      .wm-canvas{border:1px solid var(--border);background:linear-gradient(180deg,#f7fbfd,#eef5f8);border-radius:8px;overflow:auto;min-height:520px}
      html[data-theme="dark"] .wm-canvas{background:linear-gradient(180deg,#101923,#15212d)}
      .wm-svg{display:block;width:100%;min-width:1200px;height:auto;min-height:620px}
      .wm-region-label{font-size:22px;fill:var(--text-dim);opacity:.22;font-weight:700;letter-spacing:2px}
      .wm-edge{stroke:#9fb2bf;stroke-width:2;opacity:.55}.wm-edge.one-way{stroke-dasharray:5 4}.wm-edge.route{stroke:#d39a35;stroke-width:4;opacity:.95}
      .wm-flight{stroke:#368bc1;stroke-width:3;stroke-dasharray:12 7;opacity:.8;pointer-events:none}.wm-flight.international{stroke:#9564bd}
      .wm-node{cursor:pointer}.wm-node .wm-ring{fill:transparent;stroke:transparent;stroke-width:4}.wm-node .wm-core{stroke-width:2}.wm-node.town .wm-core{fill:#e9f4ef;stroke:#4f8c77}.wm-node.field .wm-core{fill:#eaf2f7;stroke:#5d87a4}.wm-node.dungeon .wm-core{fill:#f6eaea;stroke:#9a6060}
      html[data-theme="dark"] .wm-node.town .wm-core{fill:#183027} html[data-theme="dark"] .wm-node.field .wm-core{fill:#172c39} html[data-theme="dark"] .wm-node.dungeon .wm-core{fill:#352020}
      .wm-node.current .wm-ring{stroke:#d39a35}.wm-node.selected .wm-ring{stroke:#3979a8;stroke-dasharray:3 2}.wm-node.current.selected .wm-ring{stroke:#d39a35;stroke-dasharray:none}
      .wm-emoji{font-size:16px;pointer-events:none}.wm-label{font-size:11px;fill:var(--text);font-weight:600;pointer-events:none}.wm-node.compact .wm-label{font-size:11px;font-weight:500}.wm-mvp{font-size:11px;fill:#a34f4f;pointer-events:none}
      #wm-detail{position:sticky;top:8px}
      .wm-side{border:1px solid var(--border);border-radius:8px;background:var(--bg-dark);padding:12px;align-self:stretch}.wm-side h4{font-size:11px;color:var(--text-dim);margin:0 0 10px}.wm-detail-head{display:flex;align-items:center;gap:9px}.wm-detail-head b{font-size:14px}.wm-detail-icon{font-size:26px}.wm-sub{font-size:11px;color:var(--text-dim);margin-top:2px}.wm-badges{margin:9px 0 4px}.wm-badge{display:inline-block;font-size:11px;padding:2px 5px;border:1px solid var(--border);border-radius:10px;margin-right:4px}.wm-badge.safe{color:#3b745d}.wm-badge.danger{color:#9a4c4c}.wm-desc{font-size:11px;line-height:1.55;color:var(--text);min-height:34px}.wm-dungeon-list{margin:10px 0;padding:8px;background:var(--bg-panel);border-radius:5px}.wm-list-title{font-size:11px;font-weight:700;color:var(--text-dim);margin-bottom:5px}.wm-dungeon-list ul{margin:0;padding:0;list-style:none;max-height:190px;overflow:auto}.wm-dungeon-list li{padding:5px 0;border-top:1px solid var(--border);font-size:11px;line-height:1.4}.wm-dungeon-list li:first-child{border-top:0}.wm-dungeon-list li b{display:block;color:var(--text)}.wm-dungeon-list li span{display:block;color:var(--text-dim);font-size:11px}.wm-route-label{font-size:11px;color:var(--text-dim);margin-top:14px}.wm-route{font-size:11px;line-height:1.5;margin:4px 0 12px;padding:7px;background:var(--bg-panel);border-radius:5px;word-break:keep-all}.wm-action{width:100%;padding:7px;border-radius:5px;border:1px solid var(--border);background:var(--bg-panel);color:var(--text);font-size:11px}.wm-action.primary{background:var(--blue-light);border-color:var(--blue-light);color:#fff;cursor:pointer}.wm-action:disabled{opacity:.6}
      .wm-note{grid-column:1/-1;color:var(--text-dim);font-size:11px;margin-top:-5px}
      .wm-quick{display:none}
      @media(max-width:760px){.wm-quick{display:flex;position:sticky;bottom:0;z-index:5;gap:8px;align-items:center;margin-top:8px;padding:8px;border:1px solid var(--border);border-radius:8px;background:var(--bg-dark);box-shadow:0 -2px 8px rgba(0,0,0,.12)}.wm-quick-name{flex:0 1 40%;font-size:12px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.wm-quick-act{flex:1}.wm-quick-act .wm-action{padding:9px;font-size:12px}.wm-toolbar{align-items:flex-start}.wm-view-controls{margin-left:0;width:100%}.wm-control{flex:1}.wm-shell{grid-template-columns:1fr;min-height:0}.wm-side{min-height:180px}.wm-canvas{min-height:430px}.wm-svg{min-width:1200px;min-height:680px}.wm-note{grid-column:1}}
    </style>
    <div class="wm-toolbar">
      <div class="wm-legend"><span><i class="wm-dot town"></i>마을</span><span><i class="wm-dot field"></i>필드</span><span><i class="wm-dot dungeon"></i>던전</span><span>◎ 현재 위치</span><span>━ 도보 선택 경로</span><span>┄ 단방향 연결</span><span>🛫 공항 선택 시 점선: 국내선(파랑) · 국제선(보라)</span></div>
      <div class="wm-view-controls"><button class="wm-control ${WM_STATE.showDungeonEntrances?'active':''}" onclick="worldMapToggleEntrances()">${entranceLabel}</button><button class="wm-control" onclick="worldMapFocus('current')">현재 위치 보기</button><button class="wm-control" onclick="worldMapFocus('selected')">선택 위치 보기</button></div>
    </div>
    <div class="wm-shell"><div class="wm-canvas">${renderSvg()}</div><aside class="wm-side"><h4>선택 지역</h4><div id="wm-detail">${detailHtml(WM_STATE.selected)}</div></aside><div class="wm-note">던전 입구 ${entranceCount}곳은 실제 입구 노드입니다. 지형 우선 보기는 노드만 잠시 접고, 선택한 던전의 원작 층별 실맵·출현군·이동 경로는 그대로 유지합니다. 이전 압축 그룹명은 지도에 표시하지 않습니다.</div></div>
    <div class="wm-quick" id="wm-quick">${quickHtml(WM_STATE.selected)}</div>`;
  }

  function renderMapModal(){
    const body=typeof document!=='undefined' ? document.getElementById('modal-body') : null;
    if(body) body.innerHTML=mapHtml();
  }

  function focusMap(target){
    const current=(typeof G!=='undefined' && G.currentMap) ? G.currentMap : '프론테라';
    const name=target==='current' ? current : WM_STATE.selected;
    if(!name || typeof document==='undefined' || typeof document.querySelector!=='function') return;
    const node=document.querySelector(`.wm-node[data-name="${String(name).replace(/"/g,'\\"')}"]`)
      || document.querySelector(target==='current' ? '.wm-node.current' : '.wm-node.selected'); // 던전 안쪽 층은 지도에 없으므로 표시된 입구로
    const canvas=document.querySelector('.wm-canvas');
    if(!node || !canvas) return;
    const x=Number(node.getAttribute('data-x'));
    const y=Number(node.getAttribute('data-y'));
    if(!Number.isFinite(x) || !Number.isFinite(y)) return;
    // ViewBox is 1760×1985 from x=-160/y=-610 (svg viewBox above). Convert that stable map coordinate
    // to the scrollable SVG width so the same focus works on desktop and mobile.
    canvas.scrollLeft=Math.max(0,((x+160)/1760)*canvas.scrollWidth-canvas.clientWidth/2);
    canvas.scrollTop=Math.max(0,((y+610)/1985)*canvas.scrollHeight-canvas.clientHeight/2);
    // 지도 칸은 세로로 다 펼쳐져 있고 실제로 세로로 움직이는 것은 바깥 창이다. 그 창도 현재 위치까지 내린다.
    const body=typeof canvas.closest==='function' ? canvas.closest('.modal-body') : null;
    if(!body || typeof node.getBoundingClientRect!=='function') return;
    const n=node.getBoundingClientRect(), b=body.getBoundingClientRect();
    body.scrollTop=Math.max(0,body.scrollTop+(n.top+n.height/2)-(b.top+b.height/2));
  }

  window.worldMapSelect=function(name){
    if(!mapData(name)) return;
    WM_STATE.selected=name;
    document.querySelectorAll('.wm-node.selected').forEach(el=>el.classList.remove('selected'));
    document.querySelectorAll('.wm-node').forEach(el=>{ if(el.getAttribute('data-name')===name) el.classList.add('selected'); });
    const d=document.getElementById('wm-detail'); if(d) d.innerHTML=detailHtml(name);
    const q=document.getElementById('wm-quick'); if(q) q.innerHTML=quickHtml(name);
  };

  window.worldMapEntranceAudit=function(){ visibleLayout(); return entranceLog.map(e=>Object.assign({},e)); };
  window.worldMapToggleEntrances=function(){
    WM_STATE.showDungeonEntrances=!WM_STATE.showDungeonEntrances;
    renderMapModal();
    setTimeout(()=>focusMap('selected'),0);
  };

  window.worldMapFocus=function(target){ focusMap(target); };

  window.worldMapMoveSelected=function(){
    const dest=WM_STATE.selected;
    if(!dest || typeof tryMove!=='function') return;
    tryMove(dest);
  };

  // Overrides the legacy hard-coded ASCII world map after the main bundle loads.
  // dest(선택): 퀘스트 안내가 넘긴 목적지. 주면 그 지역을 선택해 현재 위치에서의 경로를 강조한다.
  window.showWorldMapModal=function(dest){
    if(typeof DB==='undefined' || !DB.maps){
      if(typeof openModal==='function') openModal('🗺 세계지도','지도 데이터를 불러오지 못했습니다.',[{label:'닫기',action:()=>{}}]);
      return;
    }
    const hasDest=!!(dest && mapData(dest));
    if(hasDest) WM_STATE.selected=dest;
    if(!WM_STATE.selected || !mapData(WM_STATE.selected)) WM_STATE.selected=(typeof G!=='undefined'&&G.currentMap)||'프론테라';
    openModal('🗺 세계지도', mapHtml(), [{label:'닫기',action:()=>{}}]);
    setTimeout(()=>focusMap(hasDest?'selected':'current'),0);
  };
})();
