'use strict';
// 아이템 이름 띄어쓰기 통일 (2026-12-31, 사용자 확정): 이름을 설명과 같이 띄어 쓰고, 가진 물건은 새 이름으로 옮긴다
const assert = require('assert'), fs = require('fs'), path = require('path'), vm = require('vm');
const { extractFunction, html, items } = require('./_item-effect-harness');
const data = f => JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'source', 'data', f), 'utf8').replace(/^\uFEFF/, ''));
const ctx = { DB: { items } }; vm.createContext(ctx);
vm.runInContext([html.slice(html.indexOf('const ITEM_KEY_ALIASES'), html.indexOf('function canonicalItemName')), ...['function canonicalItemName(baseName){', 'function buildEquipKey(baseName, slots, cards, refine){',
  'function migrateItemKey(key){', 'function migrateItemLedger(ledger, mergeCount=true){'].map(h => extractFunction(html, h)), 'this.A = ITEM_KEY_ALIASES;'].join('\n'), ctx);
const bare = s => s.replace(/\s/g, ''), mig = k => ctx.migrateItemKey(k);

// 1. 이름표: 옮길 곳이 있고, 옛 이름은 남지 않으며, 한 번에 끝난다
const spaced = Object.entries(ctx.A).filter(([o, n]) => !/\s/.test(o) && o !== n && bare(o) === bare(n));
assert(spaced.length >= 350, String(spaced.length));
for (const [o, n] of Object.entries(ctx.A)) { assert(items[n], `${o} -> ${n}`); assert(!items[o], o); assert(!ctx.A[n], `연쇄 ${o} -> ${n}`); }

// 2. 이름과 설명 첫머리가 띄어쓰기만 다른 아이템이 없다. 띄어쓰기만 다른 두 이름도 이번 대상에는 없다
for (const [k, v] of Object.entries(items)) { const h = String(v.desc || '').split(/[./]/)[0].trim(); assert(!(h !== k && bare(h) === bare(k)), `${k} ↔ ${h}`); }
for (const c of ['팬저 고블린 카드', '캣 오 나인 테일 카드', '스프링 래빗 카드']) assert(items[c] && Object.values(data('db-monsters.json')).some(m => m.name + ' 카드' === c), c);

// 3. 상자 이름은 사용자가 정한 대로
assert.deepStrictEqual(['오래된보라상자', '오래된파란상자', '오래된빨간상자'].map(mig), ['오래된 보라색 상자', '오래된 파란 상자', '오래된 빨간 상자']);

// 4. 가방 합산, 장비·박힌 카드 이관. 두 번 불러도 같다
const bag = { '오래된보라상자': 2, '오래된 보라색 상자': 3, '+7 발키리의갑옷 [1] <스프링래빗>': 1 }; ctx.migrateItemLedger(bag); ctx.migrateItemLedger(bag);
assert.deepStrictEqual(bag, { '오래된 보라색 상자': 5, '+7 발키리의 갑옷 [1] <스프링 래빗>': 1 });

