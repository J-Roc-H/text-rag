'use strict';
// 원작 맵 1:1 프론테라 시범 (설계: 볼트 설계_원작맵1대1_프론테라시범_v0.1).
// template.html의 실제 지도 함수와 installPilotMaps를 추출해, 실제 db-maps·db-prt-pilot·db-monsters로 설치한다.
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { extractFunction, html } = require('./_item-effect-harness');

const D = (n) => JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'source', 'data', n), 'utf8').replace(/^﻿/, ''));
const constBlock = (name) => { const s = html.indexOf(`const ${name} = Object.freeze({`); assert(s >= 0, name); return html.slice(s, html.indexOf('});', s) + 3); };

function install() {
  const ctx = { DB: { maps: D('db-maps.json'), prtPilot: D('db-prt-pilot.json'), monsters: D('db-monsters.json') } };
  vm.createContext(ctx);
  vm.runInContext([
    constBlock('MAP_LEGACY_ALIASES'), constBlock('PILOT_LEGACY_MAP'),
    extractFunction(html, 'function rebuildMapIndex(){'), extractFunction(html, 'function getMap(ref){'),
    extractFunction(html, 'function mapKey(ref){'), extractFunction(html, 'function mapConnections(ref){'),
    extractFunction(html, 'function pilotLevel(ids, weights){'), extractFunction(html, 'function installPilotMaps(){'),
    'rebuildMapIndex(); installPilotMaps(); rebuildMapIndex();',
    'this.api={getMap,mapKey,mapConnections,PILOT_LEGACY_MAP};',
  ].join('\n'), ctx);
  return ctx;
}
const ctx = install(), DB = ctx.DB, api = ctx.api;
const pilotIds = Object.keys(DB.prtPilot.maps);

// 131 maps installed as real maps with weights (프론테라 19 + 이즈루드 해저동굴 5 + 페이욘 16
// + 알베르타 침몰선 2·거북섬 5 + 소그라트 사막 필드 11·개미 지옥 2·피라미드 6·스핑크스 5
// + 게펜 필드 15·게펜 지하 던전 3·오크 던전 2 + 묘르닐 산맥 12·폐광 던전 3 + 글래스트 헤임 17 + 알데바란 시계탑 8
// + 아인베흐 광산 2·니플헤임 필드 2 + 코모도 필드 9·코모도 동굴 3 + 움발라 필드 4·움발라 던전 2 + 유노 필드 12 + 아인브로크 필드 10
// + 생체연구소 3 + 타나토스 타워 12 + 마그마 던전 2·휘겔 필드 7·리히타르젠 필드 3
// + 어비스 호수 3·오딘 신전 3 + 라헬 필드 13·얼음 동굴 3·아루나펠츠 신전 성역 5 + 베인스 필드 7·토르 화산 3 + 게페니아 4
// + 옛 지역 6곳 21: 차원 균열 2·이름없는 섬 4·쿤룬 4·모스코비아 4·마누크 필드 3·끝없는 탑 4
// + 옛 지역 5곳 16: 루티에 3·킬 하이르 2·아마쯔 4·용지성 4·스플렌디드 필드 3 + 아유타야 4 + 유페로스 3
// + 길드 던전 2(아루나펠츠·슈발츠발드) + 니드호그의 둥지 3)
assert.strictEqual(pilotIds.length, 292);
pilotIds.forEach((id) => {
  const m = api.getMap(id);
  assert(m && m.kind === 'map' && m.mapId === id, id);
  assert(m.displayName && m.level && m.spawnWeights, id);
  assert.strictEqual(JSON.stringify(Object.keys(m.spawnWeights).map(Number).sort()), JSON.stringify(m.monsters.slice().sort()), id);
});
// prt_fild08 = 포링 70 · 루나틱 40 · 푸파 20 · 드롭프스 10 (원작 마릿수 그대로)
const w08 = api.getMap('prt_fild08').spawnWeights;
assert.deepStrictEqual(Object.keys(w08).map((id) => [DB.monsters[id].name, w08[id]]).sort((a, b) => b[1] - a[1]),
  [['포링', 70], ['루나틱', 40], ['푸파', 20], ['드롭프스', 10]]);
assert.strictEqual(api.getMap('prt_sewb4').hasMvp, 399);           // 황금도둑벌레
assert.strictEqual(api.getMap('prt_maze03').hasMvp, 137);          // 바포메트

// old names gone from DB.maps but still resolve through aliases
Object.entries(api.PILOT_LEGACY_MAP).forEach(([old, id]) => {
  assert(!Object.prototype.hasOwnProperty.call(DB.maps, old), `옛 키 남음: ${old}`);
  assert.strictEqual(api.mapKey(old), id, old);
});
assert(api.getMap('prt_fild08').entryDesc, '남쪽 평원의 진입 묘사가 prt_fild08로 옮겨짐');
// no map anywhere still links to an old name
Object.entries(DB.maps).forEach(([k, m]) => (m.connected || []).forEach((c) => assert(!api.PILOT_LEGACY_MAP[c], `${k} -> ${c}`)));

