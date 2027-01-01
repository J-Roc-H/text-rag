'use strict';
// 블랙스미스 제작식·성공률, 파머시 성공률을 원작과 대조한다 (2027-01-01)
const assert = require('assert'), fs = require('fs'), vm = require('vm');
const H = require('./_item-effect-harness'), { html, items } = H;
const read = f => JSON.parse(fs.readFileSync('source/data/' + f, 'utf8'));
const forge = read('db-forge.json'), production = read('db-production.json'), arrowCraft = read('db-arrow-craft.json');
const svc = fs.readFileSync('source/services.js', 'utf8');

// 1. 제작식이 원작 표와 같다
const SKILL = { 94: '철 제조', 95: '강철 제조', 96: '속성석 제조', 98: '단검 제작', 99: '검 제작', 100: '양손검 제작', 101: '도끼 제작', 102: '메이스 제작', 103: '너클 제작', 104: '창 제작' };
const canon = fs.readFileSync('source/reference/rathena-pre-re/produce_forge.txt', 'utf8').split(/\r?\n/).filter(l => /^\d/.test(l)).map(l => l.split(',').map(Number));
const byId = Object.fromEntries(Object.entries(forge).map(([k, v]) => [v.id, [k, v]]));
assert.strictEqual(canon.length, 59); assert.strictEqual(Object.keys(forge).length, 59);
const MAT = { 998: '철', 999: '강철', 984: '오리데오콘', 1002: '철광석', 1003: '석탄', 1001: '별의 가루', 909: '젤로피', 968: '오크용자의 증표' };
for (const [, id, lv, skill, skillLv, ...mats] of canon) {
  const [name, r] = byId[id];
  assert.deepStrictEqual([r.skill, r.skillLv, r.weaponLv], [SKILL[skill], skillLv, lv < 4 ? lv : undefined], name);
  assert.deepStrictEqual(Object.values(r.materials), mats.filter((_, i) => i % 2), name);
  mats.filter((_, i) => !(i % 2)).forEach((m, i) => { if (MAT[m]) assert.strictEqual(Object.keys(r.materials)[i], MAT[m], name); });
  assert(items[name] && Object.keys(r.materials).every(k => items[k]), name);
  if (r.weaponLv) assert.strictEqual(items[name].weaponLv || 1, r.weaponLv, name);
}

// 2. 직접 만든 무기: 소켓 없음, 속성과 별의 조각은 합쳐 셋까지, 목록에는 나오지 않는다
const src = html.slice(html.indexOf('const FORGE_ELEMENTS='), html.indexOf('function loadDB(){'));
const DB = { ...H.makeDB({ ...items }), forge, production, arrowCraft, npcs: read('db-npcs.json'), shops: read('db-shops.json') };
DB.skills = Object.fromEntries(['단검 제작', '검 제작', '철 제조', '강철 제조', '속성석 제조', '파머시'].map(k => [k, { spCost: k === '파머시' ? 5 : 0 }]));
DB.skills['화살 제조'] = { spCost: 10 };
const before = Object.keys(DB.items).length, logs = [];
const a = svc.indexOf('const SVC_HAMMERS='), b = svc.indexOf('// 기존 useSkill은', a); assert(a > 0 && b > a);
const waits = {};
const ctx = { window: {}, DB, G: {}, TUTORIAL_QUESTS: {}, SVC_CRAFT_SKILLS: new Set(Object.keys(DB.skills)), calcStats: () => ctx.stats, stats: { dex: 50, luk: 30, int: 21 },
  skillWait: n => waits[n] || 0, startSkillWait() {}, log: m => logs.push(m), svcSave() {}, updateUI() {}, openModal: (t, h) => { ctx.body = h; }, svcHtml: String, josa: () => '이', document: { getElementById: () => null } };
