// TextRAG dynamic world map v2 — 세계(권역 16개) → 권역(맵 타일·던전 목록) 두 층 (2027-01-01)
// Source of truth: DB.maps.connected. This file only owns presentation/layout.
(function(){
  'use strict';

  // 원작 상대 위치(한 칸 = 가로 95·세로 90, 북쪽이 위). 권역 화면이 자기 권역만 떼어 격자로 쓴다.
  // tools/world_grid_from_warps.py가 새 칸을 찾는 범위: WM_LAYOUT_BOUNDS = [-160, -610, 1760, 1985]  (x, y, 너비, 높이)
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

  // 권역 표. at = 세계 화면의 칸 [열, 행](대략적인 실제 방위), groups = 맵의 groupLabel(없으면 맵 이름).
  // 새 맵의 묶음이 여기에 없으면 화면은 가장 가까운 권역에 임시로 넣고, worldMapRegionAudit와 시험이 알린다.
  const WM_REGIONS = [
    {id:'lighthalzen', name:'리히타르젠', emoji:'🧪', at:[0,0], groups:['리히타르젠','리히타르젠 필드','생체연구소']},
    {id:'einbroch', name:'아인브로크', emoji:'🏭', at:[1,0], groups:['아인브로크','아인브로크 필드','아인베흐 광산']},
    {id:'juno', name:'유노', emoji:'☁️', at:[2,0], groups:['유노','발할라','유노 필드','마그마 던전','유페로스','기계인형 던전(킬 하이르)','슈발츠발드 길드 던전']},
    {id:'hugel', name:'휘겔', emoji:'🛖', at:[3,0], groups:['휘겔','휘겔 필드','어비스 호수','오딘 신전','타나토스 타워']},
    {id:'rachel', name:'라헬', emoji:'⛪', at:[0,1], groups:['라헬','라헬 필드','얼음 동굴','아루나펠츠 신전 성역']},
    {id:'aldebaran', name:'알데바란·루티에', emoji:'🕰️', at:[2,1], groups:['알데바란','루티에','루티에 필드','알데바란 시계탑','루티에 장난감 공장']},
    {id:'veins', name:'베인스', emoji:'🌋', at:[0,2], groups:['베인스','베인스 필드','토르 화산','이름없는 섬','아루나펠츠 길드 던전']},
    {id:'mjolnir', name:'묘르닐 산맥', emoji:'⛰️', at:[2,2], groups:['묘르닐 산맥 필드','폐광 던전']},
    {id:'geffen', name:'게펜', emoji:'🔮', at:[1,3], groups:['게펜','게펜 필드','게펜 지하 던전','게페니아','글래스트 헤임','오크 던전']},
    {id:'prontera', name:'프론테라', emoji:'🏰', at:[2,3], groups:['프론테라','프론테라 왕궁','프론테라 성당','이즈루드','프론테라 필드','프론테라 지하수로','미궁 숲','바이란 섬 해저동굴']},
    {id:'umbala', name:'움발라·니플헤임', emoji:'🗿', at:[0,4], groups:['움발라','니플헤임','움발라 필드','움발라 던전','이그드라실 줄기','니플헤임 필드']},
    {id:'comodo', name:'코모도', emoji:'🌙', at:[1,4], groups:['코모도','코모도 필드','코모도 동굴','개미 지옥']},
    {id:'morocc', name:'소그라트 사막', emoji:'🏜️', at:[2,4], groups:['모로크','소그라트 사막 필드','모로크 피라미드','모로크 스핑크스']},
    {id:'payon', name:'페이욘·알베르타', emoji:'🏹', at:[3,4], groups:['페이욘','알베르타','페이욘 필드','페이욘 동굴','침몰선','거북섬','끝없는 탑']},
    {id:'other', name:'이세계', emoji:'🌌', at:[2,5], groups:['이세계 캠프(아쉬바쿰)','차원 균열','스플렌디드 필드','니드호그의 둥지','마누크 필드','엘 디카스테스','말랑도 심해']},
    {id:'sea', name:'바다 건너', emoji:'🚢', at:[3,5], groups:['로컬라이징 투어','포트말라야','아마쯔 필드','아마쯔 던전','쿤룬 필드','쿤룬 던전','용지성 필드','용지성 던전','모스코비아 필드','모스코비아 던전','아유타야 필드','아유타야 던전']}
  ];
  const WM_TRANSPORT_REGION = 'juno';  // 비공정 기내·환승구역은 타일이 아니다. 거기 있으면 유노 권역을 연다.
  // 타일 칸은 WM_LAYOUT(가로 95·세로 90)에서 계산한다. 아래 세 권역만 서로 떨어진 묶음이라 칸을 직접 적는다 [열, 행, 높이(생략하면 1)].
  const WM_REGION_CELLS = {
    umbala: {'움발라':[1,0], 'um_fild04':[1,1], 'um_fild01':[0,2], 'um_fild02':[1,2], 'um_fild03':[2,2],
      'nif_fild01':[0,3.4], 'nif_fild02':[1,3.4], '니플헤임':[2,3.4]},
    sea: {'lou_fild01':[0,0], 'mosk_fild02':[2,0], 'ama_fild01':[0,1], '로컬라이징 투어':[1,1], 'gon_fild01':[2,1],
      'ayo_fild02':[0,2], 'ayo_fild01':[1,2]},
    other: {'spl_fild01':[2,0], '이세계 캠프(아쉬바쿰)':[1,1,2], 'spl_fild02':[2,1], 'spl_fild03':[2,2],
      'man_fild03':[0,3], 'man_fild01':[1,3], 'man_fild02':[2,3]}
  };
  // 옛 필드 여러 장을 합친 넓은 사막: 모로크 동쪽 두 칸(y=655·745)을 차지한다.
  const WM_TALL = {'moc_fild20':{y:655, h:2}};

  // 던전 묶음 그림. 맵 데이터의 던전 이모지는 거의 모두 🕳라 입구 표시와 목록에서 구별되지 않는다. 없으면 맵의 이모지를 쓴다.
  const WM_DUNGEON_ICONS = {
    '프론테라 지하수로':'🐀', '미궁 숲':'🌲', '바이란 섬 해저동굴':'🌊', '게펜 지하 던전':'🕸️', '게페니아':'😈', '글래스트 헤임':'👻', '오크 던전':'🪓',
    '폐광 던전':'⛏️', '알데바란 시계탑':'⏰', '루티에 장난감 공장':'🎁', '모로크 피라미드':'🔺', '모로크 스핑크스':'🦁', '페이욘 동굴':'⚰️', '침몰선':'⚓',
    '거북섬':'🐢', '끝없는 탑':'🗼', '코모도 동굴':'🐚', '개미 지옥':'🐜', '움발라 던전':'🍄', '마그마 던전':'🔥', '유페로스':'🏛️', '기계인형 던전(킬 하이르)':'🤖',
    '어비스 호수':'🐉', '오딘 신전':'⚔️', '타나토스 타워':'🗡️', '아인베흐 광산':'⛏️', '생체연구소':'🧬', '얼음 동굴':'🧊', '아루나펠츠 신전 성역':'🕯️',
    '토르 화산':'🔥', '이름없는 섬':'🏝️', '차원 균열':'🌀', '아마쯔 던전':'🌸', '쿤룬 던전':'🏯', '용지성 던전':'🏮', '모스코비아 던전':'🪆', '아유타야 던전':'🐘',
    '슈발츠발드 길드 던전':'🏰', '아루나펠츠 길드 던전':'🛡️', '니드호그의 둥지':'🐲'
  };

  // region: 열린 권역 id, null이면 세계 화면. dungeon: 펼친 던전 묶음.
  const WM_STATE = {selected:null, region:null, dungeon:null};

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
  function currentMap(){
    return canonicalMapName((typeof G!=='undefined' && G.currentMap) ? G.currentMap : '프론테라');
  }

  // ── 권역 모델: 한 번 그릴 때마다 DB.maps에서 새로 만든다 ───────────────────────────
  const groupOf=(name,m)=>m.groupLabel || name;
  const iconOf=(name,m)=>WM_DUNGEON_ICONS[groupOf(name,m)] || m.emoji || '📍';
  function worldModel(){
    const names=Array.from(new Set(allNames().map(canonicalMapName)));
    const out=new Map(names.map(n=>[n,Array.from(new Set(mapConnections(n)))]));
    const inn=new Map(names.map(n=>[n,[]]));
    out.forEach((list,from)=>list.forEach(to=>{ if(inn.has(to)) inn.get(to).push(from); }));
    const byGroup=new Map();
    WM_REGIONS.forEach(r=>r.groups.forEach(g=>byGroup.set(g,r.id)));
    const region=new Map(), unassigned=[];
    names.forEach(n=>{
      const m=mapData(n), id=m.transport ? WM_TRANSPORT_REGION : byGroup.get(groupOf(n,m));
      if(id) region.set(n,id); else unassigned.push(n);
    });
    // 표에 없는 맵도 화면에서 사라지지 않게 연결을 따라 가장 가까운 권역에 넣는다.
    const guessed=new Map();
    unassigned.forEach(start=>{
      const q=[start], seen=new Set(q);
      let found='prontera';
      while(q.length){
        const cur=q.shift();
        if(region.has(cur)){ found=region.get(cur); break; }
        out.get(cur).concat(inn.get(cur)).forEach(n=>{ if(out.has(n) && !seen.has(n)){ seen.add(n); q.push(n); } });
      }
      guessed.set(start,found);
    });
    guessed.forEach((id,n)=>region.set(n,id));
    return {names,out,inn,region,unassigned};
  }
  const regionById=id=>WM_REGIONS.find(r=>r.id===id);

  function levelRange(m){
    const nums=(String(m && m.level!=null ? m.level : '').match(/\d+/g)||[]).map(Number);
    const lo=Math.min(...nums), hi=Math.max(...nums);
    return nums.length && hi>0 ? [lo,hi] : null;
  }
  const rangeText=r=>!r ? '' : r[0]===r[1] ? String(r[0]) : `${r[0]}~${r[1]}`;
  function spanOf(names){
    const ranges=names.map(n=>levelRange(mapData(n))).filter(Boolean);
    return ranges.length ? [Math.min(...ranges.map(r=>r[0])),Math.max(...ranges.map(r=>r[1]))] : null;
  }
  // 세계 화면의 레벨: 필드 하한·상한의 가운데 값. 전체 최소~최대는 대부분 「1~70」이 되어 권역을 고르는 데 도움이 안 된다.
  function typicalRange(names){
    const ranges=names.map(n=>levelRange(mapData(n))).filter(Boolean);
    if(!ranges.length) return null;
    const mid=i=>{ const a=ranges.map(r=>r[i]).sort((x,y)=>x-y), h=a.length>>1; return Math.round(a.length%2 ? a[h] : (a[h-1]+a[h])/2); };
    return [mid(0),mid(1)];
  }
  function levelStep(r){
    if(!r) return 0;
    const mid=(r[0]+r[1])/2;
    return mid<=15 ? 1 : mid<=30 ? 2 : mid<=50 ? 3 : mid<=70 ? 4 : 5;
  }

  // 권역 하나의 내용: 타일(칸 있는 마을·필드) · 칸이 없는 마을(왕궁 등) · 던전 묶음 · 다른 권역 출구
  function regionView(model,id){
    const mine=model.names.filter(n=>model.region.get(n)===id && !mapData(n).transport);
    const open=mine.filter(n=>!isDungeonMap(n));
    const cells=WM_REGION_CELLS[id];
    const placed=open.filter(n=>cells ? cells[n] : WM_LAYOUT[n]);
    const raw=placed.map(n=>{
      if(cells) return {name:n, x:cells[n][0], y:cells[n][1], w:1, h:cells[n][2]||1};
      const tall=WM_TALL[n], [x,y]=WM_LAYOUT[n];
      return {name:n, x:x/95, y:(tall?tall.y:y)/90, w:1, h:tall?tall.h:1};
    });
    const minX=Math.min(...raw.map(t=>t.x)), minY=Math.min(...raw.map(t=>t.y));
    const tiles=raw.map(t=>cells ? t : Object.assign(t,{x:Math.round(t.x-minX), y:Math.round(t.y-minY)}));
    const groups=new Map();
    mine.filter(isDungeonMap).forEach(n=>{
      const g=groupOf(n,mapData(n));
      if(!groups.has(g)) groups.set(g,[]);
      groups.get(g).push(n);
    });
    const dungeons=Array.from(groups,([name,maps])=>{
      const from=n=>model.inn.get(n).filter(x=>!maps.includes(x));
      const entry=n=>from(n).some(x=>!isDungeonMap(x)) ? 0 : from(n).length ? 1 : 2;
      maps.sort((a,b)=>entry(a)-entry(b) || displayNameFor(a).localeCompare(displayNameFor(b),'ko',{numeric:true}));
      return {name, maps, icon:iconOf(maps[0],mapData(maps[0])), range:spanOf(maps), entrances:Array.from(new Set(maps.flatMap(from)))};
    }).sort((a,b)=>(a.range?a.range[0]:0)-(b.range?b.range[0]:0) || a.name.localeCompare(b.name,'ko'));
    const exits=new Map();
    mine.forEach(from=>model.out.get(from).forEach(to=>{
      const target=model.region.get(to);
      if(!target || target===id || mapData(to).transport) return;
      if(!exits.has(target)) exits.set(target,[]);
      exits.get(target).push({from,to});
    }));
    return {id, mine, tiles, places:open.filter(n=>!placed.includes(n)), dungeons, exits,
      fields:open.filter(n=>!mapData(n).safe),
      cols:Math.max(1,...tiles.map(t=>t.x+t.w)), rows:Math.max(1,...tiles.map(t=>t.y+t.h))};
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
    const cur=currentMap(); name=canonicalMapName(name);
    const adjacent=cur!==name && mapConnections(cur).includes(name);
    return cur===name ? '<button class="wm-action" disabled>현재 위치</button>'
      : adjacent ? `<button class="wm-action primary" onclick="worldMapMoveSelected()">이 지역으로 이동</button>`
      : walkActionHtml(name);
  }
  // 모바일: 상세 패널이 지도 아래로 밀려 이동 단추가 안 보인다 → 창 아래에 붙는 막대로 같은 단추를 띄운다.
  function quickHtml(name){
    if(!mapData(name)) return '';
    const lv=rangeText(levelRange(mapData(name)));
    return `<div class="wm-quick-name"><b>${esc(displayNameFor(name))}</b>${lv?`<span>Lv.${esc(lv)}</span>`:''}</div><div class="wm-quick-act">${actionHtml(name)}</div>`;
  }
  window.worldMapQuickHtml=quickHtml;

  function detailHtml(name){
    const m=mapData(name);
    if(!m) return '<div class="wm-sub">맵을 누르면 몬스터와 가는 길이 보입니다.</div>';
    const cur=currentMap(); name=canonicalMapName(name);
    const path=shortestPath(cur,name);
    const mvp=m.hasMvp ? '<span class="wm-badge danger">MVP</span>' : '';
    const safe=m.safe ? '<span class="wm-badge safe">안전</span>' : '';
    const gi=(typeof companionGatherInfo==='function') ? companionGatherInfo(name) : null; // [P3-11] 펫 채집
    const gather=gi ? `<span class="wm-badge">🌿 채집 ${esc(gi.level)}</span>` : '';
    const lv=rangeText(levelRange(m));
    return `<div class="wm-detail-head"><div class="wm-detail-icon">${esc(iconOf(name,m))}</div><div><b>${esc(displayNameFor(name))}</b><div class="wm-sub">${esc(m.type||'미상')}${lv?` · 권장 Lv.${esc(lv)}`:''}</div></div></div>
      ${safe||mvp||gather?`<div class="wm-badges">${safe}${mvp}${gather}</div>`:''}
      ${m.desc?`<p class="wm-desc">${esc(m.desc)}</p>`:''}
      ${m.safe && !gi?'':`<div class="wm-roster">${esc(monsterRoster(name))}</div>`}
      ${typeof airshipRouteInfoHtml==='function'?airshipRouteInfoHtml(name):''}
      ${cur===name && typeof airshipAvailableLines==='function' && airshipAvailableLines(name).length?'<button class="wm-action" onclick="showAirshipModal()">🛫 공항 안내</button>':''}
      <div class="wm-route-label">가는 길</div>
      <div class="wm-route">${esc(routeText(path))}</div>
      <div class="wm-detail-act">${actionHtml(name)}</div>`;
  }

  // 선은 칸 단위 좌표(viewBox = 열×행)로 그리고 굵기만 화면 px로 고정한다.
  const svgLine=(cls,x1,y1,x2,y2)=>`<line class="${cls}" x1="${x1.toFixed(3)}" y1="${y1.toFixed(3)}" x2="${x2.toFixed(3)}" y2="${y2.toFixed(3)}"/>`;
  function svgArrow(cls,x1,y1,x2,y2){
    const d=Math.hypot(x2-x1,y2-y1)||1, ux=(x2-x1)/d, uy=(y2-y1)/d, cx=(x1+x2)/2, cy=(y1+y2)/2, s=.1;
    const p=(a,b)=>`${(cx+ux*a-uy*b).toFixed(3)},${(cy+uy*a+ux*b).toFixed(3)}`;
    return `<polygon class="${cls}" points="${p(s,0)} ${p(-s,s)} ${p(-s,-s)}"/>`;
  }
  const svgLayer=(cols,rows,body,top)=>`<svg class="wm-lines${top?' top':''}" viewBox="0 0 ${cols} ${rows}" preserveAspectRatio="none" aria-hidden="true">${body}</svg>`;

  function selectedPath(){
    return WM_STATE.selected ? shortestPath(currentMap(),WM_STATE.selected) : [];
  }

  // ── 세계 화면 ────────────────────────────────────────────────────────────────
  function worldHtml(model){
    const cols=4, rows=6, here=model.region.get(currentMap());
    const pairs=new Set(), route=new Set();
    model.out.forEach((list,a)=>list.forEach(b=>{
      const ra=model.region.get(a), rb=model.region.get(b);
      if(ra && rb && ra!==rb) pairs.add(edgeKey(ra,rb));
    }));
    const path=selectedPath().map(n=>model.region.get(n));
    for(let i=1;i<path.length;i++) if(path[i]!==path[i-1]) route.add(edgeKey(path[i-1],path[i]));
    const lines=Array.from(pairs).map(key=>{
      const [a,b]=key.split('||').map(id=>regionById(id).at);
      // 이웃 칸이 아닌 먼 연결은 긋지 않는다(권역 화면의 출구가 맡는다)
      if(Math.max(Math.abs(a[0]-b[0]),Math.abs(a[1]-b[1]))>1) return '';
      return svgLine('wm-link'+(route.has(key)?' route':''),a[0]+.5,a[1]+.5,b[0]+.5,b[1]+.5);
    }).join('');
    const cards=WM_REGIONS.map(r=>{
      const fields=model.names.filter(n=>model.region.get(n)===r.id && mapData(n).type==='필드');
      const range=typicalRange(fields), cur=r.id===here;
      return `<button type="button" class="wm-region lv${levelStep(range)}${cur?' current':''}" data-region="${r.id}" style="left:${r.at[0]/cols*100}%;top:${r.at[1]/rows*100}%"
        aria-label="${esc(r.name)}${range?`, 필드 보통 레벨 ${rangeText(range)}`:''}${cur?', 현재 위치':''}" onclick="worldMapOpenRegion(this.dataset.region)">
        <span class="wm-region-emoji">${r.emoji}</span><b>${esc(r.name).replace('·','·<wbr>')}</b>${range?`<span class="wm-lv">Lv.${rangeText(range)}</span>`:''}${cur?'<i class="wm-pin">📍</i>':''}</button>`;
    }).join('');
    return `<div class="wm-world">${svgLayer(cols,rows,lines)}${cards}</div>
      <div class="wm-note">Lv.는 그 지역 필드의 보통 레벨 · 📍 현재 위치</div>`;
  }

  // ── 권역 화면 ────────────────────────────────────────────────────────────────
  const ARROWS=['→','↘','↓','↙','←','↖','↑','↗'];
  function regionArrow(from,to){
    const a=regionById(from).at, b=regionById(to).at;
    return ARROWS[(Math.round(Math.atan2(b[1]-a[1],b[0]-a[0])/(Math.PI/4))+8)%8];
  }
  function gridLines(model,view,route){
    const at=new Map(view.tiles.map(t=>[t.name,t])), seen=new Set();
    let under='', over='';
    view.tiles.forEach(a=>model.out.get(a.name).forEach(n=>{
      const b=at.get(n), key=edgeKey(a.name,n);
      if(!b || seen.has(key)) return;
      seen.add(key);
      const on=route.has(key)?' route':'', oneWay=!model.out.get(n).includes(a.name);
      const ox=[Math.max(a.x,b.x),Math.min(a.x+a.w,b.x+b.w)], oy=[Math.max(a.y,b.y),Math.min(a.y+a.h,b.y+b.h)];
      const sideX=ox[0]===ox[1] && oy[1]-oy[0]>=.5, sideY=oy[0]===oy[1] && ox[1]-ox[0]>=.5;
      let p, bend=null;
      if(sideX){ const y=(oy[0]+oy[1])/2; p=a.x<b.x ? [ox[0]-.3,y,ox[0]+.3,y] : [ox[0]+.3,y,ox[0]-.3,y]; }
      else if(sideY){ const x=(ox[0]+ox[1])/2; p=a.y<b.y ? [x,oy[0]-.3,x,oy[0]+.3] : [x,oy[0]+.3,x,oy[0]-.3]; }
      else {
        // 떨어진 칸: 가장 가까운 모서리에서 나와 칸 사이 틈을 따라간다. 사이에 낀 타일 밑을 지나면 그 타일과 이어진 것처럼 읽힌다.
        const near=(s,sl,t,tl)=>s+sl<=t ? [s+sl,t,1] : t+tl<=s ? [s,t+tl,-1] : [(Math.max(s,t)+Math.min(s+sl,t+tl))/2,(Math.max(s,t)+Math.min(s+sl,t+tl))/2,0];
        const [x1,x2,dx]=near(a.x,a.w,b.x,b.w), [y1,y2,dy]=near(a.y,a.h,b.y,b.h), e=.16;
        p=[x1-dx*e,y1-dy*e,x2+dx*e,y2+dy*e];
        bend=[[p[0],p[1]],[x1,y1],[x2,y2],[p[2],p[3]]];
      }
      under+=bend ? `<polyline class="wm-link${on}" points="${bend.map(q=>q.map(v=>v.toFixed(3)).join(',')).join(' ')}"/>` : svgLine('wm-bridge'+on,...p);
      if(oneWay) over+=svgArrow('wm-oneway'+on,...p);
    }));
    // 다른 권역으로 나가는 쪽에 짧은 꼬리
    const taken=(x,y)=>view.tiles.some(t=>x>t.x && x<t.x+t.w && y>t.y && y<t.y+t.h);
    view.exits.forEach((list,target)=>list.filter(e=>{
      const same=list.filter(x=>x.from===e.from);  // 한 타일에서 같은 권역으로 나가는 꼬리는 하나(가는 길이 있으면 그쪽)
      return e===(same.find(x=>route.has(edgeKey(x.from,x.to)))||same[0]);
    }).forEach(({from,to})=>{
      const t=at.get(from); if(!t) return;
      const mid=[t.x+t.w/2,t.y+t.h/2], A=WM_LAYOUT[from], B=WM_LAYOUT[to];
      const sides=[[1,0],[0,1],[-1,0],[0,-1]];
      const ra=regionById(view.id).at, rb=regionById(target).at;
      // 원작 칸이 맞닿아 있으면 그 쪽, 아니면 세계 화면에서 그 권역이 있는 쪽
      const near=A && B && Math.abs(A[0]-B[0])/95+Math.abs(A[1]-B[1])/90<=1.6;
      const v=near ? [(B[0]-A[0])/95,(B[1]-A[1])/90] : [rb[0]-ra[0],rb[1]-ra[1]];
      const side=sides.map(s=>({s,dot:s[0]*v[0]+s[1]*v[1]})).sort((a,b)=>b.dot-a.dot)
        .find(({s,dot})=>dot>0 && !taken(mid[0]+s[0]*(t.w/2+.5),mid[1]+s[1]*(t.h/2+.5)));
      if(!side) return;
      const [sx,sy]=side.s, x=mid[0]+sx*t.w/2, y=mid[1]+sy*t.h/2;
      under+=svgLine('wm-stub'+(route.has(edgeKey(from,to))?' route':''),x-sx*.3,y-sy*.3,x+sx*.08,y+sy*.08);
    }));
    return svgLayer(view.cols,view.rows,under)+(over?svgLayer(view.cols,view.rows,over,true):'');
  }

  function shortName(name,multi){
    const m=mapData(name), full=displayNameFor(name);
    if(m.safe || m.type==='마을') return full.replace(/\(.*\)$/,'');
    const num=/\s(\d+)$/.exec(full), base=String(m.groupLabel||full).replace(/ 필드$/,'');
    return num ? (multi ? `${base} ${num[1]}` : num[1]) : base;
  }
  function floorName(name,group){
    const full=displayNameFor(name);
    return full.startsWith(group+' ') ? full.slice(group.length+1) : full;
  }
  function floorCount(d){
    return d.maps.length<2 ? '' : d.maps.every(n=>/\s\d+층$/.test(displayNameFor(n))) ? `${d.maps.length}층` : `${d.maps.length}곳`;
  }

  function regionHtml(model,id){
    const view=regionView(model,id), cur=currentMap(), sel=WM_STATE.selected;
    const path=selectedPath(), route=new Set(), onPath=new Set(path.length>1?path:[]);
    for(let i=0;i<path.length-1;i++) route.add(edgeKey(path[i],path[i+1]));
    const multi=new Set(view.fields.map(n=>mapData(n).groupLabel)).size>1;
    const state=n=>`${n===cur?' current':''}${n===sel?' selected':''}${onPath.has(n)?' route':''}`;
    const pin=n=>n===cur?'<i class="wm-pin">📍</i>':'';
    const said=n=>`${n===cur?', 현재 위치':''}`;
    const doorsAt=n=>view.dungeons.filter(d=>d.entrances.includes(n));

    const tiles=view.tiles.slice().sort((a,b)=>a.y-b.y||a.x-b.x).map(t=>{
      const m=mapData(t.name), range=levelRange(m), doors=doorsAt(t.name), town=m.type==='마을';
      const label=shortName(t.name,multi);
      return `<button type="button" class="wm-tile ${town?'town':'lv'+levelStep(range)}${/^\d+$/.test(label)?' num':''}${state(t.name)}" data-name="${esc(t.name)}"
        style="left:calc(${t.x/view.cols*100}% + 3px);top:calc(${t.y/view.rows*100}% + 3px);width:calc(${t.w/view.cols*100}% - 6px);height:calc(${t.h/view.rows*100}% - 6px)"
        aria-pressed="${t.name===sel}" aria-label="${esc(displayNameFor(t.name))}${range?`, 레벨 ${rangeText(range)}`:''}${m.hasMvp?', MVP':''}${doors.length?`, 던전 입구 ${esc(doors.map(d=>d.name).join(', '))}`:''}${said(t.name)}" onclick="worldMapSelect(this.dataset.name)">
        <b>${esc(label)}${m.hasMvp?'<i class="wm-mvp">◆</i>':''}</b>${range?`<span class="wm-lv">${rangeText(range)}</span>`:''}
        ${doors.length?`<i class="wm-door">${esc(doors.slice(0,4).map(d=>d.icon).join(''))}</i>`:''}${pin(t.name)}</button>`;
    }).join('');

    const places=view.places.map(n=>`<button type="button" class="wm-chip wm-place${state(n)}" data-name="${esc(n)}" aria-pressed="${n===sel}" onclick="worldMapSelect(this.dataset.name)">${esc(mapData(n).emoji||'📍')} ${esc(displayNameFor(n))}${n===cur?' 📍':''}</button>`).join('');
    const exits=Array.from(view.exits,([target,list])=>{
      const on=list.some(e=>route.has(edgeKey(e.from,e.to)));
      const first=list.find(e=>e.from===sel)||list[0];
      return `<button type="button" class="wm-chip wm-exit${on?' route':''}" data-region="${target}" data-to="${esc(first.to)}" aria-label="${esc(regionById(target).name)} 지역으로 넘기기${on?', 가는 길':''}" onclick="worldMapOpenRegion(this.dataset.region,this.dataset.to)">${on?'<small>가는 길</small> ':''}${regionArrow(id,target)} ${esc(regionById(target).name)}</button>`;
    }).join('');

    const dungeons=view.dungeons.map(d=>{
      const has=d.maps.includes(sel), open=d.maps.length>1 && WM_STATE.dungeon===d.name, mvp=d.maps.some(n=>mapData(n).hasMvp);
      const where=d.entrances.slice().sort((a,b)=>(model.region.get(b)===id)-(model.region.get(a)===id)).map(n=>isDungeonMap(n) ? groupOf(n,mapData(n)) : model.region.get(n)===id ? shortName(n,multi) : displayNameFor(n));
      const sub=[floorCount(d),d.range?`Lv.${rangeText(d.range)}`:'',where.length?`입구 ${Array.from(new Set(where)).join('·')}`:''].filter(Boolean).join(' · ');
      const floors=open ? `<div class="wm-floors">${d.maps.map(n=>{
        const r=levelRange(mapData(n));
        return `<button type="button" class="wm-floor lv${levelStep(r)}${state(n)}" data-name="${esc(n)}" aria-pressed="${n===sel}" aria-label="${esc(displayNameFor(n))}${r?`, 레벨 ${rangeText(r)}`:''}${mapData(n).hasMvp?', MVP':''}${said(n)}" onclick="worldMapSelect(this.dataset.name)"><b>${n===cur?'📍 ':''}${esc(floorName(n,d.name))}${mapData(n).hasMvp?'<i class="wm-mvp">◆</i>':''}</b>${r?`<span class="wm-lv">${rangeText(r)}</span>`:''}</button>`;
      }).join('')}</div>` : '';
      return `<div class="wm-dungeon${has?' selected':''}"><button type="button" class="wm-dungeon-row" data-dungeon="${esc(d.name)}"${d.maps.length>1?` aria-expanded="${open}"`:` data-name="${esc(d.maps[0])}"`} onclick="worldMapOpenDungeon(this.dataset.dungeon)">
        <span class="wm-dungeon-emoji">${esc(d.icon)}</span><span class="wm-dungeon-text"><b>${esc(d.name)}${mvp?'<i class="wm-mvp">◆</i>':''}${d.maps.includes(cur)?' 📍':''}</b><small>${esc(sub)}</small></span>${d.maps.length>1?`<span class="wm-caret">${open?'▴':'▾'}</span>`:''}</button>${floors}</div>`;
    }).join('');

    const mvpShown=view.mine.some(n=>mapData(n).hasMvp);
    return `<div class="wm-shell"><div class="wm-main">
        <div class="wm-canvas"><div class="wm-grid" style="--cols:${view.cols};--rows:${view.rows}">${gridLines(model,view,route)}${tiles}</div></div>
        ${places?`<div class="wm-chips">${places}</div>`:''}
        ${exits?`<div class="wm-chips" role="group" aria-label="이웃 지역">${exits}</div>`:''}
        ${dungeons?`<div class="wm-list-title">던전${mvpShown?'<span>◆ MVP</span>':''}</div><div class="wm-dungeons">${dungeons}</div>`:''}
      </div><aside class="wm-side" id="wm-detail">${detailHtml(sel)}</aside></div>
      <div class="wm-quick" id="wm-quick">${quickHtml(sel)}</div>`;
  }

  // ── 찾기: 이름·던전 묶음·원작 맵 번호. 띄어 쓴 낱말은 모두 들어 있어야 한다 ─────────────
  function searchMaps(model,query){
    const words=String(query||'').toLowerCase().split(/\s+/).filter(Boolean);
    if(!words.length) return [];
    return model.names.filter(n=>!mapData(n).transport).map(n=>{
      const full=displayNameFor(n).toLowerCase(), hay=`${full} ${full.replace(/\s/g,'')} ${String(groupOf(n,mapData(n))).toLowerCase()} ${n.toLowerCase()}`;
      if(!words.every(w=>hay.includes(w))) return null;
      return {name:n, rank:full===words.join(' ')||n.toLowerCase()===words[0] ? 0 : full.startsWith(words[0]) ? 1 : 2};
    }).filter(Boolean).sort((a,b)=>a.rank-b.rank || displayNameFor(a.name).localeCompare(displayNameFor(b.name),'ko',{numeric:true})).map(r=>r.name);
  }
  function resultsHtml(query){
    if(!String(query||'').trim()) return '';
    const model=worldModel(), found=searchMaps(model,query), LIMIT=20;
    if(!found.length) return '<div class="wm-noresult">찾는 맵이 없습니다.</div>';
    return found.slice(0,LIMIT).map(n=>{
      const lv=rangeText(levelRange(mapData(n)));
      return `<button type="button" class="wm-result" data-name="${esc(n)}" onclick="worldMapSelect(this.dataset.name)"><b>${esc(iconOf(n,mapData(n)))} ${esc(displayNameFor(n))}</b><span>${esc(regionById(model.region.get(n)).name)}${lv?` · Lv.${lv}`:''}</span></button>`;
    }).join('')+(found.length>LIMIT?`<div class="wm-noresult">외 ${found.length-LIMIT}곳 · 더 자세히 적어 보세요.</div>`:'');
  }

  const WM_CSS=`
    .wm-root{--wm-ring:#c77f12;--wm-path:#dc9425;--wm-town:#2f6d94;--wm-road:#9db4c3;color:var(--text);line-height:1.35;font-size:12px}
    .wm-root .lv0{--bg:var(--bg-dark);--ln:var(--border)}
    .wm-root .lv1{--bg:#e2f1e4;--ln:#86b891}.wm-root .lv2{--bg:#eff2d3;--ln:#b2b566}.wm-root .lv3{--bg:#fbe9cd;--ln:#d5a562}.wm-root .lv4{--bg:#f7dad4;--ln:#cb8a80}.wm-root .lv5{--bg:#e8dcf0;--ln:#a186b8}
    html[data-theme="dark"] .wm-root{--wm-ring:#f0b64e;--wm-path:#d99a35;--wm-road:#4a6175}
    html[data-theme="dark"] .wm-root .lv1{--bg:#1f3829;--ln:#4c8059}html[data-theme="dark"] .wm-root .lv2{--bg:#353820;--ln:#80834a}html[data-theme="dark"] .wm-root .lv3{--bg:#40311d;--ln:#98703b}html[data-theme="dark"] .wm-root .lv4{--bg:#432828;--ln:#9a5f58}html[data-theme="dark"] .wm-root .lv5{--bg:#34293f;--ln:#7d6494}
    .wm-root button{font-family:inherit;color:inherit;cursor:pointer;line-height:1.25}.wm-root button:disabled{cursor:default}
    .wm-root button:focus-visible,.wm-search input:focus-visible{outline:3px solid var(--blue-light);outline-offset:1px}
    .wm-root i{font-style:normal}
    .wm-bar{display:flex;align-items:center;gap:8px;margin-bottom:8px;flex-wrap:wrap}
    .wm-nav{min-height:40px;padding:0 12px;border:1px solid var(--border-gold);border-radius:20px;background:var(--bg-dark);font-size:13px;font-weight:600;white-space:nowrap}
    .wm-title{flex:1 1 auto;min-width:0}.wm-title b{display:block;font-size:16px;color:var(--gold-light)}.wm-title span{font-size:11px;color:var(--text-dim)}
    .wm-search{position:relative;flex:0 1 230px}.wm-search input{width:100%;height:40px;padding:0 12px;border:1px solid var(--border);border-radius:20px;background:var(--bg-dark);color:var(--text);font:inherit;font-size:13px}
    .wm-results{position:absolute;right:0;top:44px;z-index:20;width:min(330px,100vw - 50px);max-height:300px;overflow:auto;border:1px solid var(--border-gold);border-radius:10px;background:var(--bg-dark);box-shadow:0 6px 18px rgba(0,0,0,.2)}.wm-results:empty{display:none}
    .wm-result{display:flex;width:100%;min-height:44px;padding:5px 12px;border:0;border-bottom:1px solid var(--border);background:none;text-align:left;align-items:center;justify-content:space-between;gap:8px}.wm-result b{font-size:13px;font-weight:600}.wm-result span{font-size:11px;color:var(--text-dim);text-align:right;flex:none}.wm-result:hover{background:var(--bg-panel)}.wm-noresult{padding:12px;color:var(--text-dim)}
    .wm-lines{position:absolute;inset:0;width:100%;height:100%;overflow:visible;pointer-events:none}.wm-lines.top{z-index:2}
    .wm-lines line,.wm-lines polyline{fill:none;vector-effect:non-scaling-stroke;stroke:var(--wm-road);stroke-linecap:round}.wm-lines .wm-link{stroke-width:4}.wm-lines .wm-bridge{stroke-width:14;stroke-linecap:butt}.wm-lines .wm-stub{stroke-width:6;stroke:var(--blue-light)}.wm-lines .route:not(.wm-oneway){stroke:var(--wm-path)}
    .wm-oneway{fill:var(--text);stroke:var(--bg-dark);stroke-width:1.5px;vector-effect:non-scaling-stroke}
    .wm-lv{font-size:11px;white-space:nowrap}.wm-mvp{color:var(--red);font-size:11px;margin-left:1px}
    .wm-pin{position:absolute;left:-4px;top:-9px;font-size:16px;line-height:1;pointer-events:none}
    .wm-world{position:relative;height:576px}
    .wm-region{position:absolute;width:calc(25% - 14px);height:calc(100%/6 - 14px);margin:7px;padding:2px;display:flex;flex-direction:column;align-items:center;justify-content:center;border:1.5px solid var(--ln);border-radius:16px;background:var(--bg)}
    .wm-region b{font-size:13px;word-break:keep-all;text-align:center}.wm-region-emoji{font-size:20px;line-height:1.2}.wm-region:hover{filter:brightness(1.04)}
    .wm-region.current{border:3px solid var(--wm-ring)}
    .wm-note{margin-top:4px;text-align:center;font-size:11px;color:var(--text-dim)}
    .wm-shell{display:grid;grid-template-columns:minmax(0,1fr) 250px;gap:12px;align-items:start}
    .wm-canvas{padding:12px;border:1px solid var(--border);border-radius:12px;background:var(--bg-dark)}
    .wm-grid{position:relative;margin:auto;width:100%;max-width:calc(var(--cols)*92px);aspect-ratio:calc(var(--cols)*100)/calc(var(--rows)*94)}
    .wm-tile{position:absolute;padding:0;display:flex;flex-direction:column;align-items:center;justify-content:center;border:1.5px solid var(--ln);border-radius:9px;background:var(--bg)}
    .wm-tile b{font-size:12px;word-break:keep-all;text-align:center}.wm-tile.num b{font-size:16px}
    .wm-root .wm-tile.town{background:var(--wm-town);border-color:var(--wm-town);color:#fff}
    .wm-door{position:absolute;right:-4px;top:-7px;min-width:19px;padding:1px 2px;border:1px solid var(--border-gold);border-radius:10px;background:var(--bg-dark);color:var(--text);font-size:11px;line-height:1.35;text-align:center}
    .wm-root .route:not(.wm-chip){border-color:var(--wm-path)}
    .wm-root .wm-tile.current,.wm-root .wm-floor.current{border:3px solid var(--wm-ring)}
    .wm-root .wm-tile.selected,.wm-root .wm-floor.selected,.wm-root .wm-place.selected{outline:3px solid var(--blue-light);outline-offset:0;z-index:1}
    .wm-chips{display:flex;flex-wrap:wrap;gap:6px;margin-top:8px}.wm-chip{min-height:38px;padding:0 12px;border:1px solid var(--border);border-radius:19px;background:var(--bg-dark);font-size:12px;font-weight:600}
    .wm-root .wm-exit{border-color:var(--blue-light)}.wm-root .wm-exit.route{border:2px solid var(--wm-path)}.wm-exit small{font-size:11px;color:var(--wm-ring)}html:not([data-theme="dark"]) .wm-exit small{color:#93590a}
    .wm-list-title{display:flex;justify-content:space-between;margin:12px 2px 5px;font-size:12px;font-weight:700;color:var(--text-dim)}.wm-list-title span{font-size:11px;font-weight:500;color:var(--red)}
    .wm-dungeons{display:grid;gap:6px}.wm-dungeon{border:1px solid var(--border);border-radius:10px;background:var(--bg-dark);overflow:hidden}.wm-dungeon.selected{border-color:var(--blue-light)}
    .wm-dungeon-row{display:flex;width:100%;min-height:46px;align-items:center;gap:9px;padding:4px 12px;border:0;background:none;text-align:left}.wm-dungeon-row:hover{background:var(--bg-panel)}.wm-dungeon-emoji{width:24px;text-align:center;font-size:18px}.wm-dungeon-text{flex:1;min-width:0}.wm-dungeon-text b{display:block;font-size:13px}.wm-dungeon-text small{font-size:11px;color:var(--text-dim)}.wm-caret{color:var(--text-dim);font-size:14px}
    .wm-floors{display:grid;grid-template-columns:repeat(auto-fill,minmax(112px,1fr));gap:7px;padding:5px 9px 10px}.wm-floor{min-height:44px;padding:3px 5px;display:flex;flex-direction:column;align-items:center;justify-content:center;border:1.5px solid var(--ln);border-radius:9px;background:var(--bg)}.wm-floor b{font-size:12px;font-weight:600;word-break:keep-all;text-align:center}
    .wm-side{position:sticky;top:0;padding:12px;border:1px solid var(--border);border-radius:12px;background:var(--bg-dark)}
    .wm-detail-head{display:flex;align-items:center;gap:9px}.wm-detail-head b{font-size:15px}.wm-detail-icon{font-size:26px;line-height:1}.wm-sub{font-size:11px;color:var(--text-dim);margin-top:2px}
    .wm-badges{margin-top:8px}.wm-badge{display:inline-block;margin-right:4px;padding:2px 7px;border:1px solid var(--border);border-radius:10px;font-size:11px}.wm-badge.safe{color:var(--green)}.wm-badge.danger{color:var(--red)}html:not([data-theme="dark"]) .wm-badge.safe{color:#1d7a43}
    .wm-desc{margin:9px 0;line-height:1.55}.wm-roster{margin:9px 0;line-height:1.55;color:var(--text-dim);word-break:keep-all}
    .wm-route-label{margin-top:11px;font-size:11px;font-weight:700;color:var(--text-dim)}.wm-route{margin:3px 0 10px;line-height:1.5;word-break:keep-all}
    .wm-action{width:100%;min-height:40px;padding:5px 8px;border:1px solid var(--border);border-radius:8px;background:var(--bg-panel);font-size:12px;font-weight:600}.wm-root .wm-action.primary{background:#2471a3;border-color:#2471a3;color:#fff}.wm-action:disabled{opacity:.75}
    .wm-quick{display:none}
    @media(max-width:760px){
      .wm-nav,.wm-chip,.wm-search input{min-height:44px}.wm-search{flex:1 1 100%}.wm-search input{height:44px;font-size:16px}.wm-results{top:48px;width:100%}
      .wm-world{height:486px}.wm-region{width:calc(25% - 8px);height:calc(100%/6 - 10px);margin:5px 4px;border-radius:13px}.wm-region b{font-size:12px;line-height:1.15}.wm-region-emoji{font-size:17px;line-height:1.15}
      .wm-shell{grid-template-columns:minmax(0,1fr)}.wm-canvas{padding:10px 4px}.wm-side{position:static}.wm-tile b{letter-spacing:-.4px}.wm-detail-act{display:none}
      .wm-quick:not(:empty){display:flex;position:sticky;bottom:-12px;z-index:5;gap:8px;align-items:center;margin:8px -12px -12px;padding:8px 12px;border-top:1px solid var(--border);background:var(--bg-dark);box-shadow:0 -2px 8px rgba(0,0,0,.12)}.wm-quick-name{flex:0 1 42%;min-width:0;font-size:12px}.wm-quick-name b{display:block;word-break:keep-all}.wm-quick-name span{font-size:11px;color:var(--text-dim)}.wm-quick-act{flex:1}.wm-quick .wm-action{min-height:44px}
    }`;

  function mapHtml(){
    const model=worldModel(), r=WM_STATE.region && regionById(WM_STATE.region);
    const away=r && WM_STATE.selected!==currentMap();
    let head='<div class="wm-title"><b>어디로 갈까요?</b></div>';
    if(r){
      const mine=model.names.filter(n=>model.region.get(n)===r.id), of=t=>rangeText(spanOf(mine.filter(n=>mapData(n).type===t)));
      const f=of('필드'), d=of('던전');
      head=`<button type="button" class="wm-nav" onclick="worldMapShowWorld()">‹ 세계</button>
        <div class="wm-title"><b>${r.emoji} ${esc(r.name)}</b><span>${[f&&`필드 Lv.${f}`,d&&`던전 Lv.${d}`].filter(Boolean).join(' · ')}</span></div>`;
    }
    return `<style>${WM_CSS}</style><div class="wm-root">
      <div class="wm-bar">${head}${away?`<button type="button" class="wm-nav" aria-label="현재 위치 보기" title="현재 위치 보기" onclick="worldMapFocus('current')">📍</button>`:''}
        <div class="wm-search"><input id="wm-search" type="search" autocomplete="off" placeholder="맵·던전 이름 찾기" aria-label="맵·던전 이름 찾기" oninput="worldMapSearch(this.value)" onkeydown="if(event.key==='Enter'&&!event.isComposing){var b=document.querySelector('.wm-result');if(b)b.click();}"><div class="wm-results" id="wm-results"></div></div></div>
      ${r?regionHtml(model,r.id):worldHtml(model)}</div>`;
  }

  // 고른 칸이 창 밖이거나 아래 이동 막대에 가리면 바깥 창을 그만큼 내린다.
  function revealSelected(){
    if(typeof document==='undefined' || typeof document.querySelector!=='function') return;
    const node=document.querySelector('.wm-tile.selected,.wm-floor.selected,.wm-dungeon.selected,.wm-place.selected');
    const body=node && typeof node.closest==='function' ? node.closest('.modal-body') : null;
    if(!body) return;
    const n=node.getBoundingClientRect(), b=body.getBoundingClientRect(), quick=document.getElementById('wm-quick');
    const floor=b.bottom-(quick?quick.offsetHeight:0);
    if(n.top>=b.top && n.bottom<=floor) return;
    body.scrollTop=Math.max(0,body.scrollTop+(n.top+n.height/2)-(b.top+floor)/2);
  }
  function renderMapModal(focusSelector){
    const body=typeof document!=='undefined' ? document.getElementById('modal-body') : null;
    if(!body) return;
    body.innerHTML=mapHtml();
    if(!focusSelector || typeof body.querySelector!=='function') return;
    const el=body.querySelector(focusSelector);
    if(el) el.focus({preventScroll:true});
  }
  function choose(name){
    const key=mapData(name) ? canonicalMapName(name) : '프론테라', m=mapData(key), model=worldModel();
    if(!m) return;
    WM_STATE.selected=key;
    WM_STATE.region=model.region.get(key);
    WM_STATE.dungeon=m.type==='던전' ? groupOf(key,m) : null;
  }
  function scrollTop0(){
    const body=typeof document!=='undefined' ? document.getElementById('modal-body') : null;
    if(body) body.scrollTop=0;
  }

  window.worldMapSelect=function(name){
    if(!mapData(name)) return;
    choose(name);
    renderMapModal('.wm-tile.selected,.wm-floor.selected,.wm-place.selected,.wm-dungeon.selected>button');
    revealSelected();
  };
  window.worldMapShowWorld=function(){
    WM_STATE.region=null;
    renderMapModal('.wm-region.current');
    scrollTop0();
  };
  // to(선택): 출구 단추가 넘기는 건너편 맵. 없으면 고른 맵 → 현재 위치 → 마을 → 가장 먼저 닿는 맵 순으로 고른다.
  window.worldMapOpenRegion=function(id,to){
    if(!regionById(id)) return;
    const model=worldModel(), here=n=>n && model.region.get(n)===id;
    if(!to){
      const cur=currentMap(), view=regionView(model,id);
      to=[WM_STATE.selected,cur].find(here) || (view.tiles.find(t=>mapData(t.name).type==='마을')||{}).name
        || view.tiles.map(t=>({n:t.name,d:shortestPath(cur,t.name).length||Infinity})).sort((a,b)=>a.d-b.d)[0].n;
    }
    choose(to);
    renderMapModal('.wm-bar .wm-nav');
    scrollTop0();
    revealSelected();
  };
  window.worldMapOpenDungeon=function(group){
    if(WM_STATE.dungeon===group && WM_STATE.region){ WM_STATE.dungeon=null; renderMapModal('.wm-dungeon.selected>button'); return; }
    const d=regionView(worldModel(),WM_STATE.region).dungeons.find(x=>x.name===group);
    if(!d) return;
    if(d.maps.includes(WM_STATE.selected)) WM_STATE.dungeon=group; else choose(d.maps[0]);
    renderMapModal('.wm-dungeon.selected>button');
    revealSelected();
  };
  window.worldMapSearch=function(query){
    const box=document.getElementById('wm-results');
    if(box) box.innerHTML=resultsHtml(query);
  };
  window.worldMapFocus=function(target){
    window.worldMapSelect(target==='current' ? currentMap() : WM_STATE.selected);
  };

  // 전수 검사용(tools/world_map_audit.js·시험): 권역 밖 맵, 같은 칸을 차지한 타일, 권역 화면에서 찾아갈 수 없는 맵
  window.worldMapRegionAudit=function(){
    const model=worldModel(), groupCount=new Map(), overlaps=[], shown=new Map();
    WM_REGIONS.forEach(r=>r.groups.forEach(g=>groupCount.set(g,(groupCount.get(g)||0)+1)));
    const regions=WM_REGIONS.map(r=>{
      const v=regionView(model,r.id);
      v.tiles.forEach((a,i)=>v.tiles.slice(i+1).forEach(b=>{
        if(a.x<b.x+b.w && b.x<a.x+a.w && a.y<b.y+b.h && b.y<a.y+a.h) overlaps.push([r.id,a.name,b.name]);
      }));
      const list=(kind,names)=>names.forEach(n=>{ if(!shown.has(n)) shown.set(n,[]); shown.get(n).push(`${r.id}:${kind}`); });
      list('tile',v.tiles.map(t=>t.name)); list('place',v.places); v.dungeons.forEach(d=>list('floor',d.maps));
      return {id:r.id, name:r.name, total:v.mine.length, tiles:v.tiles.length, places:v.places.slice(), dungeons:v.dungeons.map(d=>({name:d.name,maps:d.maps.slice()})),
        cols:v.cols, rows:v.rows, exits:Array.from(v.exits.keys())};
    });
    return {regions, unassigned:model.unassigned.slice(), overlaps,
      duplicateGroups:Array.from(groupCount).filter(([,n])=>n>1).map(([g])=>g),
      misplaced:model.names.filter(n=>!mapData(n).transport && (shown.get(n)||[]).length!==1),
      // 필드는 칸을 적어 줘야 지도 타일이 된다
      unplacedFields:regions.flatMap(r=>r.places).filter(n=>mapData(n).type==='필드')};
  };

  window.worldMapMoveSelected=function(){
    const dest=WM_STATE.selected;
    if(!dest || typeof tryMove!=='function') return;
    tryMove(dest);
  };

  // Overrides the legacy hard-coded ASCII world map after the main bundle loads.
  // dest(선택): 퀘스트 안내가 넘긴 목적지. 주면 그 권역을 열고 선택해 현재 위치에서의 경로를 강조한다.
  window.showWorldMapModal=function(dest){
    if(typeof DB==='undefined' || !DB.maps){
      if(typeof openModal==='function') openModal('🗺 세계지도','지도 데이터를 불러오지 못했습니다.',[{label:'닫기',action:()=>{}}]);
      return;
    }
    choose(dest && mapData(dest) ? dest : currentMap());
    openModal('🗺 세계지도', mapHtml(), [{label:'닫기',action:()=>{}}]);
    scrollTop0();
    setTimeout(revealSelected,0);
  };
})();