// bridges_two_way: 시범 밖 이웃 <-> 시범 맵
const linked = (a, b) => api.mapConnections(a).includes(api.mapKey(b));
for (const [a, b] of [['프론테라', 'prt_fild08'], ['prt_fild08', '이즈루드'], ['prt_fild00', '게펜 필드'], ['prt_fild01', 'mjolnir_10'], ['prt_fild08', '소그라트 사막 동부']]) {
  assert(linked(a, b) && linked(b, a), `${a} <-> ${b}`);
}
assert(linked('프론테라', 'prt_sewb1') && linked('prt_sewb1', '프론테라'), '지하수로 입구(토벌대)');
assert(!linked('프론테라', 'prt_fild01'), '원작에 없는 프론테라->prt_fild01 연결은 만들지 않음');
// 이즈루드·페이욘 확대: 원작 워프(마을·통로 섬·궁수 마을은 다리)
for (const [a, b] of [['이즈루드', 'iz_dun00'], ['페이욘', 'pay_fild01'], ['페이욘', 'pay_fild08'], ['페이욘', 'pay_dun00'], ['pay_fild03', '알베르타'], ['pay_fild01', 'moc_fild03'], ['iz_dun03', 'iz_dun04']]) {
  assert(linked(a, b) && linked(b, a), `${a} <-> ${b}`);
}
assert.strictEqual(api.getMap('pay_dun04').hasMvp, 199);           // 월야화
assert.strictEqual(api.getMap('pay_fild05').type, '필드');
assert.strictEqual(api.getMap('iz_dun02').type, '던전');
// 알베르타·소그라트 사막 확대: 마을 옆 통로 맵(모로크 폐허·moc_fild19·alb2trea)은 다리, 피라미드 지하 통로는 접음,
// 거북섬은 원작대로 배(알베르타 ↔ 거북섬 던전), 출구 없는 moc_fild20은 들어온 길로 되돌아감
for (const [a, b] of [['모로크', 'moc_fild07'], ['모로크', 'moc_fild12'], ['모로크', 'moc_pryd01'], ['모로크', 'in_sphinx1'], ['모로크', 'moc_fild20'],
  ['알베르타', 'treasure01'], ['알베르타', 'tur_dun01'], ['moc_pryd01', 'moc_pryd05'], ['moc_fild18', 'cmd_fild09'], ['anthell01', 'cmd_fild08'],
  ['prt_fild09', 'moc_fild20'], ['moc_fild03', 'pay_fild01']]) {
  assert(linked(a, b) && linked(b, a), `${a} <-> ${b}`);
}
assert(!api.getMap('mosk_que') && !api.getMap('moc_prydb1'), '이벤트 맵·통로 맵은 만들지 않음');
for (const [id, mvp] of [['moc_pryd04', 138], ['in_sphinx5', 139], ['tur_dun04', 164], ['treasure02', 479]]) assert.strictEqual(api.getMap(id).hasMvp, mvp, id);
assert.strictEqual(api.getMap('moc_fild01').type, '필드');
assert.strictEqual(api.getMap('anthell01').type, '던전');
assert.strictEqual(api.mapKey('거북섬'), 'tur_dun01');
// 게펜 권역 확대: 게펜 탑(gef_tower)은 다리, 오크 마을 집(in_orcs01)은 접음, 글래스트 헤임 입구는 gef_fild06 서쪽 다리,
// 원작 이벤트 맵 gef_dun03은 만들지 않음, 오크 히어로는 gef_fild02·14의 MVP
for (const [a, b] of [['게펜', 'gef_fild00'], ['게펜', 'gef_fild04'], ['게펜', 'gef_fild07'], ['게펜', 'gef_dun00'], ['gef_dun01', 'gef_dun02'],
  ['gef_fild00', 'prt_fild00'], ['gef_fild01', 'prt_fild04'], ['gef_fild02', 'prt_fild07'], ['gef_fild02', 'prt_fild10'], ['gef_fild11', 'prt_fild11'],
  ['gef_fild10', 'orcsdun01'], ['orcsdun01', 'orcsdun02'], ['gef_fild06', '글래스트 헤임 입구'], ['gef_fild04', 'mjolnir_01']]) {
  assert(linked(a, b) && linked(b, a), `${a} <-> ${b}`);
}
assert(!api.getMap('gef_dun03') && !api.getMap('in_orcs01'), '이벤트 맵·통로 집은 만들지 않음');
// 모로크의 현신(원작 1918~1921, 게임 401·334~337)은 Lv96 이벤트 보스라 소그라트 사막 20 출현에서 뺀다(2026-12-11 사용자 결정)
for (const id of [401, 334, 335, 336, 337]) assert(!api.getMap('moc_fild20').monsters.includes(id), `moc_fild20에 현신 ${id} 없음`);
for (const [id, mvp] of [['gef_dun01', 395], ['gef_dun02', 195], ['gef_fild10', 136], ['gef_fild02', 135], ['gef_fild14', 135]]) assert.strictEqual(api.getMap(id).hasMvp, mvp, id);
assert.strictEqual(api.getMap('gef_fild10').type, '필드');
assert.strictEqual(api.getMap('orcsdun01').type, '던전');
// 묘르닐 권역 확대: 알데바란은 mjolnir_12 다리, 폐광 던전 1~3층, 미스트레스는 mjolnir_04의 MVP.
// 옛 지름길(게펜 ↔ 글래스트 헤임 입구·묘르닐 산맥, 알데바란 ↔ 묘르닐 산맥, 페이욘 → 알베르타)은 원작 워프로 대체
for (const [a, b] of [['mjolnir_12', '알데바란'], ['mjolnir_02', 'mjo_dun01'], ['mjo_dun01', 'mjo_dun02'], ['mjo_dun02', 'mjo_dun03'],
  ['gef_fild00', 'mjolnir_06'], ['prt_fild00', 'mjolnir_07'], ['prt_fild02', 'mjolnir_11'], ['prt_maze01', 'mjolnir_12'], ['mjolnir_04', 'mjolnir_05']]) {
  assert(linked(a, b) && linked(b, a), `${a} <-> ${b}`);
}
for (const [a, b] of [['게펜', '글래스트 헤임 입구'], ['글래스트 헤임 입구', '게펜'], ['게펜', 'mjolnir_04'], ['알데바란', 'mjolnir_04'], ['페이욘', '알베르타'], ['알베르타', '페이욘']]) assert(!linked(a, b), `옛 지름길 남음: ${a} -> ${b}`);
assert.strictEqual(api.getMap('mjolnir_04').hasMvp, 434);          // 미스트레스
assert.strictEqual(api.getMap('mjolnir_09').type, '필드');
assert.strictEqual(api.getMap('mjo_dun03').type, '던전');
for (const [old, id] of [['묘르닐 산맥', 'mjolnir_04'], ['폐광 던전 1층', 'mjo_dun01']]) assert.strictEqual(api.mapKey(old), id, old);
// 글래스트 헤임·알데바란 시계탑 확대: glast_01은 이제 원작 맵(게펜 필드 06 ↔ 입구 ↔ 성·수도원·기사단·계단 던전),
// 다크 로드는 묘지(gl_chyard)의 MVP, 시계탑은 알데바란 ↔ 지상 1층, 무작위 워프는 갈 수 있는 목적지 모두와 잇는다
for (const [a, b] of [['gef_fild06', 'glast_01'], ['glast_01', 'gl_cas01'], ['glast_01', 'gl_knt01'], ['gl_knt01', 'gl_knt02'], ['gl_church', 'gl_chyard'],
  ['gl_chyard', 'gl_sew02'], ['gl_sew03', 'gl_sew04'], ['gl_sew04', 'gl_dun01'], ['gl_dun01', 'gl_dun02'], ['gl_cas01', 'gl_prison'], ['gl_prison', 'gl_prison1'],
  ['알데바란', 'c_tower1'], ['c_tower1', 'c_tower2'], ['c_tower1', 'alde_dun01'], ['alde_dun01', 'alde_dun02'], ['alde_dun02', 'alde_dun03']]) {
  assert(linked(a, b) && linked(b, a), `${a} <-> ${b}`);
}
assert(linked('c_tower3', 'c_tower4'), '시계탑 3층 -> 4층(열쇠 NPC)');
assert.strictEqual(api.getMap('gl_chyard').hasMvp, 178);           // 다크 로드
assert.strictEqual(api.getMap('glast_01').type, '던전');
for (const [old, id] of [['글래스트 헤임 입구', 'glast_01'], ['글래스트 헤임 기사단', 'gl_knt01'], ['글래스트 헤임 지하수로', 'gl_sew01'],
  ['알데바란 시계탑 1층', 'c_tower1'], ['알데바란 시계탑 심층', 'alde_dun01']]) assert.strictEqual(api.mapKey(old), id, old);
