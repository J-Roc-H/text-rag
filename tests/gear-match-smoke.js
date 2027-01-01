'use strict';
// 원작 짝을 새로 찾은 장비 43종과, 착용 부위·중복 이름을 바로잡은 장비 (소스 함수를 그대로 실행)
const assert = require('assert'), fs = require('fs'), path = require('path');
const { extractFunction, runCalcStats, makeDB, makePlayer, items } = require('./_item-effect-harness.js');
const root = path.join(__dirname, '..'), read = f => fs.readFileSync(path.join(root, f), 'utf8').replace(/\r\n/g, '\n');
const html = read('source/template.html'), src = read('source/item-effects.js');
const js = id => JSON.parse(html.match(new RegExp(`id="${id}"[^>]*>([\\s\\S]*?)</script>`))[1]);
const G = { battles: [] }, log = () => {};
const F = new Function('Date', 'G', src + '\nreturn {CARD_SPELLS,triggerWeaponCardHit,triggerCardHurt,refineSpell,mobAtk};')({ now: () => 1e6 }, G);
const DB = Object.assign(makeDB(items), { statusEffects: js('db-status'), elementMatrix: js('db-element') });
const mob = o => Object.assign({ name: '표적', race: '인간형', element: '무속성', size: '중형', lv: 50, hp: 1e6, maxHp: 1e6, currentHp: 1e6, atk: 200, str: 0, agi: 0, vit: 0, int: 0, dex: 0, luk: 1, def: 0, softDef: 0, range: 1, distance: 1, statusEffects: {} }, o);
function wear(item, refine, over) {
  const p = Object.assign(makePlayer(), { hp: 1000, maxHp: 5000, sp: 10, maxSp: 500, statusEffects: {}, weaponElement: '무속성' }, over || {});
  p.equip = {}; if (item) p.equip[items[item].type] = (refine ? '+' + refine + ' ' : '') + item;
  return { p, s: runCalcStats(DB, { player: p }) };
}
const ev = (n, k, kind, r) => wear(n, r).s.itemEffects.events[k].filter(e => e.kind === kind).map(e => [e.skill, e.lv, +e.rate.toFixed(4)]);

