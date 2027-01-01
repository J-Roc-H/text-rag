'use strict';
// 화살 제조(원작 create_arrow_db)·쏠 화살 고르기·화살 성능 (2027-01-01)
const assert = require('assert'), fs = require('fs'), vm = require('vm');
const H = require('./_item-effect-harness'), { html, items, extractFunction } = H;
const craft = JSON.parse(fs.readFileSync('source/data/db-arrow-craft.json', 'utf8')), yml = fs.readFileSync('source/reference/rathena-pre-re/create_arrow_db.yml', 'utf8');

// 1. 원작 표와 같다. 게임에 없는 재료 2종과 슬롯 없는 장비판 2종만 빠진다
const aegis = Object.fromEntries(Object.entries(items).filter(([, v]) => v.ammo).map(([k, v]) => [v._aegis, k]));
const MISS = ['Wooden_Mail', 'Silver_Robe', 'Tail_Of_Steel_Scorpion', "Lucifer's_Lament"];
const canon = yml.slice(yml.indexOf('\nBody:')).split(/\n  - Source: /).slice(1).map(s => [s.split(/\r?\n/)[0].trim(), [...s.matchAll(/Item: (\S+)\s+Amount: (\d+)/g)].map(m => [aegis[m[1]], +m[2]])]);
assert.strictEqual(canon.length, 136); assert(MISS.every(m => canon.some(c => c[0] === m)));
const norm = l => l.map(x => JSON.stringify(x.slice().sort())).sort();
assert.deepStrictEqual(norm(Object.values(craft).map(Object.entries)), norm(canon.filter(c => !MISS.includes(c[0])).map(c => c[1])));
for (const [k, v] of Object.entries(craft)) assert(items[k] && Object.keys(v).every(a => items[a] && items[a].ammo), k);
assert.deepStrictEqual([craft['젤로피'], craft['프레임 하트'], craft['오크의 송곳니']], [{ 화살: 4 }, { 불화살: 1800, '사일런스 애로우': 5 }, { '철 화살': 30, '강철의 화살': 5, '암석 화살': 10 }]);

// 2. 만들기: 재료 1개와 SP 10, 실패 없음, SP가 모자라면 그만큼만
const svc = fs.readFileSync('source/services.js', 'utf8'), a = svc.indexOf('const SVC_HAMMERS='), b = svc.indexOf('// 기존 useSkill은', a); assert(a > 0 && b > a);
const ctx = { window: {}, DB: { items, arrowCraft: craft, skills: { '화살 제조': { spCost: 10 } } }, G: {}, TUTORIAL_QUESTS: {}, FORGE_ELEMENTS: {}, SVC_CRAFT_SKILLS: new Set(['화살 제조']), calcStats: () => ({ dex: 1, luk: 1, int: 1 }), skillWait: () => 0, startSkillWait() {}, log() {}, svcSave() {}, updateUI() {}, openModal: (t, h) => { ctx.body = h; }, josa: () => '을', document: { getElementById: () => null }, svcHtml: String };
vm.createContext(ctx); vm.runInContext(svc.slice(a, b), ctx);
const P = ctx.G.player = { sp: 35, skills: { '화살 제조': 1 }, inventory: { 젤로피: 9, 포도: 1, '오크의 송곳니': 1 } };
const make = (id, n) => { ctx.window.svcCraftOpen(id, '화살 제조'); ctx.window.serviceCraft(n); };
ctx.svcShowCraftHub('화살 제조'); assert(ctx.body.includes('젤로피') && ctx.body.includes('화살 4개') && !ctx.body.includes('포도'));
ctx.window.svcCraftOpen('젤로피', '화살 제조'); assert(ctx.body.includes('최대 3회'));
make('젤로피', 'max'); assert.deepStrictEqual([P.sp, P.inventory['젤로피'], P.inventory['화살']], [5, 6, 12]);
make('젤로피', '1'); assert.deepStrictEqual([P.sp, P.inventory['젤로피']], [5, 6]);
P.sp = 10; make('오크의 송곳니', '1');
assert.deepStrictEqual([P.inventory['오크의 송곳니'], P.inventory['철 화살'], P.inventory['강철의 화살'], P.inventory['암석 화살']], [undefined, 30, 5, 10]);
P.skills = {}; P.sp = 99; make('젤로피', '1'); assert.strictEqual(P.inventory['젤로피'], 6, '배우지 않으면 못 만든다');

// 3. 장전한 화살을 쏜다. 고르지 않으면 예전처럼 첫 화살, 떨어지면 다음 화살
const DB = H.makeDB(items), st = (arrow, inv) => { const p = H.makePlayer('보우'); p.inventory = inv; p.arrow = arrow; const s = H.runCalcStats(DB, { player: p }); return { p, s }; };
const inv = { '화살': 5, '불화살': 5, '날카로운 화살': 5, '성스러운 화살': 5 }, base = st(undefined, inv);
assert.notStrictEqual(base.p.weaponElement, '화속성'); const fire = st('불화살', inv); assert.strictEqual(fire.p.weaponElement, '화속성'); assert.strictEqual(fire.s.weaponAtk - base.s.weaponAtk, 5);
assert.strictEqual(st('날카로운 화살', inv).s.crit - base.s.crit, 20); assert.strictEqual(st('성스러운 화살', inv).s.cardRaceAtk['악마'], 5); assert(!(base.s.cardRaceAtk || {})['악마']);
assert.strictEqual(st('불화살', { '화살': 5 }).s.weaponAtk, base.s.weaponAtk);
const logs = [], c2 = { DB, G: {}, log: m => logs.push(m), updateUI() {}, Object };
vm.createContext(c2); vm.runInContext([extractFunction(fs.readFileSync('source/item-effects.js', 'utf8'), 'function currentArrow(p, DB) {'), extractFunction(html, 'function spendArrow(p){'), extractFunction(html, 'function loadArrow(n){')].join('\n'), c2);
const q = c2.G.player = { inventory: { '화살': 2, '슬립 애로우': 1 } };
assert.strictEqual(c2.loadArrow('불화살'), false); assert(c2.loadArrow('슬립 애로우')); assert.strictEqual(q.inventory['슬립 애로우'], 1, '장전으로는 줄지 않는다');
c2.spendArrow(q); assert.deepStrictEqual({ ...q.inventory }, { '화살': 2 }); assert(/이제 <b>화살/.test(logs.join())); c2.spendArrow(q); c2.spendArrow(q); c2.spendArrow(q); assert.deepStrictEqual({ ...q.inventory }, {});
assert(/function useItem\(n,auto=false\)\{\s+if\(DB\.items\[n\]&&DB\.items\[n\]\.ammo\) return auto\?false:loadArrow\(n\);/.test(html)); assert(!/\(let _an in/.test(html), '첫 화살 찾기가 따로 남아 있다');

// 4. 원작 화살 성능
assert.deepStrictEqual(['오리데오콘 화살', '날카로운 화살', '불화살', '성스러운 화살', '스턴 애로우', '파마의 화살'].map(k => items[k].atk), [50, 10, 30, 50, 1, 50]);
assert.deepStrictEqual(['독화살', '슬립 애로우', '스턴 애로우', '프리징 애로우'].map(k => items[k].hitEffect.chance), [0.2, 0.2, 0.1, 0.1]);
console.log(`OK - 화살 제조 ${Object.keys(craft).length}종, 장전, 화살 성능`);