// 아인베흐 광산: 아인브로크 ↔ 1층 ↔ 2층(RSX-0806 MVP). 니플헤임: 마을 ↔ 필드 02 ↔ 01, 이그드라실 줄기 → 필드 01은 원작대로 한 방향
for (const [a, b] of [['아인브로크', 'ein_dun01'], ['ein_dun01', 'ein_dun02'], ['니플헤임', 'nif_fild02'], ['nif_fild02', 'nif_fild01']]) {
  assert(linked(a, b) && linked(b, a), `${a} <-> ${b}`);
}
assert(linked('이그드라실 줄기', 'nif_fild01') && !linked('nif_fild01', '이그드라실 줄기'), '이그드라실 줄기 -> 니플헤임 필드 01 (한 방향)');
assert(!linked('니플헤임', '이그드라실 줄기') && !linked('이그드라실 줄기', '니플헤임'), '옛 지름길 니플헤임 <-> 이그드라실 줄기 없음');
assert.strictEqual(api.getMap('ein_dun02').hasMvp, 307);           // RSX-0806
assert.strictEqual(api.getMap('nif_fild01').type, '필드');
for (const [old, id] of [['광산 던전', 'ein_dun01'], ['니플헤임 필드', 'nif_fild02']]) assert.strictEqual(api.mapKey(old), id, old);
// 코모도: 마을은 해변 동굴 셋으로만 드나들고, 동쪽 동굴(3) ↔ 코모도 필드 01, 북쪽 동굴(2) ↔ 움발라 필드.
// 필드 08 ↔ 소그라트 사막 12·개미 지옥, 필드 09 ↔ 사막 18. 옛 지름길 코모도 ↔ 코모도 필드 없음
for (const [a, b] of [['코모도', 'beach_dun'], ['코모도', 'beach_dun2'], ['코모도', 'beach_dun3'], ['beach_dun3', 'cmd_fild01'], ['beach_dun2', 'um_fild01'],
  ['cmd_fild01', 'um_fild03'], ['cmd_fild06', 'cmd_fild08'], ['cmd_fild08', 'anthell02'], ['cmd_fild09', 'moc_fild18']]) {
  assert(linked(a, b) && linked(b, a), `${a} <-> ${b}`);
}
assert(linked('cmd_fild08', 'moc_fild12') && !linked('moc_fild12', 'cmd_fild08'), 'cmd_fild08 -> moc_fild12 (원작 한 방향)');
assert(!linked('코모도', 'cmd_fild01') && !linked('cmd_fild01', '코모도'), '옛 지름길 코모도 <-> 코모도 필드 없음');
assert.strictEqual(api.getMap('beach_dun').hasMvp, 257);           // 타오 군카
assert.strictEqual(api.getMap('cmd_fild01').type, '필드');
assert.strictEqual(api.getMap('beach_dun2').type, '던전');
for (const [old, id] of [['코모도 필드', 'cmd_fild01'], ['코모도 동굴', 'beach_dun']]) assert.strictEqual(api.mapKey(old), id, old);
// 움발라: 마을 ↔ 필드 04 ↔ 02 ↔ 01·03, 마을 ↔ 던전 1층 ↔ 2층 → 이그드라실 줄기(나무 안 건물 um_in은 접음).
// 던전 2층 → 줄기는 원작대로 한 방향(나무 구멍으로 떨어짐, 되돌아오는 워프 없음 — 2026-12-11 bridgeOut)
for (const [a, b] of [['움발라', 'um_fild04'], ['um_fild04', 'um_fild02'], ['um_fild02', 'um_fild01'], ['um_fild02', 'um_fild03'],
  ['움발라', 'um_dun01'], ['um_dun01', 'um_dun02']]) {
  assert(linked(a, b) && linked(b, a), `${a} <-> ${b}`);
}
assert(linked('um_dun02', '이그드라실 줄기') && !linked('이그드라실 줄기', 'um_dun02'), '움발라 던전 2층 -> 이그드라실 줄기 한 방향');
assert(!linked('움발라', '이그드라실 줄기'), '옛 지름길 움발라 -> 이그드라실 줄기 없음');
assert.strictEqual(api.getMap('um_fild02').type, '필드');
assert.strictEqual(api.getMap('um_dun01').type, '던전');
assert.strictEqual(api.mapKey('움발라 필드'), 'um_fild04');
// 유노 필드: 알데바란 ↔ 01, 유노 ↔ 04, 03 ↔ 마그마 던전 1층, 02·06·09 ↔ 휘겔 필드, 04·05·07·11 ↔ 아인브로크 필드.
// 주피로스 동굴은 대응 지역이 없어 잇지 않음
for (const [a, b] of [['알데바란', 'yuno_fild01'], ['유노', 'yuno_fild04'], ['yuno_fild03', 'mag_dun01'], ['yuno_fild02', 'hu_fild04'],
  ['yuno_fild04', 'ein_fild02'], ['yuno_fild05', 'ein_fild01'], ['yuno_fild09', 'yuno_fild10'], ['yuno_fild11', 'yuno_fild12']]) {
  assert(linked(a, b) && linked(b, a), `${a} <-> ${b}`);
}
// 마그마 던전 1층 ↔ 2층. 휘겔 필드: 마을 ↔ 06, 01 ↔ 타나토스 1층(연출 맵 접음), 05 ↔ 어비스 호수 1층 ↔ 2층 ↔ 3층, 07 ↔ 유노 필드 09.
// 오딘 신전: 휘겔 ↔ 서쪽 지역(뱃사공 스크립트) ↔ 남쪽 ↔ 북쪽. 북쪽의 퀘스트 맵(que_hugel)은 잇지 않음
// 리히타르젠 필드: 마을 ↔ 01 ↔ 라헬 필드 06, 02 ↔ 아인브로크 필드 03, 03 ↔ 아인브로크 필드 08
// 라헬: 마을 ↔ 필드 11·12, 필드 01 ↔ 얼음 동굴 1층 ↔ 2층 ↔ 3층, 마을(신전 접음) ↔ 성역 1층 북쪽 구역, 필드 11 ↔ 베인스 필드 01, 13 ↔ 02
for (const [a, b] of [['mag_dun01', 'mag_dun02'], ['휘겔', 'hu_fild06'], ['hu_fild01', 'tha_t01'], ['hu_fild05', 'abyss_01'], ['abyss_01', 'abyss_02'], ['abyss_02', 'abyss_03'], ['휘겔', 'odin_tem01'],
  ['odin_tem01', 'odin_tem02'], ['odin_tem02', 'odin_tem03'],
  ['hu_fild07', 'yuno_fild09'], ['hu_fild04', 'yuno_fild06'], ['리히타르젠', 'lhz_fild01'], ['lhz_fild01', 'ra_fild06'],
  ['라헬', 'ra_fild11'], ['라헬', 'ra_fild12'], ['ra_fild01', 'ice_dun01'], ['ice_dun01', 'ice_dun02'], ['ice_dun02', 'ice_dun03'],
  ['라헬', 'ra_san01'], ['ra_san01', 'ra_san02'], ['ra_fild11', 've_fild01'], ['ra_fild13', 've_fild02'],
  ['lhz_fild02', 'ein_fild03'], ['lhz_fild03', 'ein_fild08']]) {
  assert(linked(a, b) && linked(b, a), `${a} <-> ${b}`);
}
// 옛 지름길(휘겔 ↔ 타나토스 1층·어비스 호수, 유노 ↔ 휘겔 필드)은 원작 다리 지역끼리 원작 맵으로 이어져 없어진다
for (const [a, b] of [['휘겔', 'tha_t01'], ['휘겔', 'abyss_01'], ['유노', 'hu_fild06']]) assert(!linked(a, b) && !linked(b, a), `옛 지름길 ${a} <-> ${b} 없음`);
assert(!api.mapConnections('odin_tem03').some((k) => /que_/.test(k)), '퀘스트 맵 없음');
for (const [old, id] of [['어비스 호수 심층', 'abyss_01'], ['오딘 신전', 'odin_tem01']]) assert.strictEqual(api.mapKey(old), id, old);
// 라헬 권역: 옛 지명은 입구 층·원작 공항 맵으로. 퀘스트 맵(얼음 동굴 4층·이미르 방) 없음, 옛 지름길 베인스 필드 ↔ 라헬 필드 없음
for (const [old, id] of [['아루나펠츠 신전 성역', 'ra_san01'], ['얼음 동굴', 'ice_dun01'], ['라헬 필드', 'ra_fild12']]) assert.strictEqual(api.mapKey(old), id, old);
assert(!['ice_dun03', 'ra_san01'].some((m) => api.mapConnections(m).some((k) => /ice_dun04|que_/.test(k))), '라헬 퀘스트 맵 없음');
assert(linked('ra_san04', 'ra_san05') && !linked('ra_san05', 'ra_san04'), '성역 2층은 1층에서 한 방향(원작), 나가는 길은 신전');
assert(linked('ra_san05', '라헬') && !linked('라헬', 'ra_san05'), '라헬에서 성역 2층으로 바로 못 들어감(잠긴 1층 건너뛰기 없음)');
assert(linked('리히타르젠', 'lhz_dun01'), '생체연구소 1층 입구(원작 스크립트)는 두 방향 유지');
assert(!linked('ve_fild03', 'ra_fild12') && !linked('ra_fild12', 've_fild03'), '옛 지름길 베인스 필드 <-> 라헬 필드 없음');
// 베인스 필드·토르 화산(2026-12-12): 라헬 ↔ 베인스 필드 02, 01 ↔ 02·04, 03 ↔ 04·05·토르 화산 1층 ↔ 2층 ↔ 3층, 06 ↔ 베인스 ↔ 07
for (const [a, b] of [['라헬', 've_fild02'], ['ve_fild01', 've_fild02'], ['ve_fild01', 've_fild04'], ['ve_fild03', 've_fild04'], ['ve_fild03', 've_fild05'],
  ['ve_fild03', 'thor_v01'], ['thor_v01', 'thor_v02'], ['thor_v02', 'thor_v03'], ['ve_fild06', '베인스'], ['베인스', 've_fild07']]) {
  assert(linked(a, b) && linked(b, a), `${a} <-> ${b}`);
}
for (const [old, id] of [['베인스 필드', 've_fild03'], ['토르 화산', 'thor_v01']]) assert.strictEqual(api.mapKey(old), id, old);
assert(!api.mapConnections('ve_fild02').some((k) => /aru_gld/.test(k)), '공성 필드 없음');
// ── 옛 지역 6곳(2026-12-31) ──
for (const [old, id] of [['차원 균열', 'moc_fild21'], ['이름없는 섬', 'nameless_n'], ['쿤룬(곤륜)', 'gon_fild01'], ['모스코비아', 'mosk_fild02'],
  ['마누크 필드', 'man_fild01'], ['끝없는 탑(엔드레스타워)', '1@tower']]) assert.strictEqual(api.mapKey(old), id, old);
