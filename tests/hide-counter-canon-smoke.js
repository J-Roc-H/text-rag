'use strict';
// 백 스탭 · 스틸 · 하이딩 · 클로킹 · 오토 카운터(pre-re) (2027-01-02)
const assert = require('assert'), fs = require('fs'), { html, extractFunction } = require('./_item-effect-harness');
const src = fs.readFileSync('source/item-effects.js', 'utf8'), elementMatrix = JSON.parse(html.match(/id="db-element"[^>]*>([\s\S]*?)<\/script>/)[1]);
const DB = { elementMatrix, items: {}, skills: {} }, G = { battles: [], cooldowns: {}, combatWorld: null }, logs = [];
const turn = 'const efficiency=null, incomingTrace=()=>null, recordDefense=()=>{}; let combatWorld=G.combatWorld;\n' + extractFunction(html, 'function runMonsterTurn(p, s){');
let roll = () => 0.5, faces = false;
const M = Object.assign(Object.create(Math), Object.fromEntries(['floor', 'max', 'min', 'round', 'trunc', 'abs', 'ceil'].map(k => [k, Math[k]])), { random: () => roll() });
const names = 'combatSkillBlock, hiddenStrike, tickHidden, walkHidden, behindFoe, tickStance, reactIdle, revealBySkill, hide, make: code => eval("(" + code + ")")';
const F = new Function('G', 'DB', 'log', 'Math', 'parseItem', 'evaluateMonsterAi', 'josa', 'recordCombatEvent', 'homunFaces', src + '\nfunction monster(p,s){' + turn + '\nreturn runMonsterTurn(p,s);}\nreturn { monster, ' + names + ' };')(
  G, DB, x => logs.push(x), M, () => null, m => ({ canCounterattack: true, canMove: true, ...m.ai }), () => '', () => {}, () => faces);
for (const n of ['백 스탭', '스틸', '하이딩', '클로킹', '오토 카운터', '기습', '그림투스']) {
  const at = html.indexOf('"' + n + '":{ rank:'); assert(at >= 0, n);
  for (let e = html.indexOf('}}', at); ; e = html.indexOf('}}', e + 1)) { try { DB.skills[n] = F.make(html.slice(html.indexOf('{', at), e + 2)); break; } catch (x) { if (!(x instanceof SyntaxError)) throw x; } }
}
let seq = 0;
const mob = o => ({ entityId: 'm' + ++seq, name: '적', emoji: '', distance: 1, range: 1, element: '무속성', elementLv: 1, race: '동물', size: '중형', def: 50, softDef: 50, vit: 0, int: 0, luk: 0, agi: 0, dex: 1, lv: 50, hit: 300, atk: 50, atkDelay: 1000, hp: 1e6, maxHp: 1e6, currentHp: 1e6, statusEffects: {}, ...o });
const P = o => ({ hp: 9000, maxHp: 9000, sp: 100, maxSp: 200, baseLv: 50, weaponElement: '무속성', weaponType: '단검', equip: {}, skills: {}, hotbar: {}, statusEffects: {}, ...o });
const S = o => ({ hit: 999, flee: 100, pd: 0, softDef: 0, hardDef: 0, softMDef: 0, hardMDef: 0, dex: 50, baseAtk: 100, weaponAtk: 0, matk: 100, aspdDelay: 1000, itemEffects: null, ...o });
const fight = (...m) => { G.battles = m; G.combatWorld = { entities: {} }; logs.length = 0; return m[0]; };
const use = (n, p, t, lv, s = S()) => DB.skills[n].effect(p, s, t, lv), bar = (...n) => Object.fromEntries(n.map((name, i) => [i, { type: 'skill', name }]));

// 1. 비용: 대기는 없고 SP는 원작 그대로
assert.deepStrictEqual(['백 스탭', '스틸', '하이딩', '클로킹', '오토 카운터'].map(n => { const k = DB.skills[n]; assert(!k.cooldown, n); return typeof k.spCost === 'function' ? k.spCost(1) : k.spCost; }), [16, 10, 10, 15, 3]);

