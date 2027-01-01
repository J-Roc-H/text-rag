'use strict';
// 같은 원작 몬스터 50쌍 통합 (2026-12-31): 짝은 하나뿐이고, 옛 저장의 처치·조우·보스 기록이 합산되어 남는다
const assert = require('assert'), fs = require('fs'), path = require('path'), vm = require('vm');
const { extractFunction, html, items } = require('./_item-effect-harness');
const data = f => JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'source', f), 'utf8').replace(/^\uFEFF/, ''));
const monsters = data('data/db-monsters.json'), ref = data('reference/rathena-pre-re/monster-drops.json'), pilot = data('data/db-prt-pilot.json').maps, maps = data('data/db-maps.json');
const ctx = {}; vm.createContext(ctx);
vm.runInContext(html.slice(html.indexOf('const MONSTER_NAME_ALIASES'), html.indexOf('function migrateMonsterLedger')) + extractFunction(html, 'function migrateMonsterLedger(ledger){')
  + extractFunction(html, 'function migrateBossRecords(d){') + 'this.N=MONSTER_NAME_ALIASES;this.I=MONSTER_ID_ALIASES;', ctx);
const plain = o => JSON.parse(JSON.stringify(o));

// 1. 원작 하나에 게임 몬스터 하나. 예외는 형태가 다른 모로크의 현신(1920)뿐. 이름도 하나씩이다
const by = {};
for (const [g, p] of Object.entries(ref.pairs)) { assert(monsters[g], g); assert.strictEqual(monsters[g].name, p[2]); (by[p[0]] = by[p[0]] || []).push(g); }
assert.deepStrictEqual(Object.keys(by).filter(o => by[o].length > 1), ['1920']);
const names = Object.values(monsters).map(m => m.name); assert.strictEqual(new Set(names).size, names.length);

// 2. 옮길 곳이 실제로 있고, 옛 이름·번호는 남지 않는다. 한 번에 끝난다(연쇄 없음)
assert.strictEqual(Object.keys(ctx.I).length, 52);
for (const [o, to] of Object.entries(ctx.I)) assert(!monsters[o] && monsters[to], `${o}->${to}`);
for (const [o, to] of Object.entries(ctx.N)) assert(!names.includes(o) && names.includes(to) && !ctx.N[to], `${o}->${to}`);
for (const [k, m] of [...Object.entries(maps), ...Object.entries(pilot)]) for (const id of [...(m.monsters || []), ...(m.spawns || []).map(s => s[0]), ...(m.hasMvp ? [m.hasMvp] : [])]) assert(monsters[id], `${k}: ${id}`);

// 3. 처치 기록은 더해지고 두 번 불러도 같다
const k = { '잎사귀 캣': 3, '리프캣': 4, '새비지': 2, '세비지': 5, '페러스': 1, '포링': 9 };
ctx.migrateMonsterLedger(k); ctx.migrateMonsterLedger(k);
assert.deepStrictEqual(k, { '리프캣': 7, '세비지': 7, '레드 페러스': 1, '포링': 9 });

// 카드와 함께 한국 서버 이름으로 바꾼 몬스터 (2027-01-01)
{ const g = { '파밀리어': 2, '미라': 1, '카하오': 4, '카호': 1, '스노우어': 2, '설인': 3, '어쌔신크로스 에레메스(일반)': 1, '어쌔신크로스 에레메스': 6 }; ctx.migrateMonsterLedger(g); ctx.migrateMonsterLedger(g);
  assert.deepStrictEqual(g, { '퍼밀리어': 2, '미이라': 1, '카호': 5, '스노이어': 5, '에레메스 가일': 1, '어쌔신크로스 에레메스': 6 }); }