for (const [a, b] of [['ve_fild07', 'nameless_n'], ['nameless_n', 'abbey01'], ['abbey01', 'abbey02'], ['abbey02', 'abbey03'],
  ['로컬라이징 투어', 'gon_fild01'], ['로컬라이징 투어', 'gon_dun01'], ['gon_dun01', 'gon_dun02'], ['gon_dun02', 'gon_dun03'],
  ['로컬라이징 투어', 'mosk_fild02'], ['mosk_fild02', 'mosk_dun01'], ['mosk_dun01', 'mosk_dun02'], ['mosk_dun02', 'mosk_dun03'],
  ['이세계 캠프(아쉬바쿰)', 'man_fild01'], ['man_fild01', 'man_fild02'], ['man_fild01', 'man_fild03'], ['man_fild01', '말랑도 심해'],
  ['moc_fild20', 'moc_fild21'], ['moc_fild21', 'moc_fild22'], ['알베르타', '1@tower'], ['1@tower', '2@tower'], ['3@tower', '4@tower']]) {
  assert(linked(a, b) && linked(b, a), `${a} <-> ${b}`);
}
assert(!linked('ve_fild03', 'nameless_n'), '이름없는 섬 뱃길은 원작대로 베인스 필드 07');
assert(linked('moc_fild22', '이세계 캠프(아쉬바쿰)') && linked('이세계 캠프(아쉬바쿰)', 'moc_fild20') && !linked('moc_fild20', '이세계 캠프(아쉬바쿰)'),
  '이세계 캠프는 차원 균열을 지나 들어가고 사막으로 나온다');