// 5. 드롭·세트·상점·코드가 옛 이름을 부르지 않는다
const old = new Set(spaced.map(x => x[0]));
for (const m of Object.values(data('db-monsters.json'))) for (const k of Object.keys(m.drops)) assert(items[k] && !old.has(k), `${m.name} ${k}`);
const code = html.slice(0, html.indexOf('const ITEM_KEY_ALIASES')) + html.slice(html.indexOf('function canonicalItemName'));
for (const m of code.matchAll(/["'`]([^"'`\n]{2,20})["'`]/g)) assert(!old.has(m[1]), `코드의 옛 이름 ${m[1]}`);
for (const f of ['db-combos.json', 'db-shops.json', 'db-npcs.json', 'db-production.json']) for (const m of JSON.stringify(data(f)).matchAll(/"([^"]{2,20})"/g)) assert(!old.has(m[1]), `${f} ${m[1]}`);
// 6. 한국 서버 이름으로 바꾼 장비(원작 번호로 대조). 대괄호·부등호가 든 이름은 슬롯·카드 표기로 읽혀 장비가 깨지므로 쓰지 않는다
vm.runInContext(extractFunction(html, 'function parseItem(name) {'), ctx);
for (const k of Object.keys(items)) assert(!/[\[\]<>]/.test(k), k);
for (const [o, n] of Object.entries({ 불의갑옷: '루시우스의 화산의 격렬함', 프리스트의모자: '빨간 날개 모자', 크리거슈트1: '글로리어스 슈트', '파괴의 지팡이': '스태프 오브 디스트럭션', 나간: '네이건', 게이트키퍼DD: '게이트 키퍼-DD', RWC우승자전용: 'RWC여신상(우승자)' })) {
  assert.strictEqual(mig(o), n); const x = ctx.parseItem(mig(`+7 ${o} [1] <스프링래빗>`)); assert(x.base && x.refine === 7 && x.baseName === n && x.cards[0] === '스프링 래빗', o);
}
// 7. 무기 종류와 이름이 같던 도끼·책·채찍: 아이템 이름만 바뀌고 무기 종류는 그대로다
for (const [o, n, w] of [['도끼', '액스', '도끼'], ['책', '북', '책'], ['채찍', '라인', '채찍']]) { assert.strictEqual(mig(`+4 ${o} [3]`), `+4 ${n} [3]`); assert.strictEqual(items[n].wType, w); }
// 8. 「투핸드소드」「투핸드액스」는 옛 세이브에서 다른 무기의 이름이라 새 이름으로 쓰지 않는다
assert(items['투 핸드 소드'] && items['투 핸드 액스'] && mig('투핸드소드') === '카타나' && mig('투핸드액스') === '투핸드액스_C');
// 9. 소모품·잡템도 한국 서버 이름(2027-01-01). 가진 개수는 합쳐지고, 가진 「루비」는 그대로 루비다
{ const b = { '사과 주스': 3, '사과 쥬스': 2, Pellet: 4, '펫 인큐베이터': 1, '화염 스크롤 LV5(2)': 1, 루비: 2 }; ctx.migrateItemLedger(b); ctx.migrateItemLedger(b);
  assert.deepStrictEqual(b, { '사과 쥬스': 5, 환약: 4, '휴대용 알 부화기': 1, '파이어 볼 5레벨': 1, 루비: 2 }); assert(items['루비'] && !ctx.A['루비']); }
// 10. 루비(723) · 저주받은 루비(724) · 사드오닉스(725)는 서로 다른 보석이고, 드롭도 원작 번호대로 나뉜다
{ const ref = data('../reference/rathena-pre-re/monster-drops.json').drops, mons = data('db-monsters.json'), want = { 루비: 'Cardinal_Jewel', '저주받은 루비': 'Cardinal_Jewel_', 사드오닉스: 'Red_Jewel' };
  for (const [k, aegis] of Object.entries(want)) { assert(items[k] && !ctx.A[k], k); const own = Object.keys(mons).filter(i => k in mons[i].drops);
    assert(own.length, k); for (const i of own) assert.strictEqual(ref[i][k][0], aegis, mons[i].name + ' ' + k); }
  assert.deepStrictEqual([items['루비'].sell, items['사드오닉스'].sell, items['저주받은 루비'].sell], [3000, 3000, 300]); }
// 11. 카드도 한국 서버 이름(2027-01-01). 가진 카드와 장비에 박힌 카드가 함께 바뀐다
for (const [o, c] of Object.entries({ 드롭스: '드롭프스', 파밀리어: '퍼밀리어', 미라: '미이라', 매그놀리아: '백련옥', 카하오: '카호', 히밤: '타락한 대신관', '스나이퍼 세실': '스나이퍼', '어쌔신크로스 에레메스': '에레메스 가일', '하이위자드 카트린느': '하이위자드', '하이위자드 카트린느(일반)': '카트린느 케이론', '적색 노버스': '레드 노버스' })) {
  assert(!items[o + ' 카드'] && items[c + ' 카드'].type === '카드', c); assert.strictEqual(ctx.migrateItemKey(o + ' 카드'), c + ' 카드');
  const k = `+7 나이프 [3] <${c}, 드레이크>`; assert.strictEqual(ctx.migrateItemKey(`+7 나이프 [3] <${o}, 드레이크>`), k); assert.strictEqual(ctx.migrateItemKey(k), k); }
// 12. 같은 원작 아이템이 두 이름이던 16쌍은 하나로(2027-01-01). 개수는 더해지고, 두 번 불러도 같다
{ const pair = { '어둠의 결정체': ['Crystal of Darkness', '어둠의결정체'], '끈적끈적한 독': ['끈적한 독', '끈적끈적한독'], '끈적끈적한 액체': ['끈적한 점액', '끈적끈적한액체'], '나무 조각': ['나무토막'], 집게발: ['니퍼'],
    '독 송곳니': ['독니', '독송곳니'], '드래곤의 꼬리': ['드래곤 트레인', '드래곤의꼬리'], '사마귀의 팔': ['맨티스의 다리'], '죽은자의 유품': ['메멘토', '죽은 자의 유품'], '벌의 뒷침': ['벌침', '벌의뒷침'], 성냥: ['성냥개비'],
    뼈조각: ['스켈레톤의 뼈'], '오리데오콘 망치': ['오리데콘 해머'], '제노크의 이빨': ['이빨'], '동물의 가죽': ['짐승의 가죽', '동물의가죽'], '불타는 심장': ['타오르는 마음', '불타는심장'] };
  assert.strictEqual(Object.keys(pair).length, 16);
  for (const [n, olds] of Object.entries(pair)) { const b = { [n]: 1 }; olds.forEach((o, i) => { b[o] = i + 2; }); const sum = Object.values(b).reduce((x, y) => x + y);
    ctx.migrateItemLedger(b); ctx.migrateItemLedger(b); assert.deepStrictEqual(b, { [n]: sum }, n); } }
// 13. 한국 서버에서도 이름이 같은 다른 아이템은 합치지 않고 (잡템)을 붙여 나눈다
{ const mons = Object.values(data('db-monsters.json')), drop = (m, k) => mons.find(x => x.name === m).drops[k];
  for (const [junk, other, t] of [['보물상자(잡템)', '보물상자', '소모품'], ['회중시계(잡템)', '회중시계', 'Accessory'], ['빨간 머플러(잡템)', '붉은색 머플러', '펫장신구']]) { assert.strictEqual(items[junk].type, '잡템'); assert.strictEqual(items[other].type, t, other); }
  assert(drop('레이브올마이', '회중시계') && drop('키엘-D-01', '회중시계(잡템)') && drop('디스가이즈', '빨간 머플러(잡템)') && drop('아놀리안', '붉은색 머플러'));
  assert(items['픽키 카드'] && items['픽키(알) 카드']); }
console.log('item-name-spacing-smoke OK');