// 2. 하이딩: 30초 × 레벨, (레벨+3)초마다 SP 1. 클로킹: 시간 제한 없이 0.5~9초마다 SP 1
const drain = (key, v, secs, sp = 100) => { const p = P({ sp, statusEffects: { [key]: v } }); for (let i = 0; i < secs; i++) F.tickHidden(p, () => {}); return [sp - p.sp, !!p.statusEffects[key]]; };
for (let lv = 1; lv <= 10; lv++) {
  const p = P(); fight(); use('하이딩', p, null, lv); assert.deepStrictEqual(p.statusEffects.hiding, { turns: 30 * lv, lv });
  assert.deepStrictEqual(drain('hiding', { lv }, 60), [Math.floor(60 / (lv + 3)), true]);
  assert.deepStrictEqual(drain('cloaking', { lv }, 36), [Math.floor(36000 / [500, 1000, 2000, 3000, 4000, 5000, 6000, 7000, 8000, 9000][lv - 1]), true]);
}
assert.deepStrictEqual(drain('hiding', { lv: 1 }, 12, 2), [2, false], 'SP가 떨어지면 드러난다'); assert.deepStrictEqual(drain('cloaking', { lv: 1 }, 1, 1), [1, false]);
// 다시 쓰면 SP 없이 풀린다
{ const p = P({ sp: 90, statusEffects: { hiding: { turns: 9, lv: 1 } } }); fight(mob()); use('하이딩', p, G.battles[0], 1); assert(!p.statusEffects.hiding); assert.strictEqual(p.sp, 100); assert.strictEqual(G.battles.length, 1); }
// 보스형 · 곤충 · 악마형은 따돌리지 못한다
{ const p = P(); fight(mob(), mob({ race: '곤충' }), mob({ race: '악마' }), mob({ bossType: '보스형' })); use('클로킹', p, G.battles[0], 3); assert.strictEqual(G.battles.length, 3); assert(p.statusEffects.cloaking && !p.statusEffects.hiding); }
// 새 적에게 걸어가면 하이딩은 터널 드라이브, 클로킹은 Lv3이 있어야 유지된다
const walk = (se, skills = {}) => { const p = P({ statusEffects: se, skills }); F.walkHidden(p); return Object.keys(p.statusEffects).length; };
assert.deepStrictEqual([walk({ hiding: { lv: 1 } }), walk({ hiding: { lv: 1 } }, { '터널 드라이브': 1 }), walk({ cloaking: { lv: 2 } }), walk({ cloaking: { lv: 3 } })], [0, 1, 0, 1]);
// 숨은 공격이 아닌 스킬을 쓰면 드러난다. 클로킹은 버프로는 풀리지 않는다
const seen = (se, n, type) => { const p = P({ statusEffects: { ...se } }); F.revealBySkill(p, n, { type }); return !Object.keys(p.statusEffects).length; };
assert.deepStrictEqual([seen({ hiding: {} }, '배쉬', '액티브'), seen({ hiding: {} }, '블레싱', '버프'), seen({ cloaking: {} }, '블레싱', '버프'), seen({ cloaking: {} }, '배쉬', '액티브'), seen({ hiding: {} }, '그림투스', '액티브')], [true, true, false, true, false]);

// 3. 숨으면 알아채지 못하는 적은 때리지 않고, 맞으면 드러난다
const monster = (p, s = S()) => { const hp = p.hp; F.monster(p, s); return hp - p.hp; };
{ let p = P({ statusEffects: { hiding: { turns: 9, lv: 1 } } }); fight(mob()); assert.strictEqual(monster(p), 0); assert(p.statusEffects.hiding);
  fight(mob({ race: '곤충' })); assert(monster(p) > 0); assert(!p.statusEffects.hiding);
  p = P({ statusEffects: { cloaking: { lv: 3 } } }); const m = fight(mob({ _cast: { e: { skill: '파이어 볼트', kind: 'magic', delay: 5 }, left: 100, hp: 1e6 } })); assert.strictEqual(monster(p), 0); assert(!m._cast, '노리던 시전이 사라진다'); }

// 4. 백 스탭은 적의 등 뒤에서만
const block = (n, p, m, s = S()) => { G.battles = m ? [m] : []; return F.combatSkillBlock(n, DB.skills[n], p, s, m); };
assert.match(block('백 스탭', P(), mob()), /등 뒤/); assert.match(block('백 스탭', P(), undefined), /전투 중/);
const hid = () => P({ statusEffects: { hiding: { turns: 9, lv: 1 } } });
assert.strictEqual(block('백 스탭', hid(), mob()), ''); assert.match(block('백 스탭', hid(), mob({ bossType: '보스형' })), /등 뒤/);
assert.strictEqual(block('백 스탭', P(), mob({ statusEffects: { stun: 3 } })), ''); assert.strictEqual(block('백 스탭', P(), mob({ ai: { passive: true } })), ''); assert.match(block('백 스탭', P(), mob({ ai: { passive: true }, provoked: true })), /등 뒤/);
faces = true; assert.strictEqual(block('백 스탭', P(), mob()), ''); faces = false;
{ const p = hid(), m = fight(mob({ def: 0, softDef: 0 })); use('백 스탭', p, m, 10); assert.strictEqual(1e6 - m.currentHp, 700); assert(!p.statusEffects.hiding); assert.match(block('백 스탭', p, m), /등 뒤/, '이어서 쓰지 못한다'); }
// 하이딩 다음에는 백 스탭, 셋 이상 붙으면 기습
{ const p = P({ skills: { '백 스탭': 5, 기습: 5 }, hotbar: bar('백 스탭', '기습') }), one = fight(mob()); use('하이딩', p, one, 1); assert.strictEqual(G.battles.length, 1); assert.strictEqual(F.hiddenStrike(p, S(), one, 0), '백 스탭');
  fight(one, mob(), mob()); assert.strictEqual(F.hiddenStrike(p, S(), one, 0), '기습'); }