assert.deepStrictEqual(['abbey02', 'abbey03', 'gon_dun03', 'mosk_dun03', 'man_fild03', 'moc_fild22', '1@tower', '4@tower', '2@nyd'].map((k) => api.getMap(k).hasMvp),
  [282, 283, 396, 290, 538, 339, 399, 555, 350], '보스는 원작 자리에 하나씩');
{
  // 일반 출현에 원작 MVP가 섞이지 않는다(옛 지역은 흑사왕·앨리스 자리에 보스가 일반 출현이었다)
  const mvps = new Set(Object.keys(D('db-mvp-respawn.json')).map(Number));
  pilotIds.forEach((id) => api.getMap(id).monsters.forEach((m) => assert(!mvps.has(m), `${id}: MVP ${m}이 일반 출현`)));
  assert(api.getMap('moc_fild21').monsters.includes(401) && api.getMap('moc_fild22').monsters.includes(401), '모로크 수복 작전 처치 대상');
  // 출현지를 잃는 몬스터가 없게 옮긴 네 종
  const home = (mid) => Object.values(DB.maps).some((m) => (m.monsters || []).includes(mid));
  assert.strictEqual(api.getMap('moc_fild21').hasMvp, 338, '마왕 모로크는 원작 이벤트 자리(차원 균열 1)의 보스');
  assert([336, 337, 401].every((m) => api.getMap('moc_fild22').monsters.includes(m)), '차원 균열 2의 현신 세 형태');
  // 옛 배치로 남은 지역에도 보스가 일반 출현하지 않는다(보스 방은 따로)
  Object.entries(DB.maps).forEach(([k, m]) => m.bossRoom || (m.monsters || []).forEach((x) => assert(DB.monsters[x].hp < 500000, `${k}: ${DB.monsters[x].name}`)));
  [254, 427, 296].forEach((m) => assert(home(m), `${m} 출현지 없음`));
}
// 게페니아(2026-12-12): 게펜 분수 → 1~4층 무작위(원작 스크립트) = 게펜 ↔ 네 층 모두, 층끼리 1↔2·4, 2↔3, 3↔4
for (const [a, b] of [['게펜', 'gefenia01'], ['게펜', 'gefenia02'], ['게펜', 'gefenia03'], ['게펜', 'gefenia04'],
  ['gefenia01', 'gefenia02'], ['gefenia01', 'gefenia04'], ['gefenia02', 'gefenia03'], ['gefenia03', 'gefenia04']]) {
  assert(linked(a, b) && linked(b, a), `${a} <-> ${b}`);
}
assert.strictEqual(api.mapKey('게페니아'), 'gefenia01', '옛 지명 게페니아 -> 1층');
assert(['gefenia01', 'gefenia02', 'gefenia03', 'gefenia04'].every((m) => api.getMap(m).groupLabel === '게페니아'), '네 층이 한 묶음 이름(잠금 단위)');
assert(!['게펜', 'gef_fild07', 'gefenia01'].some((m) => api.mapConnections(m).some((k) => /que_sign/.test(k))), '더 사인 퀘스트 맵 없음');
{
  const locks = html.slice(html.indexOf('const DUNGEON_LOCKS = {'), html.indexOf('};', html.indexOf('const DUNGEON_LOCKS = {')));
  assert(locks.includes('"게페니아"'), '게페니아 잠금은 묶음 이름으로');
  assert(/mapEntryLock\(G\.currentMap, nm, G\.player\)/.test(extractFunction(html, 'window.tryMove = function(nm){')), '이동이 공용 잠금 함수를 쓴다');
  const tm = extractFunction(html, 'function mapEntryLock(fromRef, toRef, player){');
  assert(/groupLock = t\.groupLabel && DUNGEON_LOCKS\[t\.groupLabel\] && !\(c && c\.groupLabel===t\.groupLabel\)/.test(tm), '묶음 잠금: 바깥에서 들어올 때만');
  assert(tm.includes('mapKey(t.groupLabel)'), '묶음 잠금 해금 키 = 옛 지명의 대표 맵(gefenia01)');
}
for (const [old, id] of [['마그마 던전', 'mag_dun01'], ['휘겔 필드', 'hu_fild06'], ['리히타르젠 필드', 'lhz_fild01']]) assert.strictEqual(api.mapKey(old), id, old);
// 아인브로크 필드: 마을 ↔ 04·08, 아인베흐(아인브로크로 접음) ↔ 09, 03·08 ↔ 리히타르젠 필드 02·03
for (const [a, b] of [['아인브로크', 'ein_fild04'], ['아인브로크', 'ein_fild08'], ['아인브로크', 'ein_fild09'], ['ein_fild03', 'lhz_fild02'],
  ['ein_fild08', 'lhz_fild03'], ['ein_fild06', 'yuno_fild07'], ['ein_fild07', 'yuno_fild11'], ['ein_fild07', 'ein_fild10']]) {
  assert(linked(a, b) && linked(b, a), `${a} <-> ${b}`);
}
assert.strictEqual(api.mapKey('아인브로크 필드'), 'ein_fild08');
// 생체연구소: 리히타르젠 ↔ 1층(레켄버 건물 접음) ↔ 2층 ↔ 3층. 큐브 방은 잇지 않음. 입구 잠금은 원작 1층 id로
// 타나토스 타워: 휘겔 필드 ↔ 1층 ↔ … ↔ 6층 ↔ 상층부 방 07~12(계단 접음). 2→3층·6층→계단은 퀘스트 스크립트 워프
for (const [a, b] of [['리히타르젠', 'lhz_dun01'], ['lhz_dun01', 'lhz_dun02'], ['lhz_dun02', 'lhz_dun03'], ['hu_fild01', 'tha_t01'],
  ['tha_t02', 'tha_t03'], ['tha_t07', 'tha_t12']]) {
  assert(linked(a, b) && linked(b, a), `${a} <-> ${b}`);
}
// 원작은 5층부터 내려가는 워프가 없다(날개로 귀환). 날개 없이 갇히지 않게 생성기가 들어온 길을 거꾸로도 잇는다
for (const [a, b] of [['tha_t04', 'tha_t05'], ['tha_t05', 'tha_t06'], ['tha_t06', 'tha_t07']]) assert(linked(a, b) && linked(b, a), `${a} <-> ${b}`);
assert(!api.mapConnections('lhz_dun02').some((k) => /cube/.test(k)), '큐브 방 없음');
for (const [old, id] of [['생체연구소 1층', 'lhz_dun01'], ['생체연구소 3층(위험)', 'lhz_dun03'], ['생체연구소 4층(극악)', 'lhz_dun03'],
  ['타나토스 타워 1층', 'tha_t01'], ['타나토스 타워 상층', 'tha_t07']]) assert.strictEqual(api.mapKey(old), id, old);
