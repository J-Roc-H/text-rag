'use strict';
// 상점 판매품·장비와 소모품 가격·요구 레벨이 원작과 같은지, 요구 레벨 검사가 장착을 막는지 (2027-01-01)
const assert = require('assert'), fs = require('fs'), path = require('path'), vm = require('vm');
const read = f => fs.readFileSync(path.join(__dirname, '..', 'source', f), 'utf8'), data = f => JSON.parse(read(f));
const items = data('data/db-items.json'), npcs = data('data/db-npcs.json'), shops = data('data/db-shops.json'), ref = data('reference/rathena-pre-re/shop-canon.json');
const sold = new Set(Object.values(shops).flat().concat(Object.values(npcs).flatMap(n => n.sells || [])));

// 1. 가격·요구 레벨. 화살통은 화살 500발 + 500z를 합친 값에 산다
for (const [k, [, buy, sell, lv]] of Object.entries(ref.base)) {
  const v = items[k]; assert(v, k);
  const q = v.effect === 'quiver' && ref.keep['화살 상인(페이욘)'].includes(k);
  const want = q ? 500 + v.quiverCount * items[v.quiverItem].buy : buy;
  assert(v.buy === want || (v.type === '소모품' && v.buy === 0 && !sold.has(k)), `구매가 ${k}`); assert.strictEqual(v.sell, sell, `판매가 ${k}`);   // 팔지 않는 소모품의 구매가는 0으로 둔다
  if (v.type !== '소모품') assert.strictEqual(v.reqLv || 0, lv, `요구 레벨 ${k}`);
}
assert(Object.keys(ref.base).length >= 1400);

// 2. 도시별 판매품
for (const [k, l] of Object.entries(ref.shops)) assert.deepStrictEqual(npcs[k].sells, l.concat(ref.keep[k] || []), k);
for (const [k, n] of Object.entries(npcs)) {
  if (n.service !== 'shop') continue;
  assert(n.sells || shops[n.shopId], `판매 목록 없음 ${k}`);
  if (/^(도구점|무기점|방어구점|식료품|잡화) 상인/.test(k)) assert(ref.shops[k] && k.endsWith(`(${n.map})`), k);
}
for (const k of sold) {
  assert(items[k] && items[k].buy > 0, `공짜로 파는 물건 ${k}`);
  assert(Math.floor(items[k].buy * 0.76) >= Math.floor(items[k].sell * 1.24), `되팔면 남는다 ${k}`);
}

// 3. 장착 검사
const html = read('template.html'), cut = (a, b) => { const i = html.indexOf(a), j = html.indexOf(b, i); assert(i > 0 && j > i, a); return html.slice(i, j); };
const codes = JSON.parse(html.match(/id="db-job-code"[^>]*>([\s\S]*?)<\/script>/)[1]);
const asked = [], logs = [];
const ctx = { DB: { items, jobCode: codes }, G: {}, josa: () => '이', log: m => logs.push(m), updateUI() {}, showInvModal() {}, isBerserk: () => false, normalizeJob: x => x, JOB_NAME2CODE: Object.fromEntries(Object.entries(codes).map(([c, n]) => [n, c])), confirm: m => { asked.push(m); return ctx.yes; }, yes: false };
vm.createContext(ctx);
vm.runInContext(cut('function parseItem(name)', '/** 장비 인스턴스 키') + cut('const EQUIP_SLOT_TYPES', 'const EQUIP_COMPARE_STAT_FIELDS').replace(/\/\/ \[P1-C\] 정본 비교[\s\S]*$/, '').split('// ── 퀘스트 kill/gather')[0], ctx);
const P = (lv, inv, equip) => (ctx.G.player = { job: '기사', baseLv: lv, inventory: inv, equip: equip || {} });
let p = P(32, { 크레이모어: 1 }); ctx.equipItem('크레이모어'); assert(!p.equip['무기'] && p.inventory['크레이모어'] === 1 && /요구 레벨 <b>33/.test(logs.pop()));
p = P(33, { 크레이모어: 1 }); ctx.equipItem('크레이모어'); assert.strictEqual(p.equip['무기'], '크레이모어');
p = P(50, { '링 [1] <드롭프스>': 1 }); ctx.equipItem('링 [1] <드롭프스>'); assert(!p.equip['악세1']);
p = P(50, { 로자리: 1 }); ctx.equipItem('로자리'); assert.strictEqual(p.equip['악세1'], '로자리');
// 전부터 차고 있던 장비는 그대로이고, 벗거나 바꿔 낄 때만 한 번 묻는다
p = P(10, { 소드: 1 }, { 무기: '크레이모어' });
ctx.unequipItem('무기'); assert(p.equip['무기'] === '크레이모어' && asked.length === 1);
ctx.equipItem('소드'); assert(p.equip['무기'] === '크레이모어' && p.inventory['소드'] === 1 && asked.length === 2);
ctx.yes = true; ctx.equipItem('소드'); assert(p.equip['무기'] === '소드' && p.inventory['크레이모어'] === 1);
asked.length = 0; ctx.unequipItem('무기'); assert(!asked.length && p.inventory['소드'] === 1);

