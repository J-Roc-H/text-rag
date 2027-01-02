'use strict';
// 물리 스킬의 피해 배율이 레벨마다 원작과 같은지: 실제 스킬 코드를 돌려 본다 (2027-01-01)
const assert = require('assert'), fs = require('fs'), { html } = require('./_item-effect-harness');
const src = fs.readFileSync('source/item-effects.js', 'utf8'), ref = JSON.parse(fs.readFileSync('source/reference/rathena-pre-re/skill-ratio.json', 'utf8')).skills;
const DB = { elementMatrix: JSON.parse(html.match(/id="db-element"[^>]*>([\s\S]*?)<\/script>/)[1]), items: { 가드: { def: 3, weight: 30 } } }, G = { battles: [] };
const parse = k => { const m = k.match(/^(?:\+(\d+) )?(.*)$/); return { base: DB.items[m[2]], refine: Number(m[1] || 0) }; };
function make(name) {
  if (name === '베넘 스플래셔') return { effect: new Function('G', 'DB', src + '\nreturn (p, s, t, lv) => splashVenom(p, s, t, lv, DB, () => {});')(G, DB) }; // 피해는 터질 때 난다
  if (name === '오토 카운터') return { effect: new Function('G', 'DB', src + '\nreturn (p, s, t, lv) => counterStrike({ stance: { lv } }, p, s, t, DB, () => {});')(G, DB) }; // 피해는 되받아칠 때 난다
  const at = html.indexOf('"' + name + '":{ rank:'); assert(at >= 0, name);
  for (let e = html.indexOf('}}', at); ; e = html.indexOf('}}', e + 1)) { try { const code = html.slice(html.indexOf('{', at), e + 2); return new Function('G', 'DB', 'log', 'parseItem', 'renderMonsters', 'evaluateMonsterAi', src + '\nreturn ' + code + ';')(G, DB, () => {}, parse, () => {}, ()=>({canMove:true})); } catch (x) { assert(e - at < 4000, name + x); } }
}
function hit(name, lv, { mob = {}, pl = {}, st = {} } = {}) {
  const m = { distance:1, element: '무속성', elementLv: 1, race: '무형', size: '중형', def: 0, softDef: 0, vit: 0, luk: 0, lv: 1, hp: 1e9, currentHp: 1e9, statusEffects: {}, ...mob };
  G.battles = [m];
  make(name).effect({ baseLv: 50, inventory:{}, zeny: 1e6, weaponElement: '무속성', equip: {}, skills: {}, statusEffects: {}, ...pl }, { hit: 9999, baseAtk: 10000, weaponAtk: 0, matk: 10000, dex: 50, itemEffects: null, ...st }, m, lv);
  return Math.round(1e9 - m.currentHp) / 100;
}
for (const [n, [, want]] of Object.entries(ref)) want.forEach((w, i) => assert(Math.abs(hit(n, i + 1) - w) < 0.05, `${n} Lv.${i + 1}: ${hit(n, i + 1)} ≠ ${w}`));
// 기준표에 없는 물리 스킬은 까닭이 있어야 한다
for(const [name,start,step,len] of [['쉴드 체인',500,150,5],['샤프 슈팅',200,50,5],['애로우 발칸',200,100,10]]){
  for(let lv=1;lv<=len;lv++) assert.strictEqual(hit(name,lv,{pl:{equip:{방패:'빈 방패'}}}),start+step*lv,name);
}
const own = { '쉴드 체인':'전승','샤프 슈팅':'전승','애로우 발칸':'전승', 육합권: '몽크', '아수라 패황권': '몽크', 연환전신장: '몽크', 맹룡과강: '몽크', 침투경: '몽크', 탄지신통: '몽크', 진검백파도: '몽크', 발경: '몽크', '애로우 리펠': '원작에 없음', '토마호크 던지기': '장비 전용', 인베넘: '고정 피해', '쉴드 부메랑': '아래', 해머폴: '아래' };
const all = [...html.matchAll(/^ *,?\s*"([^"\n]+)":\s*\{ rank:\d[^\n]*?damageType:"physical"/gm)].map(m => m[1]);
assert.deepStrictEqual(all.filter(n => !ref[n] && !own[n]), []); assert.strictEqual(all.length, Object.keys(ref).length + Object.keys(own).length);
// 조건에 따라 달라지는 배율
assert.strictEqual(hit('소닉 블로우', 10, { pl: { skills: { '소닉 가속': 1 } } }), 880);
assert.deepStrictEqual([1, 2, 3, 4, 5, 9].map(distance => hit('브랜디쉬 스피어', 10, { mob: { distance } })), [562, 562, 525, 450, 300, 300]);
assert.deepStrictEqual([1, 3, 4, 7, 10, 13, 20].map(distance => hit('차지 어택', 1, { mob: { distance } })), [100, 100, 200, 300, 400, 500, 500]);
assert.deepStrictEqual([1, 2].map(distance => hit('매그넘 브레이크', 10, { mob: { distance } })), [300, 200]);
assert.strictEqual(hit('백 스탭', 10, { pl: { weaponType: '활' } }), 400);
assert.strictEqual(hit('베넘 스플래셔', 10, { pl: { skills: { '포이즌 리액트': 10 } } }), 1200);
assert.deepStrictEqual(['소형', '중형', '대형'].map(size => hit('피어스', 10, { mob: { size } })), [200, 400, 600]);
assert.strictEqual(hit('오토 카운터', 5, { mob: { def: 90, softDef: 500 } }), 100, '크리티컬이라 방어력을 무시한다');
assert.strictEqual(hit('그림투스', 5, { pl: { statusEffects: { hiding: { turns: 5 } } } }), 200);
// 쉴드 부메랑: (능력치 ATK + 방패 무게 + 제련×4)에서 방어력을 먼저 빼고 배율을 곱한다
assert.strictEqual(hit('쉴드 부메랑', 5, { st: { baseAtk: 100 }, pl: { equip: { 방패: '+5 가드' } } }) * 100, 375);
assert.strictEqual(hit('쉴드 부메랑', 5, { st: { baseAtk: 100 }, pl: { equip: { 방패: '+5 가드' } }, mob: { def: 50, softDef: 5 } }) * 100, 175);
// 해머폴은 피해가 없고, 자동 사냥은 이미 기절했거나 기절하지 않는 적에게 쓰지 않는다
assert.strictEqual(hit('해머폴', 5), 0);
const idle = new Function(src + '\nreturn debuffIsIdle;')();
assert.strictEqual(idle('해머폴', { statusEffects: { stun: 3 } }, []), true); assert.strictEqual(idle('해머폴', { statusEffects: {} }, []), false);
// 히드라 카드 같은 추가 피해는 물리 스킬에도 걸린다. 원작 IgnoreAtkCard 스킬만 빠진다
const NO_CARD = ['모래 뿌리기', '베넘 스플래셔', '베넘 나이프', '발경'], near = (a, b, m) => assert(Math.abs(a - b) < 0.05, `${m}: ${a} ≠ ${b}`);
const cards = { 종족: { cardRaceAtk: { 무형: 20 } }, 속성: { cardElemAtk: { 무속성: 20 } }, 크기: { cardSizeAtk: { 중형: 20 } } }, orbs = { pl: { sp: 100, statusEffects: { spiritSphere: 5 } } };
for (const n of all.filter(n => n !== '해머폴')) for (const [k, st] of Object.entries(cards)) {
  if (n === '인베넘') { near(hit(n, 1, { st }), 120.15, n); continue; } // 추가 고정 피해 15는 그대로
  const opts=n==='쉴드 체인'?{pl:{equip:{방패:'가드'}}}:orbs;
  near(hit(n, 1, { ...opts, st }), hit(n, 1, opts) * (NO_CARD.includes(n) ? 1 : 1.2), `${n} ${k} 추가 피해`);
}
near(hit('배쉬', 10, { st: { cardAtkPct: 10 } }), 440, '공격력 %');
// 마법에는 마법용(magicRaceAtk)만, 함정·매에는 아무것도 걸리지 않는다
const magic = { itemEffects: { combat: { magicRaceAtk: { 무형: 50 } }, skill: {} } };
for (const n of ['화이어 볼트', '네이팜 비트', '스톰 가스트', '유피텔 썬더', '메테오 스톰']) {
  const base = hit(n, 1); assert(base > 0, n); near(hit(n, 1, { st: cards.종족 }), base, n + ' 물리 카드'); near(hit(n, 1, { st: magic }), base * 1.5, n + ' 마법 카드');
}
for (const n of ['블리츠 비트', '애시드 테러', '데몬스트레이션', '돌 던지기']) { const o = { pl: { int: 50, dex: 50, skills: {} }, st: { int: 50 } }, base = hit(n, 1, o); assert(base > 0, n); assert.strictEqual(hit(n, 1, { ...o, st: { int: 50, ...cards.종족, ...magic } }), base, n); }
assert(hit('배쉬', 1, { st: magic }) === hit('배쉬', 1));
{ const o = { pl: { maxHp: 1e9, hp: 1e9 } }, base = hit('그랜드 크로스', 1, o); near(hit('그랜드 크로스', 1, { ...o, st: cards.종족 }), base, '공격력 몫은 물리 카드를 받지 않는다'); near(hit('그랜드 크로스', 1, { ...o, st: magic }), base * 1.5, '마법 카드는 합친 피해에 걸린다');
  const gc = (lv, x = {}) => hit('그랜드 크로스', lv, { ...o, ...x }) * 100 / 3, A = 10000;
  for (let lv = 1; lv <= 10; lv++) near(gc(lv), 2 * A * (100 + 40 * lv) / 100, '그랜드 크로스 배율 Lv.' + lv);
  near(gc(10, { mob: { def: 50, softDef: 100 } }), (A / 2 - 100 + A) * 5, '공격력 몫만 물리 방어를 뺀다');
  near(gc(10, { mob: { mdef: 50, int: 60, vit: 80 } }), (A + A / 2 - 100) * 5, '마법력 몫만 마법 방어를 뺀다');
  near(gc(10, { mob: { def: 50 }, st: { weaponAtk: 1000, weaponPower: 0, refineBonus: 1000 } }), (A / 2 + 1000 + A) * 5, '제련 보정은 방어 뒤에 더한다');
  near(gc(10, { mob: { def: 50 }, st: { cardDefIgnore: true } }), (A / 2 + A) * 5, '방어 무시 효과는 걸리지 않는다');
  near(gc(10, { mob: { def: 50 }, st: { itemEffects: { combat: { defRatioAttack: true }, skill: {} } } }), (A / 2 + A) * 5, '방어 비례 효과는 걸리지 않는다');
  near(gc(10, { mob: { def: 50 }, st: { itemEffects: { combat: { defIgnoreRacePct: { 무형: 50 } }, skill: {} } } }), (A * 0.75 + A) * 5, '종족별 부분 방어 무시는 걸린다');
  near(gc(10, { mob: { def: 100, softDef: 500 }, st: { matk: 100 } }), 5, '합이 모자라면 1에 배율');
  const rate = DB.elementMatrix[1].성속성.불사속성 / 100; assert(rate > 1); near(gc(10, { mob: { element: '불사속성' } }), 2 * A * 5 * rate * rate, '성속성 상성은 두 번');
  assert.strictEqual(gc(10, { mob: { element: '성속성' } }), Math.floor(2 * A * 5 * Math.max(0, DB.elementMatrix[1].성속성.성속성) / 100)); }
console.log('OK - 물리 스킬 배율', Object.keys(ref).length, '종 원작과 일치');
