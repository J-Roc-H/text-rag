'use strict';
// 같은 원작 아이템이 두 이름으로 나뉘어 있던 것을 하나로 (2026-12-31)
const assert = require('assert'), fs = require('fs'), path = require('path'), vm = require('vm');
const { extractFunction, html, items } = require('./_item-effect-harness');
const data = f => JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'source', f), 'utf8'));
const mons = Object.values(data('data/db-monsters.json')), equip = data('reference/rathena-pre-re/equip-scripts.json').items, cards = data('reference/rathena-pre-re/card-scripts.json').cards;

const ctx = { DB: { items } }; vm.createContext(ctx);
vm.runInContext([html.slice(html.indexOf('const ITEM_KEY_ALIASES'), html.indexOf('function canonicalItemName')), 'function canonicalItemName(baseName){', 'function buildEquipKey(baseName, slots, cards, refine){', 'function migrateItemKey(key){', 'function migrateItemLedger(ledger, mergeCount=true){']
  .map((x, i) => i ? extractFunction(html, x) : x).join('\n') + ';this.A = ITEM_KEY_ALIASES;', ctx);

// 1. 같은 원작 아이템을 가리키는 이름이 둘 이상 남지 않는다. 로자리(슬롯 없음)·로자리오(슬롯 있음)는 세트가 따로 쓰는 다른 아이템
const dup = (ref, skip) => { const g = {}; for (const [k, r] of Object.entries(ref)) if (items[k]) (g[r.aegis] = g[r.aegis] || []).push(k); return Object.entries(g).filter(([a, ks]) => ks.length > 1 && !skip.includes(a)); };
assert.strictEqual(JSON.stringify(dup(equip, ['Rosary_'])), '[]'); assert.strictEqual(JSON.stringify(dup(cards, [])), '[]');
// 2. 띄어쓰기·[N]만 다른 이름이 없다. 그레이트 네이쳐(속성석)와 그레이트네이쳐(지팡이)는 원작에서도 다른 아이템
const flat = {}; for (const k of Object.keys(items)) { const f = k.replace(/\s|\[\d\]/g, ''); (flat[f] = flat[f] || []).push(k); }
assert.strictEqual(JSON.stringify(Object.values(flat).filter(v => v.length > 1).map(v => v.sort())), JSON.stringify([['그레이트 네이쳐', '그레이트네이쳐']]));
// 3. 이름표: 도착 이름은 실제 아이템이고 연쇄가 없으며, 옛 이름은 DB·드롭 어디에도 없다
for (const [o, d] of Object.entries(ctx.A)) { assert(items[d], o + '→' + d); assert(!ctx.A[d], o + ' 연쇄'); assert(!items[o], o); assert(!mons.some(m => o in m.drops), o); }
for (const m of mons) for (const k of Object.keys(m.drops)) assert(items[k], m.name + ' ' + k);

// 4. 가진 것은 제련·카드까지 그대로 옮겨지고 개수는 합쳐진다. 두 번 불러도 같다
const mig = ctx.migrateItemKey;
for (const [o, d] of [['실크로브 [1]', '실크 로브 [1]'], ['+7 실크로브 [1] <반어인>', '+7 실크 로브 [1] <머맨>'], ['+4 Greaves', '+4 그리브 [1]'], ['모로크_현신1 [1]', '저주받은 손 [1]'], ['투핸드액스', '투핸드액스_C'], ['투핸드소드 [4]', '카타나 [4]'], ['플레이트 아머[1]', '플레이트 [1]'], ['유르[1]', '쥬르 [1]'], ['메인 고슈', '망고슈'], ['독수리의 눈', '도끼눈']]) {
  assert.strictEqual(mig(o), d); assert.strictEqual(mig(mig(o)), d);
}
const bag = { '실크로브 [1]': 2, '실크 로브 [1]': 1, 'Yggdrasil Berry': 3, '이그드라실의 열매': 4 }; ctx.migrateItemLedger(bag);
assert.strictEqual(JSON.stringify(bag), JSON.stringify({ '실크 로브 [1]': 3, '이그드라실의 열매': 7 }));
// 5. 합친 값은 원작과 같다
const like = (k, o) => { for (const x in o) assert.deepStrictEqual(items[k][x], o[x], k + ' ' + x); };
like('실크 로브', { def: 3, mdef: 10, weight: 40, slots: 1 }); like('실버 로브', { def: 4, weight: 70 }); like('코이프', { def: 5, reqLv: 65 }); like('배틀액스', { atk: 80, buy: 5400, weaponLv: 1, slots: 4 });
like('롱기누스의 창', { weight: 250, wType: '창', hands: 2 }); like('양장본', { wType: '책', str: 3, dex: 2 }); like('포츈소드', { atk: 90, perfectFlee: 20 }); like('햇', { def: 2, slots: 1, type: '투구_상단' }); like('조각 케이크', { healMin: 270, healMax: 330 });
assert(items['코르누투스 카드'].target === '갑옷' && items['루드 카드'].target === 'Accessory');
// 6. 500z짜리를 사서 비싸게 되파는 길이 없다: 상점에는 카타나가 있고 투 핸드 소드는 팔지 않는다
const shops = JSON.stringify([data('data/db-npcs.json'), data('data/db-shops.json')]); assert(shops.includes('"카타나"') && !shops.includes('투핸드소드') && !shops.includes('투 핸드 소드'));
// 7. 두 이름이던 원작 장비 10쌍: 적힌 슬롯과 박힌 카드는 그대로 두고 이름만 합친다. 수치는 몬스터가 떨어뜨리는 원작 판
for (const [o, d] of [['+7 팔치온 [4] <드레이크>', '+7 폴쳔 [4] <드레이크>'], ['링포밀 세이버 [3]', '환두태도 [3]'], ['자블린', '쟈벨린'], ['기사란 [3]', '귀삼 [3]'], ['+4 란스', '+4 랜스'], ['천상의로브 [1]', '천상의 날개 [1]'], ['목보호대 [1]', '천상의 날개 [1]'],
  ['바이킹헬름', '오크족 헬름'], ['오크족헬름 [1] <드롭스>', '오크족 헬름 [1] <드롭스>'], ['스카풀라 [1]', '스캐퓰러 [1]'], ['미스터 스마일', '스마일'], ['족쇠', '족쇄']]) { assert.strictEqual(mig(o), d); assert.strictEqual(mig(d), d); }
