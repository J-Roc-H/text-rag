'use strict';
// 얻을 길이 없던 장비의 원작 입수처 (2027-01-02, rAthena pre-re mob_db·npc 스크립트)
const assert = require('assert'), fs = require('fs'), path = require('path');
const D = (f) => JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'source', 'data', f), 'utf8').replace(/^\uFEFF/, ''));
const items = D('db-items.json'), mons = D('db-monsters.json'), slaves = D('db-slaves.json'), pilot = D('db-prt-pilot.json').maps, maps = D('db-maps.json'), npcs = D('db-npcs.json');
const edges = D('db-map-connections.json').edges;
const spawns = (map, id) => { const m = pilot[map] || maps[map]; return m.mvp === id || m.hasMvp === id || (m.spawns || []).some((s) => s[0] === id); };

// 1. 몬스터가 원작 확률로 떨어뜨리고, 그 몬스터가 원작 지도에 나온다
for (const [item, id, rate, ...where] of [
  ['눈구슬 반지', 349, 0.05, '2@nyd'], ['눈구슬 반지', 564, 0.01, 'nyd_dun01'], ['대행자의 껍질 조각', 350, 20, '2@nyd'], ['생존의 망토', 271, 30, 'ice_boss'],
  ['마력의 서 제1권', 551, 0.2, '4@tower'], ['명궁의 스카프', 550, 0.05, '2@tower', '3@tower'], ['나흐트지거의 불꽃망토', 555, 90, '4@tower'],
  ['리넨 글러브', 556, 0.02, 'arug_dun01'], ['카멜레온 아머', 556, 0.1, 'arug_dun01'], ['칸두라', 558, 0.1, 'arug_dun01'], ['무시카', 557, 0.05, 'arug_dun01'],
  ['라이프링크', 559, 0.01, 'schg_dun01'], ['스킨 오브 벤투스', 336, 0.03, 'moc_fild21', 'moc_fild22'], ['크로스쉴드', 336, 0.15, 'moc_fild22'], ['구마의 성서', 337, 0.2, 'moc_fild21', 'moc_fild22']]) {
  assert(items[item], item);
  assert.strictEqual(mons[id].drops[item], rate, `${mons[id].name} ${item}`);
  for (const w of where) assert(spawns(w, id), `${mons[id].name} @ ${w}`);
}
// 발키리아의 쉴드는 발키리 란드그리스가 부르는 부하가 떨어뜨린다
assert.strictEqual(slaves.s1765.drops['발키리아의 쉴드'], 5);
assert(mons[295].inflict.some((e) => (e.summon || []).includes('s1765')));

// 2. 새 지도는 바깥에서 걸어 들어갈 수 있다
const seen = new Set(['yuno', 'spl_fild01', 've_fild02']), todo = ['spl_fild01', 've_fild02'];
while (todo.length) for (const n of (pilot[todo.pop()] || { warps: [] }).warps) if (!seen.has(n)) { seen.add(n); todo.push(n); }
for (const id of ['arug_dun01', 'nyd_dun01', '1@nyd', '2@nyd']) assert(seen.has(id), id);
assert(pilot.schg_dun01.warps.includes('yuno'));
for (const [a, b] of [['ice_dun03', 'ice_boss'], ['ice_boss', 'ice_dun03']]) assert(edges.some((e) => e.from === a && e.to === b));

// 3. 페이욘의 두 사람이 원작 재료로 만들어 준다
for (const [who, item, zeny] of [['신비로운 여인', '귀마개', 5000], ['손재주 좋은 청년', '천사의 투구', 0]]) {
  const r = npcs[who].exchanges[0]; assert.strictEqual(npcs[who].map, '페이욘'); assert.deepStrictEqual(r.receive, { [item]: 1 }); assert.strictEqual(r.zeny || 0, zeny);
  Object.keys(r.give).concat(item).forEach((k) => assert(items[k], k));
}
assert.deepStrictEqual(npcs['신비로운 여인'].exchanges[0].give, { '저주받은 루비': 1, '부드러운 털': 200, '헤드폰': 1 });
assert.deepStrictEqual(npcs['손재주 좋은 청년'].exchanges[0].give, { '헬름': 1, '천사의 머리띠': 1, '하티의 이빨': 5 });
console.log('OK - 얻을 길이 없던 장비 입수처');
