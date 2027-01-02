'use strict';
// 무기 종류와 한손·양손 구분(원작 SubType·착용 위치): 찰 수 없던 34종, 단검으로 잘못 적힌 4종 (2027-01-01)
const assert = require('assert');
const vm = require('vm');
const { extractFunction, html, items, makeDB, makeEquipmentCompareApi, makePlayer } = require('./_item-effect-harness');
const T = {
  '창1': '헌팅스피어 배틀훅 폴_액스 쟈벨린 궁그닐 롱혼 꼬챙이 스피어 파이크',
  '창2': '핼버드 브류나크 롱기누스의_창 랜스 알슈피스 귀삼 크레센트_사이더 헬파이어 배틀포크 글레이브 파티잔 트라이던트',
  '도끼1': '윈드호크 베체르_액스 오키쉬_액스 워_액스',
  '도끼2': '베테랑_액스 허리케인_퓨리 둠_슬레이어 투핸드액스_C 그레이트액스 기간트_액스 버디슈 하트_브레이커 브라디움_돌망치 버스터 투_핸드_액스 블러드액스 토마호크 길로틴 배틀액스 라이트_엡실론 해머 새버스',
  '지팡이1': '마이트스태프 최면술사의_지팡이 치유의_지팡이 스태프_오브_피어싱 이레이저 릴리즈_오브_위스',
  '지팡이2': '디바인_크로스 스태프_오브_데아 크로노스 스태프_오브_디스트럭션 스태프_오브_소울 위자드리_스태프',
  '활': '드래곤_윙', '채찍': '빙검의_채찍' };
const JOB = { '창': '로드나이트', '도끼': '화이트스미스', '지팡이': '하이위저드', '활': '스나이퍼', '채찍': '집시' };
const DB = makeDB(items), codes = JSON.parse(html.match(/id="db-job-code"[^>]*>([\s\S]*?)<\/script>/)[1]);
DB.jobCode = codes; DB.jobName2Code = Object.fromEntries(Object.entries(codes).map(([c, n]) => [n, c]));
const rows = Object.entries(T).flatMap(([t, s]) => s.split(' ').map(k => [k.replace(/_(?!C)/g, ' '), t]));
function setup(job) { const p = makePlayer(); Object.assign(p, { job, baseLv: 99, equip: {}, inventory: {} }); return { p, api: makeEquipmentCompareApi(DB, { player: p }) }; }

// 1. 실제 장착 함수로 찬다. 양손이면 방패가 가방으로, 한손이면 그대로. 비교 화면도 같은 판정
let hands = 0;
for (const [k, t] of rows) {
  const wt = t.replace(/\d/, ''), two = t.endsWith('2') || wt === '활', v = items[k], can = j => !setup(j).api.resolveEquipSlot(setup(j).p, v).blocked;
  const { p, api } = setup([JOB[wt], ...Object.values(codes)].find(can)); // 그 직업이 못 차는 물건이면 찰 수 있는 직업으로
  assert(v && v.wType === wt, k); if (v.hands) { hands++; assert.strictEqual(v.hands, two ? 2 : 1, k); }
  p.equip['방패'] = '가드'; p.inventory[k] = 1;
  assert.strictEqual(api.getEquipmentComparison(k, v).shieldRemoved || null, two ? '가드' : null, '비교 ' + k);
  api.equipItem(k); assert.strictEqual(p.equip['무기'], k, '장착 ' + k);
  assert.deepStrictEqual([p.equip['방패'], p.inventory['가드']], two ? [undefined, 1] : ['가드', undefined], '방패 ' + k);
  api.calcStats(p); assert.strictEqual(p.weaponType, wt, k);
}
assert.strictEqual(hands, Object.values(items).filter(v => v.hands).length);

// 2. 창 수련이 롱기누스의 창에도 적용되고, 찰 직업이 없는 것은 총·풍마수리검·닌자 단검뿐
const atk = lv => { const { p, api } = setup('로드나이트'); p.equip['무기'] = '롱기누스의 창'; p.skills = { '창 수련': lv }; return api.calcStats(p).mastery.atk; };
assert.strictEqual(atk(10) - atk(0), 40);
const jobs = Object.keys(DB.jobName2Code); assert(jobs.length > 30);
const who = jobs.map(j => setup(j)), none = new Set(Object.values(items).filter(v => v.type === '무기' && who.every(({ p, api }) => api.resolveEquipSlot(p, v).blocked)).map(v => v.wType));
assert.deepStrictEqual([...none].sort(), ['개틀링건', '단검', '라이플', '리볼버', '샷건', '유탄발사기', '풍마수리검']); // 단검은 닌자 전용 4종
// 3. 양손 무기를 든 채 방패를 차면 무기가 가방으로. 한손이면 둘 다. 카타르는 양손
for (const [job, k, two] of [['로드나이트', '+7 롱기누스의 창', 1], ['로드나이트', '궁그닐', 0], ['어쌔신', '쥬르', 1], ['어쌔신', '어새신대거', 0], ['로드나이트', '크레이모어', 1], ['헌터', '보우', 1]]) {
  const { p, api } = setup(job); p.equip['무기'] = k; p.inventory['가드'] = 1;
  const cmp = api.getEquipmentComparison('가드', items['가드']);
  assert.strictEqual(cmp.weaponRemoved, two ? k : null, k); assert.strictEqual(api.renderEquipmentCompareHtml('가드', items['가드']).includes('방패를 차면 양손무기'), !!two);
  assert.strictEqual(p.equip['무기'], k, '비교만으로는 바뀌지 않음');
  api.equipItem('가드');
  assert.deepStrictEqual([p.equip['방패'], p.equip['무기'], p.inventory[k], p.inventory['가드']], two ? ['가드', undefined, 1, undefined] : ['가드', k, undefined, undefined], k);
  // 다시 무기를 차면 방패가 돌아온다: 물건이 늘거나 줄지 않음
  if (two) { api.equipItem(k); assert.deepStrictEqual([p.equip, p.inventory], [{ '무기': k }, { '가드': 1 }], k); }
}

// 4. 함께 낀 옛 저장 자료는 방패만 가방으로. 두 번 불러도 같다
const fn = extractFunction(html, 'function normalizeSave(p){'), from = fn.indexOf('  // 양손 무기와 방패를 함께 낀'), fix = fn.slice(from, fn.indexOf('migrateSkillKeys(p);', from));
const ctx = { DB, parseItem: k => ({ base: items[k.replace(/^\+\d+ /, '')] }) }; vm.createContext(ctx);
vm.runInContext(html.slice(html.indexOf('const TWO_HANDED_WEAPON_TYPES'), html.indexOf('// [P1-C] 슬롯/장착가능')) + 'function load(p){' + fix + '}', ctx);
const old = { equip: { '무기': '쥬르', '방패': '가드' }, inventory: { '가드': 2 } }; ctx.load(old); ctx.load(old);
assert.deepStrictEqual([old.equip, old.inventory, old._shieldReturned], [{ '무기': '쥬르' }, { '가드': 3 }, '가드']);
const one = { equip: { '무기': '궁그닐', '방패': '가드' }, inventory: {} }; ctx.load(one); assert.deepStrictEqual(one.equip, { '무기': '궁그닐', '방패': '가드' });
console.log(`OK - 무기 종류와 한손·양손 ${rows.length}종`);