like('폴쳔', { atk: 39, slots: 4, reqLv: 2 }); like('환두태도', { atk: 100, slots: 3 }); like('쟈벨린', { atk: 28, slots: 4, wType: '창', hands: 1 }); like('귀삼', { atk: 84, slots: 3, wType: '창', hands: 2 }); like('천상의 날개', { def: 3, slots: 1, reqLv: 80 });
like('오크족 헬름', { def: 5, slots: 0 }); like('스캐퓰러', { def: 4, slots: 1 }); like('스마일', { def: 1, type: '투구_중단' }); like('족쇄', { type: '신발', def: 3, weight: 300 });
// 8. 원작에 없던 장비 13종은 원작 장비로, 앨리스의 앞치마는 잡템으로. 원작에 없는 드롭 2건은 뺐고 장비는 남아 있다
for (const [o, d] of Object.entries({ 핸드액스: '액스', '레더 윕': '로프', 스펠북: '북', 다거: '대거', 그레이트소드: '슬레이어', '솔리드 너클': '호라', '월드 오브 미스테리': '북', '6스트링 기타': '만돌린', 슬링샷: '라인',
  '오크 히어로의 투구': '오크 히어로 투구', 오크히어로의투구: '오크 히어로 투구', '천사의 헤어밴드': '천사의 머리띠', '악마의 헤어밴드': '악마의 머리띠', 비단가운: '실크 로브', 알리체의앞치마: '앨리스의 앞치마' })) { assert(!items[o] && items[d], o); assert.strictEqual(mig(o), d); assert.strictEqual(mig(d), d); }
assert.strictEqual(mig('+5 그레이트소드 [2] <드레이크>'), '+5 슬레이어 [2] <드레이크>'); assert.strictEqual(items['앨리스의 앞치마'].type, '잡템');
for (const k of ['오크 로드의 갑옷', '붉은 머리띠']) assert(items[k] && !mons.some(m => k in m.drops), k);
for (const n of Object.values(data('data/db-npcs.json'))) if (n.sells) { assert.strictEqual(new Set(n.sells).size, n.sells.length, n.map); n.sells.forEach(k => assert(items[k], '파는 물건 ' + k)); }
// 9. 한국 서버 이름: 엠펠리움, 타나토스 타워 카드(박힌 카드도)
for (const [o, d] of [['엠페리움', '엠펠리움'], ['지키는 자 카드', '신벌의 대행자 카드'], ['신벌의대행자 카드', '신벌의 대행자 카드'], ['안식을주는자 카드', '안식을 주는 자 카드'], ['+7 메일 [1] <안식을주는자>', '+7 메일 [1] <안식을 주는 자>'], ['클립 [1] <지키는 자>', '클립 [1] <신벌의 대행자>']]) { assert.strictEqual(mig(o), d); assert.strictEqual(mig(d), d); }
console.log('OK - 아이템 이름 합치기', Object.keys(ctx.A).length, '개 이름표');