// 지어스→가이아스, 키키모라→우자스 (2027-01-01)
{ const g = { '지어스': 3, '가이아스': 4, '키키모라': 2 }; ctx.migrateMonsterLedger(g); ctx.migrateMonsterLedger(g); assert.deepStrictEqual(g, { '가이아스': 7, '우자스': 2 });
  for (const n of ['개미 지옥 1층', '개미 지옥 2층']) assert(maps[n].monsters.includes(484), n);
  for (const n of ['포트말라야', '스플렌디드 필드']) assert.strictEqual(maps[n].monsters.filter(x => x === 287).length, 1, n); }

// 4. 보스 기록: 횟수 합산, 처음은 이른 쪽, 마지막·재출현은 늦은 쪽
const d = { 'boss:158': { type: 'boss', id: '158', maps: ['가'], sightings: 2, charges: 1, defeats: 1, firstSeenAt: 10, lastSeenAt: 90, lastDefeatAt: null, respawnAt: 50, priorityPending: false },
  'boss:463': { type: 'boss', id: '463', maps: ['가', '나'], sightings: 1, charges: 0, defeats: 2, firstSeenAt: 20, lastSeenAt: 30, lastDefeatAt: 30, respawnAt: 80, priorityPending: true },
  'boss:453': { type: 'boss', id: '453', maps: [], sightings: 1, charges: 0, defeats: 0, firstSeenAt: 5, lastSeenAt: 5, lastDefeatAt: null, respawnAt: 0, priorityPending: false } };
ctx.migrateBossRecords(d); const once = plain(d); ctx.migrateBossRecords(d); assert.deepStrictEqual(plain(d), once);
assert.deepStrictEqual(once['boss:463'], { type: 'boss', id: '463', maps: ['가', '나'], sightings: 3, charges: 1, defeats: 3, firstSeenAt: 10, lastSeenAt: 90, lastDefeatAt: 30, respawnAt: 80, priorityPending: true });
assert.strictEqual(once['boss:173'].id, '173'); assert.deepStrictEqual(Object.keys(once).sort(), ['boss:173', 'boss:463']);

// 5. 원작 기사단의 앨리스가 돌아왔고, 카드 이름은 몬스터 이름과 띄어쓰기까지 같다
assert(Object.entries(pilot).some(([id, m]) => /^gl_/.test(id) && m.spawns.some(s => String(s[0]) === '296')), '글래스트 헤임 앨리스');
assert(items['타니 아가씨 카드'] && items['타니 아가씨 인형'] && !items['타니아 가씨 카드'] && !items['타니아가씨인형']);
assert('타니 아가씨 카드' in Object.values(monsters).find(m => m.name === '타니 아가씨').drops);
// 타나토스 타워 몬스터는 한국 서버 이름, 원작에 없던 은총받은 자는 어디에도 나오지 않는다 (2027-01-01)
{
  const J = f => JSON.parse(require('fs').readFileSync(require('path').join(__dirname, '..', 'source', 'data', f), 'utf8'));
  const M = J('db-monsters.json'), I = J('db-items.json'), maps = J('db-maps.json'), pilot = J('db-prt-pilot.json'), t12 = (pilot.maps || pilot).tha_t12;
  assert.deepStrictEqual(t12.spawns.map(x => M[x[0]].name).sort(), ['감시하는 자', '신벌의 대행자', '안식을 주는 자', '위로하는 자', '플라즈마(노랑)']);
  const led = { '지키는 자': 2, '신벌의 대행자': 1, '안식을주는자': 3, '미스트리스 오브 셸터': 1, '플라즈마(유령)': 4 }; ctx.migrateMonsterLedger(led); ctx.migrateMonsterLedger(led);
  assert.deepStrictEqual({ ...led }, { '신벌의 대행자': 3, '안식을 주는 자': 4, '플라즈마(노랑)': 4 });
  assert(!M[318] && !Object.values(maps).some(m => (m.monsters || []).includes(318)));
  assert(I['성스러운왕관'] && I['은총받은 자 카드'], '이미 가진 것은 쓸 수 있다');
  for (const m of Object.values(M)) for (const k in m.drops) assert(I[k], m.name + ' ' + k);
}
console.log('monster-merge-smoke OK');