// 5. 스틸은 1칸 안에서
assert.strictEqual(block('스틸', P(), mob()), ''); assert.match(block('스틸', P(), mob({ distance: 2 })), /1칸/);

// 6. 오토 카운터: 태세 안에 온 평타를 막고 방어력을 무시하는 크리티컬
const counter = (lv, o = {}, pl = {}, s) => { const p = P(pl), m = fight(mob({ attackMs: 500, ...o })); use('오토 카운터', p, m, lv); return { lost: monster(p, s), dealt: 1e6 - m.currentHp, stance: G.combatWorld.stance, p, m }; };
{ let r = counter(2); assert.deepStrictEqual([r.lost, r.dealt, r.stance], [0, 100, undefined], '0.5초 뒤 평타를 0.8초 태세로 막는다');
  r = counter(1); assert(r.lost > 0 && r.dealt === 0 && r.stance, '0.4초 태세보다 늦게 온 평타');
  r = counter(5, { atkDelay: 400, attackMs: 0 }); assert.strictEqual(r.dealt, 100, '한 번만 되받아친다'); assert(r.lost > 0);
  r = counter(5, { distance: 3, range: 3 }); assert.strictEqual(r.dealt, 0); r = counter(5, { distance: 3, range: 3 }, { weaponType: '창' }); assert.strictEqual(r.dealt, 100, '창은 4칸');
  r = counter(5, { inflict: [{ skill: '스턴 어택', kind: 'hit', mul: 1, rate: 100, delay: 5 }] }); assert(r.lost > 0 && r.dealt === 0, '기술은 막지 못한다');
  r = counter(5, { statusEffects: { stun: 2 } }); assert(r.stance); F.tickStance(G.combatWorld, 1000, () => {}); assert.strictEqual(G.combatWorld.stance.left, 1000); F.tickStance(G.combatWorld, 1000, () => {}); assert(!G.combatWorld.stance); }
{ const p = P(), other = mob({ attackMs: 500 }); fight(mob({ attackMs: 0, atkDelay: 9000 }), other); use('오토 카운터', p, G.battles[0], 5); assert(monster(p) > 0); assert.strictEqual(other.currentHp, 1e6, '노리지 않은 적은 되받아치지 않는다'); }
assert.match(block('오토 카운터', P({ weaponType: '활' }), mob()), /활/);

// 7. 자동 사냥은 통할 때만 고른다
const idle = (n, lv, p, m, s = S()) => { if (!G.battles.includes(m)) fight(m); else G.combatWorld = { entities: {} }; return F.reactIdle(n, lv, p, s, m); };
assert(idle('하이딩', 1, P(), mob()), '이어 쓸 공격이 없으면 그냥 숨지 않는다'); assert(!idle('하이딩', 1, P({ hp: 2000 }), mob()), '위급하면 따돌린다'); assert(idle('클로킹', 3, P({ hp: 2000 }), mob({ race: '악마' })));
assert(!idle('하이딩', 1, P({ skills: { '백 스탭': 5 }, hotbar: bar('백 스탭') }), mob())); assert(idle('하이딩', 1, hid(), mob()));
assert(!idle('오토 카운터', 2, P(), mob({ attackMs: 500 }))); assert(idle('오토 카운터', 1, P(), mob({ attackMs: 500 }))); assert(idle('오토 카운터', 5, P(), mob({ attackMs: 500, ai: { passive: true } }))); assert(idle('오토 카운터', 5, P(), mob({ attackMs: 500, _cast: { e: { skill: '파이어 볼트', kind: 'magic', delay: 5 }, left: 1500, hp: 1e6 } })));
DB.items.젤로피 = { type: '기타' };
{ const m = mob({ drops: { 젤로피: 50 } }); assert(!idle('스틸', 5, P(), m)); m._stealTries = 3; assert(idle('스틸', 5, P(), m), '한 마리에 세 번까지'); }
console.log('OK - 하이딩 · 클로킹 · 백 스탭 · 스틸 · 오토 카운터 원작과 일치');
