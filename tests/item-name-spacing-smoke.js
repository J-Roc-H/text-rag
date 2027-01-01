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
// 9. 소모품·잡템도 한국 서버 이름(2027-01-01). 가진 개수는 합쳐지고, 「루비」는 원작의 다른 보석과 얽혀 있어 바꾸지 않았다
{ const b = { '사과 주스': 3, '사과 쥬스': 2, Pellet: 4, '펫 인큐베이터': 1, '화염 스크롤 LV5(2)': 1, 루비: 2 }; ctx.migrateItemLedger(b); ctx.migrateItemLedger(b);
  assert.deepStrictEqual(b, { '사과 쥬스': 5, 환약: 4, '휴대용 알 부화기': 1, '파이어 볼 5레벨': 1, 루비: 2 }); assert(items['루비'] && !ctx.A['루비']); }
console.log('item-name-spacing-smoke OK');
