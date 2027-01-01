'use strict';
// 스킬이 거는 상태이상의 기본 확률과 사용 조건이 원작(rAthena pre-re)과 같은지 (2027-01-01)
const assert = require('assert'), fs = require('fs'), { html } = require('./_item-effect-harness');
const src = fs.readFileSync('source/item-effects.js', 'utf8');
const DB = { elementMatrix: JSON.parse(html.match(/id="db-element"[^>]*>([\s\S]*?)<\/script>/)[1]), items: {}, skills: {} }, G = { battles: [], cooldowns: {}, combatTick: 7 };
const F = new Function('G', 'DB', 'log', 'parseItem', 'renderMonsters', 'evaluateMonsterAi', src + '\nreturn { combatSkillBlock, hiddenStrike, make: code => eval("(" + code + ")") };')(G, DB, () => {}, () => null, () => {}, () => ({ canMove: true }));
function make(name) {
  const at = html.indexOf('"' + name + '":{ rank:'); assert(at >= 0, name);
  for (let e = html.indexOf('}}', at); ; e = html.indexOf('}}', e + 1)) { try { return F.make(html.slice(html.indexOf('{', at), e + 2)); } catch (err) { if (!(err instanceof SyntaxError)) throw err; } }
}
const mob = o => ({ distance: 1, name: '적', element: '무속성', elementLv: 1, race: '무형', size: '중형', def: 0, softDef: 0, vit: 0, int: 0, luk: 0, agi: 0, lv: 50, maxHp: 1e9, currentHp: 1e9, statusEffects: {}, ...o });
const real = Math.random;
function cast(name, lv, r, o = {}, pl = {}) {
  const m = mob(o); G.battles = [m]; Math.random = () => r;
  try { make(name).effect({ baseLv: 50, hp: 1000, maxHp: 1000, sp: 999, inventory: {}, weaponElement: '무속성', equip: {}, skills: { 급소치기: 1 }, statusEffects: {}, ...pl }, { hit: 9999, baseAtk: 100, weaponAtk: 0, matk: 100, dex: 50, luk: 0, itemEffects: null }, m, lv); } finally { Math.random = real; }
  return m.statusEffects;
}
// [스킬, 상태, 레벨 → 확률 %, 최대 레벨]
for (const [name, key, rate, max, o, pl] of [
  ['홀리 크로스', 'blind', l => 3 * l, 10], ['로드 오브 버밀리온', 'blind', l => 4 * l, 10], ['프로스트 다이버', 'freeze', l => Math.min(35 + 3 * l, 60 + l), 10],
  ['스톤 커스', 'stoneWait', l => 20 + 4 * l, 10], ['배쉬', 'stun', l => l > 5 ? 5 * (l - 5) : 0, 10], ['배쉬', 'stun', l => l > 5 ? 9 * (l - 5) : 0, 10, { lv: 90 }, { baseLv: 90 }],
  ['랜드 마인', 'stun', () => 10, 5], ['샌드맨', 'sleep', l => 40 + 10 * l, 5], ['썰렁한 농담', 'freeze', l => 15 + 5 * l, 5], ['비명지르기', 'stun', l => 25 + 5 * l, 5],
  ['모래 뿌리기', 'blind', () => 20, 1], ['돌 던지기', 'stun', () => 3, 1], ['소닉 블로우', 'stun', l => 10 + 2 * l, 10], ['인베넘', 'poison', l => 10 + 4 * l, 10],
  ['기습', 'stun', l => 10 + 3 * l, 5, {}, { statusEffects: { hiding: {} } }], ['쉴드 차지', 'stun', l => 15 + 5 * l, 5], ['메테오 스톰', 'stun', l => 3 * l, 10], ['애시드 테러', 'bleeding', l => 3 * l, 5]
]) for (let lv = 1; lv <= max; lv++) {
  const p = rate(lv) / 100;
  if (p) assert.ok(cast(name, lv, p - 0.001, o, pl)[key], `${name} Lv.${lv} ${p} 미만이면 걸린다`);
  if (p < 1) assert.ok(!cast(name, lv, p + 0.001, o, pl)[key], `${name} Lv.${lv} ${p} 초과면 안 걸린다`);
}
for (const [name, key, secs] of [['프리징 트랩', 'freeze', 15], ['플래셔', 'blind', 30]]) assert.strictEqual(cast(name, 5, 0.999)[key], secs, name);
assert.ok(!cast('배쉬', 10, 0, {}, { skills: {} }).stun, '급소치기가 있어야 한다');
// 그랜드 크로스의 암흑은 불사속성·악마형만, 피해가 없으면 부가 효과도 없다
assert.ok(cast('그랜드 크로스', 1, 0.99, { element: '불사속성' }).blind); assert.ok(cast('그랜드 크로스', 1, 0.99, { race: '악마' }).blind); assert.ok(!cast('그랜드 크로스', 1, 0).blind);
assert.ok(!cast('홀리 크로스', 10, 0, { element: '성속성' }).blind);
{ let n = 0; const m = mob({}); G.battles = [m]; Math.random = () => n++ ? 0 : 0.5; try { make('돌 던지기').effect({ baseLv: 50 }, {}, m, 1); } finally { Math.random = real; } assert.deepStrictEqual(Object.keys(m.statusEffects), ['blind'], '스턴이 빗나가면 암흑을 따로 굴린다'); }
{ const p = { statusEffects: {} }; make('인챈트 포이즌').effect(p, {}, null, 10); assert.deepStrictEqual(p.statusEffects.enchantPoison, { turns: 165, poisonChance: 0.075, poisonSecs: 100 }); }

