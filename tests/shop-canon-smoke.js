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
const asked = [], logs = [];
const ctx = { DB: { items }, G: {}, josa: () => '이', log: m => logs.push(m), updateUI() {}, showInvModal() {}, isBerserk: () => false, normalizeJob: x => x, JOB_NAME2CODE: { 나이트: 'JOB_KNT' }, confirm: m => { asked.push(m); return ctx.yes; }, yes: false };
vm.createContext(ctx);
vm.runInContext(cut('function parseItem(name)', '/** 장비 인스턴스 키') + cut('const JOB_WEAPON_ALLOW', 'const EQUIP_COMPARE_STAT_FIELDS').replace(/\/\/ \[P1-C\] 정본 비교[\s\S]*$/, '').split('// ── 퀘스트 kill/gather')[0], ctx);
const P = (lv, inv, equip) => (ctx.G.player = { job: '나이트', baseLv: lv, inventory: inv, equip: equip || {} });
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

// 4. 공격 속도 물약 세 가지
assert.deepStrictEqual(['집중의 포션', '각성의 포션', '버서크 포션'].map(k => [items[k].type, items[k].effect, items[k].aspdRate, items[k].reqLv || 0, items[k].buy]), [['소모품', 'aspd', 0.1, 0, 800], ['소모품', 'aspd', 0.15, 40, 1500], ['소모품', 'aspd', 0.2, 85, 3000]]);
assert(html.includes("(it.reqLv||0)>p.baseLv") && !html.includes('Lv.40 이상만'));
assert.deepStrictEqual([items['로자리'].slots, items['로자리'].mdef, items['로자리오'].slots, items['로자리오'].reqLv], [0, 5, 1, 90]);
console.log(`OK - 가격·요구 레벨 ${Object.keys(ref.base).length}종, 상점 ${Object.keys(ref.shops).length + 1}곳 판매품 ${sold.size}종`);