vm.createContext(ctx); vm.runInContext(src + ';installForgedWeapons(DB);' + svc.slice(a, b) + ';globalThis.setCraft=v=>{svcCraft={...svcCraft,...v}};globalThis.lastCraft=()=>svcCraft.last;', ctx);
assert.strictEqual(Object.keys(DB.items).length, before, '목록이 늘어나면 안 된다');
const M = '홍길동', N = ctx.forgedName;
assert.deepStrictEqual([N('소드', '', 0, M), N('소드', '프레임 하트', 1, M), N('투 핸드 액스', '미스틱 프로즌', 2, M), N('소드', '', 3, M)], ['홍길동의 소드', '무지 강한 홍길동의 파이어 소드', '무지무지 강한 홍길동의 아이스 투 핸드 액스', '무지무지무지 강한 홍길동의 소드']);
let made = 0;
for (const base of Object.keys(forge).filter(k => forge[k].weaponLv)) for (const stone of ['', '프레임 하트', '미스틱 프로즌', '러프 윈드', '그레이트 네이쳐']) for (let star = 0; star <= (stone ? 2 : 3); star++) for (const maker of [M, '나의 의사', '무지 강한 이']) {
  const it = DB.items[N(base, stone, star, maker)]; made++;
  assert(it && it.slots === 0 && it.atk === items[base].atk && it.wType === items[base].wType, base);
  assert.deepStrictEqual([it.element, it.starAtk], [stone ? { '프레임 하트': '화속성', '미스틱 프로즌': '수속성', '러프 윈드': '풍속성', '그레이트 네이쳐': '지속성' }[stone] : items[base].element, star ? [0, 5, 10, 40][star] : undefined], N(base, stone, star, maker));
}
assert.strictEqual(made, 52 * 16 * 3); assert.strictEqual(Object.keys(DB.items).length, before, '찾아본 뒤에도 목록은 그대로다');
assert(!DB.items['무지무지무지 강한 홍길동의 파이어 소드'] && !DB.items['홍길동의 카타르'] && !DB.items['없는 물건'] && !DB.items['매우 강한 소드']);
const wear = w => { const p = H.makePlayer(w), s = H.runCalcStats(DB, { player: p }); return [p.weaponElement, s.weaponAtk]; };
const plain = wear('홍길동의 소드'); assert.strictEqual(plain[1], wear('소드')[1]);
assert.deepStrictEqual(wear('무지무지 강한 홍길동의 아이스 소드'), ['수속성', plain[1] + 10]);
assert.deepStrictEqual(wear('무지무지무지 강한 홍길동의 소드'), [plain[0], plain[1] + 40]);

// 3. 성공률 공식 (직업 40, DEX 50, LUK 30, INT 21 → 기본 1600)
const P = ctx.G.player = { name: M, jobLv: 40, sp: 100, skills: { '단검 제작': 3, '검 제작': 2, '철 제조': 5, '강철 제조': 1, '속성석 제조': 2, '무기 연구': 10, '오리데오콘 연구': 5, '파머시': 10, '러닝 포션': 10 }, inventory: {} };
const odds = (skill, id, o = { stone: '', star: 0 }) => ({ ...ctx.svcCraftOdds(P, ctx.stats, ctx.svcCraftRecipe(skill, id), o) });
assert.deepStrictEqual(odds('단검 제작', '나이프'), { make: 1600 + 4000 + 1500 + 1000, rnd: 100 });
assert.deepStrictEqual(odds('단검 제작', '더크'), { make: 1600 + 2000 + 1500 + 1000, rnd: 100 });
assert.deepStrictEqual(odds('단검 제작', '다마스커스', { stone: '프레임 하트', star: 2 }), { make: 1600 + 1000 + 1500 + 1000 + 500 - 2500 - 3000, rnd: 100 });
P.inventory = { '모루': 1, '오리데오콘 모루': 1, '황금의 모루': 1 }; assert.strictEqual(odds('단검 제작', '나이프').make, 8600, '가장 좋은 모루 하나만');
P.inventory = {};
assert.deepStrictEqual([odds('철 제조', '철').make, odds('강철 제조', '강철').make, odds('속성석 제조', '프레임 하트').make], [1600 + 6500, 1600 + 3500, 1600 + 2000]);
assert.strictEqual(ctx.svcCraftRate(odds('속성석 제조', '별의 조각')), 100);
const ph = name => { const id = Object.keys(production).find(k => production[k].result.item === name); return odds('파머시', id); }, base = 500 + 3000 + 800 + 100 + 500 + 300;
assert.deepStrictEqual(['빨간포션', '하얀포션', '알코올', '염산병', '파란포션', '옐로우 슬림 포션', '화이트 슬림 포션', '코팅약', '레지스트 파이어포션'].map(k => { const o = ph(k); return [o.make - base, o.rnd]; }),
  [[2000, 100], [2000, 100], [1000, 100], [0, 100], [0, 0], [0, -50], [0, -100], [0, -100], [0, 0]]);