// 전승 직업 전용: 원작 표와 같고, 전승하지 않았거나 직업이 다르면 못 찬다. 이미 찬 것은 그대로
assert.deepStrictEqual(Object.fromEntries(Object.entries(items).filter(([, v]) => v.upperJobs && v.type !== '소모품').map(([k, v]) => [k, v.upperJobs])), ref.upper);
assert(Object.keys(ref.upper).length === 145 && Object.values(ref.upper).flat().every(c => codes[c] && /하이|로드나이트|팔라딘|프로페서|스나이퍼|클로운|집시|챔피언|어쌔신크로스|스토커|화이트스미스|크리에이터/.test(codes[c])));
const wear = (job, k, lv) => { const q = P(lv || 99, { [k]: 1 }); q.job = job; ctx.equipItem(k); return Object.values(q.equip).includes(k); };
assert.deepStrictEqual(['로그', '스토커', '로드나이트'].map(j => wear(j, '쉐도우 가드')), [false, true, false]); assert(/전승 직업 전용\(스토커\)/.test(logs.join()));
assert.deepStrictEqual(['기사', '로드나이트', '하이위저드', '노비스 하이'].map(j => wear(j, '발키리투구')), [false, true, true, false]);
assert(!wear('로드나이트', '디바인 클로스', 54) && wear('로드나이트', '디바인 클로스', 55));
assert.deepStrictEqual(['바드', '클로운', '집시'].map(j => wear(j, '첼로')), [false, true, false]); assert(wear('집시', '추 채찍'));
// 직업이 정해진 방어구·장신구: 원작 표와 같고, 전승 직업은 전승 전 직업의 조건을 따른다
assert.deepStrictEqual(Object.fromEntries(Object.entries(items).filter(([, v]) => v.jobs && v.type !== '무기').map(([k, v]) => [k, v.jobs])), ref.jobs);
assert(Object.keys(ref.jobs).length > 370 && Object.values(ref.jobs).every(l => l === 'noNovice' || l.every(c => codes[c])));
const can = (k, ...js) => js.map(j => wear(j, k)).join();
assert.strictEqual(can('플레이트', '마법사', '소드맨', '크루세이더', '로드나이트', '하이위저드'), 'false,true,true,true,false');
assert.strictEqual(can('풀 플레이트 아머', '기사', '크루세이더', '팔라딘'), 'false,true,true'); assert.strictEqual(can('풀잎', '노비스', '노비스 하이', '소드맨'), 'false,false,true');
assert.strictEqual(can('초보자용 흉갑', '노비스', '노비스 하이', '소드맨'), 'true,true,false'); assert.strictEqual(can('천사의 투구', '소드맨', '기사', '하이프리스트'), 'false,true,true');
assert.strictEqual(can('활골무', '바드', '집시', '복사'), 'true,true,false'); assert.strictEqual(can('팔목토시', '도둑', '노비스'), 'false,false');
const label = k => ctx.equipJobRule({ job: '노비스' }, items[k]).label;
assert.deepStrictEqual(['플레이트', '풀 플레이트 아머', '풀잎', '천사의 투구', '팔목토시', '코이프', '우든 메일'].map(label), ['소드맨 계열 전용', '크루세이더 전용', '1차 직업 이상', '2차 직업 이상', '이 게임에 없는 직업 전용', '프리스트·어쌔신 전용', '소드맨 계열·상인 계열 전용']);
for (const [k, l] of Object.entries(ref.jobs)) if (l.length) assert(Object.values(codes).some(j => wear(j, k)), `찰 직업이 없다 ${k}`);
// 무기도 종류가 아니라 물건마다: 원작 표와 같고, 조건이 빠진 무기가 없다. 원작에 없는 고유 무기 9종만 예전 그대로
const WJ = { ...ref.weaponJobs, ...ref.ownWeaponJobs }, arms = Object.entries(items).filter(([, v]) => v.type === '무기');
assert.deepStrictEqual(Object.fromEntries(arms.filter(([, v]) => !v.upperJobs).map(([k, v]) => [k, v.jobs])), WJ);
assert(arms.length === 329 && Object.keys(ref.ownWeaponJobs).length === 9 && Object.keys(ref.ownWeaponJobs).every(k => !ref.base[k]) && Object.keys(ref.weaponJobs).every(k => ref.base[k]));
const before = vm.runInContext('JOB_BEFORE_REBIRTH', ctx);
for (const [k, l] of Object.entries(WJ)) for (const [c, j] of Object.entries(codes)) assert.strictEqual(wear(j, k), l === 'all' || (l === 'noNovice' ? (before[c] || c) !== 'JOB_NOV' : l.includes(before[c] || c)), `${j} ${k}`);
for (const [k, l] of Object.entries(ref.upper)) for (const [c, j] of Object.entries(codes)) assert.strictEqual(wear(j, k), l.includes(c), `${j} ${k}`);
assert.strictEqual(can('나이프', '노비스', '마법사', '궁수', '기사', '복사', '몽크'), 'true,true,true,true,false,false');
assert.strictEqual(can('크레이모어', '소드맨', '기사', '크루세이더'), 'false,true,true'); assert.strictEqual(can('골든 메이스', '기사', '프리스트'), 'false,true');
assert.strictEqual(can('헌터보우', '헌터', '스나이퍼', '바드', '댄서'), 'true,true,false,false'); assert.strictEqual(can('바이올린', '바드', '댄서'), 'true,false'); assert.strictEqual(can('메스', '하이위저드', '위저드'), 'true,false');
assert.deepStrictEqual(['나이프', '다마스커스', '무라사메', '소드', '알바레스트', '스타더스트 블레이드'].map(label), ['복사 계열 제외', '1차 직업 이상, 복사 계열 제외', '이 게임에 없는 직업 전용', '소드맨 계열·도둑 계열·상인 계열·노비스 전용', '궁수 계열·도둑·로그 전용', '노비스 전용']);
assert.strictEqual(ctx.equipJobRule({ job: '노비스' }, items['발뭉']), null);
asked.length = 0; ctx.yes = false; p = P(99, {}, { 무기: '골든 메이스' }); ctx.unequipItem('무기'); assert(p.equip['무기'] === '골든 메이스' && asked.length === 1, '이미 찬 무기는 그대로');
ctx.yes = true;

