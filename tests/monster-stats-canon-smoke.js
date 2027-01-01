// 몬스터 능력치·상태이상 짝·맵 배치가 원작 기준표와 같은지 전수 대조한다.
const assert = require('assert'), fs = require('fs'), path = require('path');
const root = path.join(__dirname, '..');
const read = p => JSON.parse(fs.readFileSync(path.join(root, p), 'utf8').replace(/^\uFEFF/, ''));
const mons = read('source/data/db-monsters.json');
const ref = read('source/reference/rathena-pre-re/monster-stats.json');
const pairs = read('source/reference/rathena-pre-re/monster-drops.json').pairs;
const inflict = read('source/reference/rathena-pre-re/mob-status-skills.json').pairs;
const pilot = read('source/data/db-prt-pilot.json').maps;
const respawn = read('source/data/db-mvp-respawn.json');

// 게임 자료에는 고스트 속성이 두 이름으로 적혀 있고 같은 속성으로 읽는다
const norm = v => v === '염속성' ? '유령속성' : v;
const diff = [];
for (const [id, row] of Object.entries(ref.stats)) {
  assert(mons[id], `게임에 없는 몬스터 ${id}`);
  ref.fields.forEach((f, i) => {
    if (norm(mons[id][f]) !== norm(row[i])) diff.push(`${id} ${mons[id].name} ${f}: ${mons[id][f]} ≠ ${row[i]}`);
  });
}
assert.deepStrictEqual(diff, [], '원작과 다른 능력치');
assert(Object.keys(ref.stats).length >= 460);

// 기준표가 없는 것은 원작 형태를 가릴 수 없는 모로크 현신 셋뿐(천사형=1918, 모로크 인카네이션=1920)
assert.deepStrictEqual(Object.keys(pairs).filter(id => !ref.stats[id]).sort(), ['335', '336', '337']);

// 지도에 나오는 몬스터는 모두 종족이 있다(종족 추가 피해·저항이 걸리도록). 지어스=Giearth, 키키모라=Uzhas
const races = '무형 언데드 동물 식물 곤충 어류 악마 인간형 천사 드래곤'.split(' ');
const placed = new Set(Object.values(read('source/data/db-maps.json')).flatMap(m => m.monsters || []).map(x => String(x.id || x)));
for (const m of Object.values(pilot)) m.spawns.forEach(s => placed.add(String(s[0])));
assert.ok(placed.size > 300); assert.deepStrictEqual([...placed].filter(id => mons[id] && !races.includes(mons[id].race)).map(id => mons[id].name), [], '종족이 없거나 낯선 몬스터');
assert.deepStrictEqual(['132', '228', '254', '288', '325', '392'].map(id => mons[id].race), ['악마', '인간형', '동물', '인간형', '무형', '곤충']);
for (const [a, b] of [['132', '484'], ['288', '287']]) assert.deepStrictEqual([ref.stats[a], mons[a].inflict], [ref.stats[b], mons[b].inflict]);

// 상태이상과 능력치가 같은 원작 몬스터를 본다
for (const [id, p] of Object.entries(inflict)) if (pairs[id]) assert.strictEqual(p[0], pairs[id][0], `${mons[id].name} 상태이상 짝`);

// 보스와 일반 몬스터가 뒤바뀌거나 이름이 엇갈렸던 배치
const count = (map, id) => (pilot[map].spawns.find(s => s[0] === id) || [])[1];
assert.strictEqual(pilot.lhz_dun02.mvp, 326);
assert.strictEqual(count('lhz_dun02', 329), 1);
assert.strictEqual(count('lhz_dun02', 326), undefined);
assert.strictEqual(count('lhz_dun03', 329), 42);
assert.strictEqual(respawn['326'].delayMs, 7200000);
assert.strictEqual(respawn['329'], undefined);
assert.strictEqual(count('tha_t05', 320), 2);
assert.strictEqual(count('tha_t06', 319), 2);
// 원작 맵의 보스는 일반 출현에 섞이지 않는다
for (const [k, m] of Object.entries(pilot)) if (m.mvp) assert(!m.spawns.some(s => s[0] === m.mvp), `${k} 보스가 일반 출현에 있음`);
console.log(`monster-stats-canon-smoke: OK (${Object.keys(ref.stats).length}종)`);