assert(Math.abs(ctx.svcCraftRate({ make: 5000, rnd: 100 }) - 55.05) < 1e-9); assert(Math.abs(ctx.svcCraftRate({ make: 5000, rnd: -50 }) - 47.45) < 1e-9);
assert.deepStrictEqual([ctx.svcCraftRate({ make: 12000, rnd: 100 }), ctx.svcCraftRate({ make: -900, rnd: 0 })], [100, 0.01]);
let hit = 0; for (let i = 0; i < 40000; i++) hit += ctx.svcCraftRoll({ make: 5000, rnd: 100 }); assert(Math.abs(hit / 400 - 55.05) < 1.5, '굴림이 표시한 성공률과 다르다');

// 4. 만들기: 재료·망치·속성석·별의 조각을 쓰고, 실패해도 사라진다
ctx.Math = Object.create(Math, {}); const roll = v => vm.runInContext(`Math.random=()=>${v}`, ctx);
P.inventory = { '철': 5, '젤로피': 30, '황금의 망치': 1, '강철의 망치': 1, '프레임 하트': 1, '별의 조각': 3 };
ctx.setCraft({ skill: '단검 제작', id: '나이프', stone: '프레임 하트', star: 3 }); roll(0); ctx.window.serviceCraft('1');
assert.deepStrictEqual({ ...P.inventory }, { '철': 4, '젤로피': 20, '황금의 망치': 1, '별의 조각': 1, '무지무지 강한 홍길동의 파이어 나이프': 1 });
assert(/완성/.test(ctx.lastCraft().title) && ctx.body.includes(ctx.lastCraft().title), '결과가 창에 보여야 한다');
ctx.setCraft({ stone: '', star: 0 }); roll(0.9999); ctx.window.serviceCraft('1');
assert.deepStrictEqual({ ...P.inventory }, { '철': 3, '젤로피': 10, '별의 조각': 1, '무지무지 강한 홍길동의 파이어 나이프': 1 }); assert(/못했습니다/.test(ctx.lastCraft().title));
ctx.window.serviceCraft('1'); assert.strictEqual(P.inventory['철'], 3, '망치가 없으면 만들지 못한다'); assert(ctx.body.includes('강철의 망치') && ctx.body.includes('크리스토퍼'));
P.inventory = { '강철': 99, '철': 99, '오리데오콘 망치': 1 }; ctx.setCraft({ skill: '검 제작', id: '츠루기' }); ctx.window.serviceCraft('1'); assert.strictEqual(P.inventory['강철'], 99, '스킬 레벨 3이 필요하다');
P.inventory = { '철광석': 30, '휴대용 용광로': 12 }; roll(0); ctx.setCraft({ skill: '철 제조', id: '철' }); waits['철 제조'] = 900; ctx.window.serviceCraft('max'); assert.strictEqual(P.inventory['철'], undefined, '대기 중에는 만들지 않는다');
waits['철 제조'] = 0; ctx.window.serviceCraft('max'); assert.deepStrictEqual({ ...P.inventory }, { '철광석': 18, '철': 12 });
ctx.setCraft({ skill: '속성석 제조', id: '별의 조각' }); P.inventory = { '별의 가루': 20, '휴대용 용광로': 2 }; roll(0.9999); ctx.window.serviceCraft('10'); assert.deepStrictEqual({ ...P.inventory }, { '별의 조각': 2 });
const red = Object.keys(production).find(k => production[k].result.item === '빨간포션');
P.inventory = { '빨간허브': 30, '빈포션병': 30, '약사발': 30 }; ctx.setCraft({ skill: '파머시', id: red }); ctx.window.serviceCraft('1'); assert.strictEqual(P.inventory['빨간허브'], 30, '메뉴얼이 있어야 한다');
P.inventory['일반 포션 제조 메뉴얼'] = 1; roll(0); ctx.window.serviceCraft('max'); assert.deepStrictEqual([P.inventory['빨간포션'], P.inventory['빨간허브'], P.inventory['일반 포션 제조 메뉴얼'], P.sp], [20, 10, 1, 0]);
console.log(`OK - 제작 ${canon.length}종 제작식·성공률, 만든 무기 ${made}가지, 파머시 성공률`);