// 유페로스(2026-12-31): 유노 필드 07 → 1층 → 2층 → 코어(베스퍼). 네 속성의 베나투·디미크
for (const [a, b] of [['yuno_fild07', 'juperos_01'], ['juperos_01', 'juperos_02'], ['juperos_02', 'jupe_core']]) assert(linked(a, b) && linked(b, a), `${a} <-> ${b}`);
assert.strictEqual(api.getMap('jupe_core').hasMvp, 250);
assert([546, 547, 548, 549, 215].every((m) => api.getMap('jupe_core').monsters.includes(m)) && [542, 543, 544, 545].every((m) => api.getMap('juperos_02').monsters.includes(m)));
assert(!linked('유노', 'kh_dun01'), '킬 하이르 공장은 원작대로 유노 필드 08에서 들어간다');
// ── 옛 지역 5곳(2026-12-31) ──
for (const [old, id] of [['루티에 장난감 공장', 'xmas_dun01'], ['기계인형 던전(킬 하이르)', 'kh_dun01'], ['아마쯔', 'ama_fild01'], ['용지성', 'lou_fild01'],
  ['스플렌디드 필드', 'spl_fild02']]) assert.strictEqual(api.mapKey(old), id, old);
for (const [a, b] of [['알데바란', 'xmas_fild01'], ['xmas_fild01', '루티에'], ['루티에', 'xmas_dun01'], ['xmas_dun01', 'xmas_dun02'],
  ['yuno_fild08', 'kh_dun01'], ['kh_dun01', 'kh_dun02'], ['로컬라이징 투어', 'ama_fild01'], ['로컬라이징 투어', 'ama_dun01'], ['ama_dun02', 'ama_dun03'],
  ['로컬라이징 투어', 'lou_fild01'], ['로컬라이징 투어', 'lou_dun01'], ['lou_dun02', 'lou_dun03'], ['이세계 캠프(아쉬바쿰)', 'spl_fild02'],
  ['spl_fild01', 'spl_fild02'], ['spl_fild02', 'spl_fild03']]) assert(linked(a, b) && linked(b, a), `${a} <-> ${b}`);