// 시작 장비는 노비스가 다시 찰 수 있는 것만. 무기는 지망별로 전직 뒤 쓰는 것이라 뺀다
for (const m of html.matchAll(/^      equip:(\{"무기".*?\}),/gm)) for (const [s, k] of Object.entries(JSON.parse(m[1]))) if (s !== '무기') assert(wear('노비스', k), `시작 장비 ${k}`);

// 전용 장비마다 실제로 찰 수 있는 직업이 하나는 있다(무기 종류 제한과 겹쳐 막히지 않는다)
for (const [k, l] of Object.entries(ref.upper)) assert(l.some(c => wear(codes[c], k)), `찰 직업이 없다 ${k}`);
ctx.yes = false; asked.length = 0; p = P(99, {}, { 방패: '쉐도우 가드' }); ctx.unequipItem('방패'); assert(p.equip['방패'] && /전승 직업 전용/.test(asked[0]));

// 4. 공격 속도 물약 세 가지
assert.deepStrictEqual(['집중의 포션', '각성의 포션', '버서크 포션'].map(k => [items[k].type, items[k].effect, items[k].aspdRate, items[k].reqLv || 0, items[k].buy]), [['소모품', 'aspd', 0.1, 0, 800], ['소모품', 'aspd', 0.15, 40, 1500], ['소모품', 'aspd', 0.2, 85, 3000]]);
assert(html.includes("(it.reqLv||0)>p.baseLv") && !html.includes('Lv.40 이상만'));
assert.deepStrictEqual([items['로자리'].slots, items['로자리'].mdef, items['로자리오'].slots, items['로자리오'].reqLv], [0, 5, 1, 90]);
console.log(`OK - 가격·요구 레벨 ${Object.keys(ref.base).length}종, 상점 ${Object.keys(ref.shops).length + 1}곳 판매품 ${sold.size}종`);

// 5. 원작 상점 물건 20종 (2027-01-02): 새 물건 18종이 어딘가에서 팔리고, 먹는 것은 원작만큼 회복하며, 조개껍질이 옛 이름 변환에 먹히지 않는다
{ const added = '곡식,식용버섯,돋보기,푸른색 도자기,포링인형,꽃다발,부케,조개껍질,베넘 나이프,턱시도,빈 스크롤,노란 향신료,단맛 소스,담백한 소스,매운맛 소스,빨간 향신료,식용유,냄비,빵,어드밴쳐러 슈츠'.split(',');
  assert.strictEqual(added.length, 20); for (const k of added) assert(sold.has(k), `팔지 않는다 ${k}`);
  assert.deepStrictEqual(['곡식', '빵', '식용버섯'].map(k => [items[k].healMin, items[k].healMax]), [[60, 70], [50, 90], [20, 30]]);
  const al = cut('const ITEM_KEY_ALIASES', '\n});'); for (const k of added) assert(!al.includes(`"${k}": "`), `옛 이름 변환 ${k}`);
  const mobs = Object.values(data('data/db-monsters.json')); assert.deepStrictEqual(mobs.filter(m => m.drops && m.drops['조개껍질']).map(m => [m.name, m.drops['조개껍질'], m.drops['단단한 껍질']]), [['조개', 55, undefined], ['해달', 55, undefined]]); }