// 1. 자동 시전과 제련도에 비례하는 확률
assert.deepStrictEqual(ev('인버스 스케어', 'onHit', 'autoSpell'), [['드래곤 피어', 1, 0.03]]);
assert.deepStrictEqual(ev('리치의 해골지팡이', 'onDamaged', 'hurtSpell'), [['와이드 커스', 5, 0.01]]);
assert.deepStrictEqual(ev('리치의 해골지팡이', 'onDamaged', 'hurtSpell', 9), [['와이드 커스', 5, 0.019]]);
assert.deepStrictEqual(ev('스태프 오브 디스트럭션', 'onDamaged', 'hurtSpell'), [['유피텔 썬더', 5, 0]]);
assert.deepStrictEqual(ev('스태프 오브 디스트럭션', 'onDamaged', 'hurtSpell', 7), [['유피텔 썬더', 5, 0.14]]);
{
  const x = wear('스태프 오브 디스트럭션'), t = mob(); let n = 0; DB.skills = { '유피텔 썬더': { effect: () => (n++, { msg: '' }) } };
  F.triggerCardHurt(x.p, x.s, t, DB, log, 10, 'physical', () => 0); assert.strictEqual(n, 0, '제련하지 않으면 나가지 않는다');
  const y = wear('스태프 오브 디스트럭션', 7); F.triggerCardHurt(y.p, y.s, t, DB, log, 10, 'physical', () => 0.139); assert.strictEqual(n, 1);
}
// 2. 헬 저지먼트·와이드 커스·드래곤 피어, 무속성으로 때리는 두 스킬
{
  const { p, s } = wear('나이프', 0, { weaponElement: '성속성' }), base = s.baseAtk + s.weaponAtk, ms = [1, 5, 14, 15].map(d => mob({ distance: d })); G.battles = ms; s.hit = 9999;
  p.statusEffects={...p.statusEffects,maximizePower:{},weaponPerfect:{}}; // 배율 시험은 무기 변동과 크기 페널티를 고정한다.
  F.CARD_SPELLS['헬 저지먼트'](p, s, ms[0], 5, DB, () => 0); assert.deepStrictEqual(ms.map(m => 1e6 - m.currentHp), [base * 5, base * 5, base * 5, 0].map(Math.floor));
  assert.deepStrictEqual(ms.map(m => !!m.statusEffects.curse), [true, true, true, false]);
  for (const [n, lv, pct] of [['헬 저지먼트', 5, 5], ['펄스 스트라이크', 5, 5], ['뱀파이어 기프트', 1, 2]]) {
    const u = mob({ element: '불사속성', elementLv: 1 }), v = mob({ element: '유령속성', elementLv: 1 }); G.battles = [u, v]; F.CARD_SPELLS[n](p, s, u, lv, DB, () => 0);
    const M = DB.elementMatrix[1]['무속성']; assert.strictEqual(1e6 - u.currentHp, Math.floor(Math.floor(base * pct) * M['불사속성'] / 100), n + ' 무기 속성을 따르지 않는다'); assert.strictEqual(1e6 - v.currentHp, Math.floor(Math.floor(base * pct) * M['염속성'] / 100), n);
  }
  const near = mob({ distance: 2 }), far = mob({ distance: 3 }); G.battles = [near, far]; F.CARD_SPELLS['와이드 커스'](p, s, near, 1, DB, () => 0); assert.ok(near.statusEffects.curse && !far.statusEffects.curse); assert.strictEqual(F.mobAtk(near), 150);
  ['stun', 'silence', 'chaos', 'bleeding'].forEach((k, i) => { const m = mob(); G.battles = [m]; let c = 0; F.CARD_SPELLS['드래곤 피어'](p, s, m, 1, DB, () => c++ ? 0 : (i + 0.5) / 4); assert.deepStrictEqual(Object.keys(m.statusEffects).filter(x => m.statusEffects[x]), [k]); });
  const tough = mob({ vit: 100 }); G.battles = [tough]; let c = 0; F.CARD_SPELLS['드래곤 피어'](p, s, tough, 1, DB, () => c++ ? 0 : 0.9); assert.deepStrictEqual(Object.keys(tough.statusEffects), ['chaos'], '출혈·스턴·침묵이 통하지 않으면 다음 상태로');
  const boss = mob({ bossType: '보스형' }); G.battles = [boss]; F.CARD_SPELLS['드래곤 피어'](p, s, boss, 1, DB, () => 0); assert.deepStrictEqual(boss.statusEffects, {});
}
// 3. 종족별 코마: 그 종족만, 보스 제외
{
  const { p, s } = wear('길로틴'), hit = (o, r) => { const m = mob(o); F.triggerWeaponCardHit(p, s, m, DB, log, false, null, () => r); return m.currentHp; };
  assert.strictEqual(hit({}, 0.0029), 1); assert.strictEqual(hit({}, 0.0031), 1e6); assert.strictEqual(hit({ race: '동물' }, 0), 1e6); assert.strictEqual(hit({ bossType: '보스형' }, 0), 1e6);
  const m = mob(); m.currentHp = 0; F.triggerWeaponCardHit(p, s, m, DB, log, false, null, () => 0); assert.strictEqual(m.currentHp, 0, '쓰러진 적을 살리지 않는다');
}
// 4. 나머지 효과
{
  const c = n => wear(n).s.itemEffects.combat;
  assert.deepStrictEqual(wear('연격의 투갑').s.itemEffects.skill.skillDmg, { 육합권: 15, 연환전신장: 15, 맹룡과강: 20 });
  assert.strictEqual(c('소녀의 일기장').mobAtk['본건'], 150);
  assert.ok(wear('지팡이', 0, { int: 90 }).s.matk > wear('나이프', 0, { int: 90 }).s.matk); assert.strictEqual(items['로드'].matkPct, 15);
  assert.strictEqual(wear('루드라의 활').s.itemEffects.skill.grantSkill['큐어'], 1);
}
// 5. 착용 부위와 이름: 옛 세이브의 장비가 사라지지 않고 가방으로 돌아온다
{
  const type = { 리본: '투구_상단', 도끼눈: '투구_중단', '메모라이즈 북': '방패', '도적의 반지': 'Accessory', '저주받은 손': 'Accessory', '라이더 휘장': '걸칠것', 그리브: '신발', '윙 오브 이글': '걸칠것', '피묻은 철구': 'Accessory', '아이언 케인': '투구_하단', 영혼고리: '투구_상단', '천상의 날개': '걸칠것' };
  for (const k in type) assert.strictEqual(items[k].type, type[k], k);
  const load = new Function('DB', 'COMBAT_RECORD_LIMIT', 'VEND_SALES_LOG_LIMIT', 'migrateSkillKeys', 'normalizeBossMode',
    html.slice(html.indexOf('const ITEM_KEY_ALIASES'), html.indexOf('function canonicalItemName')) + 'function migrateMonsterLedger(){} function migrateBossRecords(){}\n' +
    ['function canonicalItemName(', 'function buildEquipKey(', 'function parseItem(', 'function migrateItemKey(', 'function migrateItemLedger(', 'function releaseEtcGear(', 'function refundOverMaxSkills(', 'function normalizeSave('].map(h => extractFunction(html, h)).join('\n') + '\nreturn normalizeSave;')({ items }, 100, 100, () => {}, x => x);
  // 노점에 올려 둔 재고도 새 이름으로 돌려받는다
  const st = load({ inventory: { '동물의 가죽': 1 }, equip: {}, stall: [{ itemId: '짐승의 가죽', quantity: 5 }] });
  assert.strictEqual(st.inventory['동물의 가죽'], 6); assert(!('짐승의 가죽' in st.inventory)); assert.deepStrictEqual(st.stall, []);
  const p = load({ inventory: { 데스노트: 1, '바이슨혼': 2 }, equip: { 갑옷: '+7 Greaves', 투구_상단: '바이슨혼', 신발: '베리언트슈즈', 무기: '+5 디스트럭션로드', 악세1: '들소의 뿔', 걸칠것: '머플러' } });
  assert.deepStrictEqual(p.equip, { 신발: '배리언트 슈즈', 무기: Object.values(p.equip).find(x => /스태프 오브 디스트럭션/.test(x)), 악세1: '들소의 뿔', 걸칠것: '머플러' });
  assert.match(p.equip['무기'], /^\+5 스태프 오브 디스트럭션/); assert.strictEqual(p.inventory['+7 그리브 [1]'], 1); assert.strictEqual(p.inventory['들소의 뿔'], 3); assert.strictEqual(p.inventory['사신의 명부'], 1);
  const once = JSON.stringify(p); assert.strictEqual(JSON.stringify(load(JSON.parse(once))), once, '두 번 불러도 같다');
  // 잡템이 된 앨리스의 앞치마: 끼던 것도 가방으로, 박힌 카드는 빠져나온다. 수량이 맞고 두 번 불러도 같다
  const ap = load({ inventory: { '앨리스의 앞치마': 2, '앨리스의앞치마 [1]': 1, '+4 앨리스의 앞치마 [1] <페코페코>': 2, 알리체의앞치마: 3, '+7 메일 [1] <페코페코>': 1 }, equip: { 갑옷: '+9 앨리스의 앞치마 [1] <반어인>', 무기: '+7 레더 윕 [3] <드레이크>' } });
  assert.deepStrictEqual(ap.equip, { 무기: '+7 로프 [3] <드레이크>' });
  assert.deepStrictEqual(ap.inventory, { '앨리스의 앞치마': 9, '페코페코 카드': 2, '머맨 카드': 1, '+7 메일 [1] <페코페코>': 1 });
  const apOnce = JSON.stringify(ap); assert.strictEqual(JSON.stringify(load(JSON.parse(apOnce))), apOnce);
  const boss = Object.values(JSON.parse(read('source/data/db-monsters.json'))).find(m => m.name === '베르제브브').drops;
  for (const [k, v] of Object.entries({ '부서진 왕관': 90, '배리언트 슈즈': 20, '사신의 명부': 20, '스태프 오브 디스트럭션': 20, '들소의 뿔': 20 })) { assert.strictEqual(boss[k], v); assert.ok(!items[k]._stub, k); }
}
console.log('OK - 새로 짝지은 장비: 자동 시전·제련 확률·종족 코마·속성·착용 부위·이름 이관');