// ── 사용 조건 ──
for (const n of ['그림투스', '기습', '하이딩', '베넘 스플래셔', '브랜디쉬 스피어']) DB.skills[n] = make(n);
const P = o => ({ sp: 100, equip: {}, skills: { 그림투스: 3, 하이딩: 1 }, statusEffects: {}, weaponType: '카타르', hotbar: { 1: { type: 'skill', name: '그림투스' } }, ...o });
const block = (n, p, m, s = {}) => { G.battles = [m]; return F.combatSkillBlock(n, DB.skills[n], p, s, m); };
const hid = { hiding: { turns: 9 } };
assert.match(block('그림투스', P(), mob()), /하이딩/); assert.match(block('그림투스', P({ statusEffects: { ...hid, cloaking: {} } }), mob()), /하이딩/, '클로킹은 하이딩이 아니다');
assert.strictEqual(block('그림투스', P({ statusEffects: hid }), mob({ distance: 5 })), ''); assert.match(block('그림투스', P({ statusEffects: hid }), mob({ distance: 6 })), /5칸/);
assert.match(block('그림투스', P({ statusEffects: hid, weaponType: '단검' }), mob()), /카타르/);
assert.strictEqual(block('베넘 스플래셔', P(), mob({ maxHp: 100, currentHp: 75 })), ''); assert.match(block('베넘 스플래셔', P(), mob({ maxHp: 100, currentHp: 76 })), /3\/4/); assert.match(block('베넘 스플래셔', P(), mob({ maxHp: 100, currentHp: 10, bossType: '보스형' })), /보스형/);
assert.match(block('베넘 스플래셔', P(), undefined), /전투 중/);
assert.strictEqual(block('브랜디쉬 스피어', P({ weaponType: '창' }), mob(), { pecoRider: true }), ''); assert.match(block('브랜디쉬 스피어', P({ weaponType: '창' }), mob()), /페코페코/); assert.match(block('브랜디쉬 스피어', P({ weaponType: '검' }), mob(), { pecoRider: true }), /창/);
// 하이딩: 이어서 쓸 공격이 있으면 전투에 남고, 그림투스를 써도 은신이 풀리지 않는다
const hide = p => { const m = mob(); G.battles = [m]; DB.skills.하이딩.effect(p, {}, m, 1); return G.battles.length; };
{ const p = P(); assert.strictEqual(hide(p), 1); assert.strictEqual(p.statusEffects.hiding.raidTick, 7); G.combatTick = 8;
  DB.skills.그림투스.effect({ ...p, weaponElement: '무속성' }, { baseAtk: 100, weaponAtk: 0, itemEffects: null }, G.battles[0], 1); assert.strictEqual(p.statusEffects.hiding.raidTick, 8); }
assert.strictEqual(hide(P({ weaponType: '단검' })), 0, '카타르가 없으면 그냥 이탈'); assert.strictEqual(hide(P({ hotbar: {} })), 0); assert.strictEqual(hide(P({ skillToggles: { 그림투스: false } })), 0);
G.battles = [mob()]; assert.strictEqual(F.hiddenStrike(P({ sp: 12 }), {}, G.battles[0], 10), '', '하이딩과 그림투스 SP를 함께 본다'); assert.strictEqual(F.hiddenStrike(P({ sp: 13 }), {}, G.battles[0], 10), '그림투스');
console.log('OK - 스킬 상태이상 확률과 사용 조건 원작과 일치');