assert(!linked('알데바란', '루티에'), '루티에는 원작대로 필드를 지나 간다');
assert.deepStrictEqual(['xmas_fild01', 'xmas_dun02', 'kh_dun02', 'ama_dun03', 'lou_dun03', 'spl_fild03'].map((k) => api.getMap(k).hasMvp), [463, 157, 221, 186, 256, 347]);
{
  // 필드는 세계 지도에 자리를 직접 적어야 보인다(던전 입구만 자동 배치)
  const wm = require('fs').readFileSync(require('path').join(__dirname, '..', 'source', 'world-map.js'), 'utf8');
  pilotIds.filter((id) => api.getMap(id).type === '필드').forEach((id) => assert(wm.includes(`'${id}':[`), `${id} 세계 지도 자리 없음`));
}
// 아유타야(2026-12-31): 항구 → 필드 01 → 02 → 던전 1층 → 2층(타니 아가씨)
for (const [a, b] of [['로컬라이징 투어', 'ayo_fild01'], ['ayo_fild01', 'ayo_fild02'], ['ayo_fild02', 'ayo_dun01'], ['ayo_dun01', 'ayo_dun02']])
  assert(linked(a, b) && linked(b, a), `${a} <-> ${b}`);
assert.strictEqual(api.getMap('ayo_dun02').hasMvp, 541);
assert(api.getMap('ayo_dun02').monsters.includes(369) && api.getMap('ayo_dun01').monsters.includes(427));
[204, 254, 287].forEach((m) => assert(api.getMap('포트말라야').monsters.includes(m), `${m} 임시 출현지`));
for (const [old, id] of [['슈발츠발드 국경', 'yuno_fild01'], ['유노 필드', 'yuno_fild04']]) assert.strictEqual(api.mapKey(old), id, old);
for (const [old, id] of [['게펜 필드', 'gef_fild00'], ['오크 마을', 'gef_fild10'], ['오크 던전 1층', 'orcsdun01'], ['게펜 지하 던전 최하층', 'gef_dun02']]) assert.strictEqual(api.mapKey(old), id, old);

// every map stays reachable from 프론테라 (아무 지역도 끊기지 않음)
const seen = new Set([api.mapKey('프론테라')]), q = [...seen];
while (q.length) { const c = q.shift(); api.mapConnections(c).forEach((n) => { if (!seen.has(n)) { seen.add(n); q.push(n); } }); }
['페이욘 숲 북부', '게펜', '묘르닐 산맥', '이즈루드', 'prt_maze03', 'prt_sewb4', 'prt_fild11', 'pay_fild05', 'pay_fild04', 'iz_dun04', 'pay_dun04', '알베르타',
  'moc_fild16', 'moc_pryd06', 'in_sphinx5', 'anthell02', 'treasure02', 'tur_dun04', 'tur_dun05', 'moc_fild22', 'abbey03', 'gon_dun03', 'mosk_dun03', 'man_fild03', '4@tower', 'xmas_dun02', 'kh_dun02', 'ama_dun03', 'lou_dun03', 'spl_fild01', 'spl_fild03', 'ayo_dun02', 'jupe_core', '이세계 캠프(아쉬바쿰)', '스플렌디드 필드', '말랑도 심해', '엘 디카스테스', '코모도',
  'gef_fild06', 'gef_fild12', 'gef_fild14', 'gef_dun02', 'orcsdun02', '글래스트 헤임 지하수로', '게페니아', 'gefenia03',
  'mjolnir_05', 'mjolnir_11', 'mjo_dun03', '알데바란', '루티에', '유노', 'yuno_fild05', 'yuno_fild10', '휘겔', 'mag_dun02', 'hu_fild03', 'lhz_fild03', 'abyss_03', 'odin_tem03', 'ra_fild10', 'ice_dun03', 'ra_san05', '베인스', 've_fild07', 'thor_v03', 'ein_fild01', 'ein_fild10', '리히타르젠', 'lhz_dun03', 'tha_t12', 'gl_dun02', 'gl_prison1', 'gl_step', 'alde_dun04', 'c_tower4', 'ein_dun02', 'nif_fild01', 'cmd_fild05', 'cmd_fild07', 'beach_dun2', '움발라', 'um_fild01', 'um_dun02']
  .forEach((k) => assert(seen.has(api.mapKey(k)), `프론테라에서 못 감: ${k}`));

// ── Task 3: 가중치 뽑기 · 구역 끄기 ─────────────────────────────────────────────
{
  const c2 = { DB: { maps: { '시험': { monsters: [1, 2], safe: false }, 'w': { monsters: [1, 2, 4, 5], spawnWeights: { 1: 70, 2: 40, 4: 20, 5: 10 }, safe: false } }, monsters: D('db-monsters.json') },
    ZONE_COUNT: 3, _zoneCache: {}, Math: Object.create(Math) };
  vm.createContext(c2);
  vm.runInContext([extractFunction(html, 'function getMap(ref){').replace(/PILOT_LEGACY_MAP\[key\]|MAP_LEGACY_ALIASES\[key\]/g, 'undefined'),
    extractFunction(html, 'function getZones(mapName){'), extractFunction(html, 'function pickSpawnMonster(md, pool){'),
    'this.api={getZones,pickSpawnMonster};'].join('\n'), c2);
  assert.strictEqual(c2.api.getZones('w'), null, '가중치 맵은 레벨순 구역을 쓰지 않음');
  let seed = 7; c2.Math.random = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };
  const n = 10000, cnt = {};
  for (let i = 0; i < n; i++) { const id = c2.api.pickSpawnMonster(c2.DB.maps.w, c2.DB.maps.w.monsters); cnt[id] = (cnt[id] || 0) + 1; }
  for (const [id, w] of Object.entries({ 1: 70, 2: 40, 4: 20, 5: 10 })) assert(Math.abs(cnt[id] / n - w / 140) < 0.02, `${id} ${cnt[id] / n}`);
  const plain = new Set(); for (let i = 0; i < 200; i++) plain.add(c2.api.pickSpawnMonster(c2.DB.maps['시험'], [1, 2]));
  assert.strictEqual(plain.size, 2, '가중치 없는 맵은 기존처럼 목록에서 고름');
  // 두 출현 지점이 모두 이 함수를 쓴다
  assert(extractFunction(html, 'function spawnMonsters(){').includes('pickSpawnMonster('), '일반 출현');
  assert((html.match(/pickSpawnMonster\(/g) || []).length >= 3, '공격적 추가 출현도');
}

// ── Task 4: 옛 지명 이관 ─────────────────────────────────────────────────────────
{
  const c3 = install();
  vm.runInContext([
    "var STAT_KEYS=['str','agi','vit','int','dex','luk']; function totalStatPointsAt(){ return 0; } var SAVE_SCHEMA_VERSION=2;",  // 스탯 이관부는 이 시험 밖
    extractFunction(html, 'function resolveLegacyMapRef(ref){'),
    'function migrateExpTable(){}', extractFunction(html, 'function migrateSave(p){'), extractFunction(html, 'function giveQuestReward(q) {'),
    'this.mig={migrateSave,giveQuestReward};',
  ].join('\n'), c3);
  // legacy_keys_migrate: 옛 지명 세이브 -> 원작 맵 키, 두 번 돌려도 같다
  const old = { savedMap: '프론테라 남쪽 평원', unlockedMaps: { '프론테라 지하수로 1층': true, '게펜': true },
    visitedMaps: { '프론테라 북쪽 평원': true, '프론테라': true }, records: { mapTime: { '미궁 숲': 50, '프론테라 서쪽 평원': 7 } } };
  c3.mig.migrateSave(old);
  const once = JSON.stringify(old);
  c3.mig.migrateSave(old);
  assert.strictEqual(JSON.stringify(old), once, '멱등');
  assert.strictEqual(old.savedMap, 'prt_fild08');
  assert(old.unlockedMaps.prt_sewb1 && old.unlockedMaps['게펜'], JSON.stringify(old.unlockedMaps));
  assert(old.visitedMaps.prt_fild01 && old.visitedMaps['프론테라']);
  assert.strictEqual(old.records.mapTime.prt_maze01, 50);
  assert.strictEqual(old.records.mapTime.prt_fild05, 7);

  // sewer_lock: 토벌대 퀘스트 보상은 지하수로 1층을 원작 맵 키(prt_sewb1)로 연다
  c3.G = { player: { zeny: 0, inventory: {}, unlockedMaps: {} } };
  c3.log = () => {}; c3.notify = () => {}; c3.gainBaseExp = () => {};
  vm.runInContext('this.G=G;', c3);
  c3.mig.giveQuestReward({ reward: {}, unlock: '프론테라 지하수로 1층' });
  assert(c3.G.player.unlockedMaps.prt_sewb1, JSON.stringify(c3.G.player.unlockedMaps));
  const lock = html.slice(html.indexOf('const DUNGEON_LOCKS = {'), html.indexOf('const DUNGEON_LOCKS = {') + 400);
  assert(lock.includes('"prt_sewb1"'), '잠금 표도 원작 맵 키');
  const lockAll = html.slice(html.indexOf('const DUNGEON_LOCKS = {'), html.indexOf('};', html.indexOf('const DUNGEON_LOCKS = {')));
  assert(lockAll.includes('"tur_dun01"') && lockAll.includes('"treasure01"') && !lockAll.includes('"거북섬"') && !lockAll.includes('"침몰선"'), '알베르타 잠금도 원작 맵 키');
  // 거북섬은 더 이상 층 분리 대기 묶음이 아니다: 옛 세이브의 거북섬 해금은 tur_dun01로
  const turtle = { savedMap: '알베르타', unlockedMaps: { '거북섬': true, '침몰선': true } };
  c3.mig.migrateSave(turtle);
  assert(turtle.unlockedMaps.tur_dun01 && turtle.unlockedMaps.treasure01, JSON.stringify(turtle.unlockedMaps));
  // 시작 맵 기본값과 튜토리얼 대사
  assert(!/currentMap:"프론테라 남쪽 평원"|savedMap\|\|"프론테라 남쪽 평원"/.test(html), '기본 시작 맵이 옛 지명');
  assert(!html.includes('프론테라 남쪽 평원의 포링'), '튜토리얼 대사가 옛 지명');
}

// ── 화면 표시: 원작 맵 키(prt_fild08)가 아니라 화면 이름(프론테라 필드 08)을 보여 준다 (브라우저 실측에서 발견) ──
{
  const raw = [
    /\$\('title-map'\)\.textContent=G\.currentMap/,
    /sit-big">\$\{md\.emoji\|\|'🗺'\} \$\{G\.currentMap\}/,
    /<b>\$\{nm\}<\/b>`, md\.entryDesc/,
    /log\(`🗺 \$\{nm\} 이동`/,
    /귀환 지점이 <b>\$\{G\.currentMap\}<\/b>/,
    /\[\$\{G\.currentMap\}\]<\/b>으로 복귀/,
    /바람이 머무는 <b>\$\{G\.currentMap\}<\/b>/,
  ];
  raw.forEach((re) => assert(!re.test(html), `원작 맵 키를 그대로 표시: ${re}`));
  const qg = fs.readFileSync(path.join(__dirname, '..', 'source', 'quest-guide.js'), 'utf8');
  assert(/path\.map\(\s*n\s*=>\s*.*mapLabel/.test(qg) || qg.includes('labelOf('), '퀘스트 안내 경로도 화면 이름');
  const comp = fs.readFileSync(path.join(__dirname, '..', 'source', 'companion.js'), 'utf8');
  assert(comp.includes("typeof getMap === 'function'"), '펫 조언의 지역 조회도 별칭을 따름');
}

console.log('prt-pilot-smoke: OK');
