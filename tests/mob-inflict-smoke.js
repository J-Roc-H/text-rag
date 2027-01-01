'use strict';
// 몬스터가 플레이어에게 거는 상태이상: 원작 자료 대조, 저항 공식, 지속 피해, 실제 몬스터 차례
const assert = require('assert'), fs = require('fs'), path = require('path'), cp = require('child_process');
const root = path.join(__dirname, '..');
const html = fs.readFileSync(path.join(root, 'source/template.html'), 'utf8').replace(/\r\n/g, '\n');
const src = fs.readFileSync(path.join(root, 'source/item-effects.js'), 'utf8');
const monsters = JSON.parse(fs.readFileSync(path.join(root, 'source/data/db-monsters.json'), 'utf8'));
const { extractFunction, runCalcStats, makeDB } = require('./_item-effect-harness.js');
const statusEffects = JSON.parse(html.match(/id="db-status"[^>]*>([\s\S]*?)<\/script>/)[1]);
const elementMatrix = JSON.parse(html.match(/id="db-element"[^>]*>([\s\S]*?)<\/script>/)[1]);
const DB = { statusEffects, elementMatrix, items: {}, skills: {} };
let now = 1e6;
const F = new Function('Date', src + '\nreturn { applyPlayerStatus, castMobInflict, rollMobInflict, tickPlayerBad, wakePlayer, playerHeldBy, clearPlayerBad, applyIncomingItemReduction, PLAYER_BAD_KEYS };')({ now: () => now });

// 1. 자료: 생성 도구가 만든 값과 같다
{
  const py = ['python3', 'python'].find(c => cp.spawnSync(c, ['--version']).status === 0);
  const r = cp.spawnSync(py, ['-X', 'utf8', path.join(root, 'tools/build_mob_inflict.py'), '--check'], { encoding: 'utf8' });
  assert.strictEqual(r.status, 0, 'db-monsters의 inflict가 원작 기준 자료와 다름: ' + r.stdout + r.stderr);
  const list = Object.values(monsters).filter(m => m.inflict); assert.strictEqual(list.length, 259);
  list.forEach(m => m.inflict.forEach(e => {
    assert.ok(e.skill && ['hit', 'magic', 'only'].includes(e.kind) && e.rate > 0 && (e.chance > 0 || e.break || e.mul || e.hpPct) && e.delay >= 0, m.name);
    if (e.mul || e.hpPct) { assert.strictEqual(m.race, '드래곤', m.name); return; }
    if (e.break) { assert.ok(['무기', '갑옷', '방패', '투구'].includes(e.break) && e.breakChance > 0 && e.breakChance <= 15, m.name); if (!e.se) return; }
    if (e.breaker) return;
    (e.oneOf || [e]).forEach(x => assert.ok(F.PLAYER_BAD_KEYS.includes(x.se) && x.secs > 0, m.name + ' ' + x.se));
  }));
  const snake = Object.values(monsters).find(m => m.name === '스네이크').inflict;
  assert.deepStrictEqual(snake, [{ skill: '포이즌 어택', kind: 'hit', se: 'poison', chance: 40, secs: 60, rate: 5, delay: 5 }]);
}

// 2. 저항 공식(status_get_sc_def, 플레이어 대상)
const S = o => Object.assign({ vit: 0, int: 0, luk: 0, str: 0, hardMDef: 0, itemEffects: { combat: {}, events: {} } }, o);
const P = o => Object.assign({ baseLv: 50, hp: 10000, maxHp: 10000, sp: 500, maxSp: 500, statusEffects: {} }, o);
const put = (key, chance, secs, s, roll, o) => { const p = P(o && o.p); return [F.applyPlayerStatus(p, S(s), key, Object.assign({ chance, secs, srcLv: 50, random: () => roll }, o), DB), p]; };
assert.strictEqual(put('stun', 100, 5, { vit: 50 }, 0.49)[0], 3);           // 50%로 걸리고 5초의 절반(반올림)
assert.strictEqual(put('stun', 100, 5, { vit: 50 }, 0.51)[0], 0);
assert.strictEqual(put('stun', 100, 5, { vit: 100 }, 0)[0], 0);
assert.strictEqual(put('stun', 40, 5, {}, 0.39)[0], 5); assert.strictEqual(put('stun', 40, 5, {}, 0.41)[0], 0);
assert.strictEqual(put('stun', 40, 5, {}, 0.29, { srcLv: 60 })[0], 5);      // 레벨 차 10 = 1%p
assert.strictEqual(put('stun', 40, 5, {}, 0.405, { srcLv: 60 })[0], 5); assert.strictEqual(put('stun', 40, 5, {}, 0.415, { srcLv: 60 })[0], 0);
assert.strictEqual(put('poison', 100, 60, { vit: 40, luk: 10 }, 0)[0], 41);  // 60 - 30% - 1초
assert.strictEqual(put('sleep', 100, 30, { int: 40 }, 0.59)[0], 18);
assert.strictEqual(put('blind', 100, 30, { vit: 40, int: 40 }, 0.59)[0], 18);
assert.strictEqual(put('curse', 100, 30, {}, 0)[0], 0, 'LUK 0은 저주 면역');
assert.strictEqual(put('curse', 100, 30, { luk: 20, vit: 50 }, 0.8)[0], 15);
assert.strictEqual(put('freeze', 150, 12, { hardMDef: 30 }, 0.99)[0], 8);     // 150%는 저항 30%를 뚫고 확정
assert.strictEqual(put('stone', 100, 20, { hardMDef: 50 }, 0.49)[0], 20, '석화 시간은 줄지 않는다');
assert.strictEqual(put('stun', 100, 5, { itemEffects: { combat: { statusResist: { stun: 100 } } } }, 0)[0], 0);
assert.strictEqual(put('stun', 100, 5, { cardImmune: ['stun'] }, 0)[0], 0);
assert.strictEqual(put('freeze', 100, 12, { itemEffects: { combat: { armorElement: '불사속성' } } }, 0)[0], 0);
{ const o = { p: { statusEffects: { siegfried: { turns: 9, eleRes: 0.8, statusRes: 0.25 } } } }; assert.strictEqual(put('stun', 100, 4, {}, 0.74, o)[0], 3); assert.strictEqual(put('stun', 100, 4, {}, 0.76, o)[0], 0); }
{ // 겹침 규칙
  const p = P(), s = S(), add = (k, x) => F.applyPlayerStatus(p, s, k, Object.assign({ chance: 100, secs: 20, srcLv: 50, random: () => 0 }, x), DB);
  assert.ok(add('stun')); assert.strictEqual(add('stun'), 0); assert.strictEqual(add('freeze'), 0); assert.strictEqual(add('stone'), 0);
  assert.ok(add('sleep')); assert.ok(!p.statusEffects.stun, '새 행동 불능이 앞의 것을 밀어낸다');
  F.wakePlayer(p, DB, () => {}); assert.strictEqual(F.playerHeldBy(p), null);
  assert.strictEqual(add('stone', { wait: 5 }), 5); assert.strictEqual(F.playerHeldBy(p), null); now += 5000; F.tickPlayerBad(p, DB, () => {}, true);
  assert.strictEqual(p.statusEffects.stone.turns, 20); assert.strictEqual(F.playerHeldBy(p), 'stone');
  assert.strictEqual(add('stone'), 0); assert.ok(!p.statusEffects.stone, '석화는 다시 걸리면 풀린다');
}

// 3. 지속 피해와 시계
{
  const p = P(); F.applyPlayerStatus(p, S(), 'poison', { chance: 100, secs: 60, srcLv: 50, random: () => 0 }, DB);
  now += 999; F.tickPlayerBad(p, DB, () => {}, true); assert.strictEqual(p.hp, 10000);
  now += 1; F.tickPlayerBad(p, DB, () => {}, true); assert.strictEqual(p.hp, 10000 - 152); assert.strictEqual(p.statusEffects.poison.turns, 59);
  for (let i = 0; i < 58; i++) { now += 1000; F.tickPlayerBad(p, DB, () => {}, true); }
  assert.ok(p.hp <= 2500 && p.hp > 2500 - 152); now += 1000; F.tickPlayerBad(p, DB, () => {}, true); assert.ok(!p.statusEffects.poison);
  const b = P({ hp: 300 }); F.applyPlayerStatus(b, S(), 'bleeding', { chance: 100, secs: 120, srcLv: 50, random: () => 0 }, DB);
  for (let i = 0; i < 9; i++) { now += 1000; assert.strictEqual(F.tickPlayerBad(b, DB, () => {}, true, () => 0.5), false); }
  assert.strictEqual(b.hp, 300); now += 1000; assert.strictEqual(F.tickPlayerBad(b, DB, () => {}, true, () => 0.5), true); assert.strictEqual(b.hp, 0);
  const off = P(); F.applyPlayerStatus(off, S(), 'bleeding', { chance: 100, secs: 120, srcLv: 50, random: () => 0 }, DB);
  now += 3600e3; F.tickPlayerBad(off, DB, () => {}, false); assert.strictEqual(off.hp, 10000, '자리를 비운 시간에는 피해가 없다'); assert.ok(!off.statusEffects.bleeding);
}

// 4. 몬스터 스킬 선택: 확률·재사용 대기·HP 조건·침묵·거리
{
  const e = { skill: 'x', kind: 'hit', se: 'stun', chance: 20, secs: 5, rate: 10, delay: 5 }, m = { currentHp: 100, maxHp: 100, inflict: [e] };
  assert.strictEqual(F.rollMobInflict(m, false, () => 0.1), null); assert.strictEqual(F.rollMobInflict(m, false, () => 0.09), e);
  assert.strictEqual(F.rollMobInflict(m, false, () => 0), null, '재사용 대기'); now += 5000; assert.strictEqual(F.rollMobInflict(m, false, () => 0), e);
  assert.strictEqual(F.rollMobInflict({ ...m, _inflictCd: {}, statusEffects: { silence: 5 } }, false, () => 0), null, '침묵이면 못 쓴다');
  const low = { ...m, _inflictCd: {}, inflict: [{ ...e, hp: [0, 50] }] }; assert.strictEqual(F.rollMobInflict(low, false, () => 0), null); low.currentHp = 50; assert.ok(F.rollMobInflict(low, false, () => 0));
  const far = { currentHp: 1, maxHp: 1, inflict: [{ ...e, chase: true, delay: 0 }] }; assert.strictEqual(F.rollMobInflict(far, false, () => 0), null);
  assert.ok(F.rollMobInflict(far, true, () => 0)); assert.strictEqual(F.rollMobInflict(far, true, () => 0), null, '접근 중에는 1초에 한 번'); now += 1000; assert.ok(F.rollMobInflict(far, true, () => 0));
}
{ const p = P({ sp: 80 }), m = { lv: 50, luk: 0 }, c = (e, r) => F.castMobInflict(p, S(), m, e, DB, () => {}, r || (() => 0));
  c({ se: 'stun', chance: 100, secs: 5, sp: 100 }); assert.strictEqual(p.sp, 0); assert.ok(p.statusEffects.stun);
  c({ se: 'silence', chance: 100, secs: 30, toggle: true }); assert.ok(p.statusEffects.silence); c({ se: 'silence', chance: 100, secs: 30, toggle: true }); assert.ok(!p.statusEffects.silence, '렉스 디비나는 침묵을 풀기도 한다');
  c({ chance: 100, oneOf: [{ se: 'stun', secs: 5 }, { se: 'bleeding', secs: 120 }] }); assert.ok(p.statusEffects.bleeding, '이미 걸린 것은 다음 것으로'); }

// 5. 능력치
{
  const items = { '검': { type: '무기', atk: 100, weaponType: '한손검', def: 0 }, '갑': { type: '갑옷', def: 40, mdef: 20 } };
  const run = se => runCalcStats(makeDB(items), { player: { name: 't', job: '소드맨', baseLv: 60, jobLv: 1, hp: 100, maxHp: 100, sp: 10, maxSp: 10, weaponType: '한손검', skills: {}, inventory: {},
    stats: { str: 50, agi: 40, vit: 40, int: 10, dex: 40, luk: 30 }, equip: { '무기': '검', '갑옷': '갑' }, statusEffects: se } });
  const t = { turns: 5 }, n = run({}), c = run({ curse: t }), b = run({ blind: t }), z = run({ freeze: t }), q = run({ poison: t }), bl = run({ bleeding: t });
  assert.ok(n.luk > 0 && c.luk === 0 && c.weaponAtk === Math.floor(n.weaponAtk * 0.75) && c.baseAtk < n.baseAtk * 0.76);
  assert.strictEqual(b.hit, n.hit - Math.floor(n.hit / 4)); assert.strictEqual(b.flee, n.flee - Math.floor(n.flee / 4));
  assert.strictEqual(z.hardDef, Math.floor(n.hardDef / 2)); assert.strictEqual(z.hardMDef, Math.floor(n.hardMDef * 1.25)); assert.strictEqual(z.statusElement, '수속성');
  assert.strictEqual(q.softDef, Math.floor(n.softDef * 0.75)); assert.strictEqual(q.hpRegen + q.spRegen + bl.hpRegen + bl.spRegen, 0); assert.ok(n.hpRegen > 0);
  assert.ok(run({ poison: t, slowPoison: t }).hpRegen > 0);
  assert.strictEqual(F.applyIncomingItemReduction(100, { element: '풍속성', elementMatrix, kind: 'magic' }, z), elementMatrix[1]['풍속성']['수속성'], '얼면 풍속성에 약해진다');
}

// 6. 실제 몬스터 차례를 그대로 돌린다
{
  const turn = 'const efficiency=null, incomingTrace=()=>null, recordDefense=()=>{};\n' + extractFunction(html, 'function runMonsterTurn(p, s){');
  const run = (p, s, m, roll) => {
    const logs = [], G = { battles: [m] }, M = { floor: Math.floor, max: Math.max, min: Math.min, round: Math.round, trunc: Math.trunc, abs: Math.abs, random: () => roll };
    const dd = new Function('Date', 'Math', 'G', 'DB', 'log', 'josa', 'recordCombatEvent', 'evaluateMonsterAi', 'combatWorld', 'p', 's', src + '\n' + turn + '\nreturn runMonsterTurn(p,s);')(
      { now: () => now }, M, G, DB, x => logs.push(x), () => '가', () => {}, () => ({ canCounterattack: true, canMove: true }), { entities: {} }, p, s);
    return { dd, logs: logs.join('\n') };
  };
  const s = S({ flee: 100, pd: 0, softDef: 0, hardDef: 0, softMDef: 0, aspdDelay: 1000 });
  const mob = o => Object.assign({ name: '시험', emoji: '', atkDelay:1000, lv: 50, hp: 1000, currentHp: 1000, maxHp: 1000, atk: 50, hit: 200, luk: 0, range: 1, distance: 1, race: '동물', size: '중형', element: '무속성', statusEffects: {} }, o);
  const e = { skill: '스턴 어택', kind: 'hit', se: 'stun', chance: 100, secs: 5, rate: 100, delay: 5 };
  let p = P(), r = run(p, s, mob({ inflict: [e] }), 0.5); assert.ok(p.statusEffects.stun && p.hp < 10000, r.logs);
  p = P(); run(p, s, mob({ hit: -999, inflict: [e] }), 0.5); assert.ok(!p.statusEffects.stun && p.hp === 10000, '빗나가면 걸리지 않는다');
  p = P({ statusEffects: { stun: { turns: 5, max: 5 } } }); run(p, s, mob({ hit: -999 }), 0.5); assert.ok(p.hp < 10000, '행동 불능이면 피하지 못한다');
  p = P({ statusEffects: { sleep: { turns: 5, max: 5 } } }); run(p, s, mob({}), 0.5); assert.ok(!p.statusEffects.sleep, '맞으면 깬다');
  const nova = { skill: '메테오 스톰', kind: 'magic', se: 'stun', chance: 100, secs: 5, rate: 100, delay: 5, elem: '화속성', chase: true };
  p = P(); r = run(p, s, mob({ distance: 4, inflict: [nova] }), 0.5); assert.ok(p.statusEffects.stun && p.hp < 10000 && r.logs.includes('메테오 스톰'));
  p = P(); r = run(p, S({ ...s, cardMagicImmune: true }), mob({ distance: 4, inflict: [nova] }), 0.5); assert.ok(!p.statusEffects.stun && p.hp === 10000, '마법 면역은 피해와 상태를 함께 막는다');
  p = P(); const w = mob({ distance: 4, inflict: [{ skill: '와이드 커스', kind: 'only', se: 'blind', chance: 100, secs: 30, rate: 100, delay: 20, chase: true }] });
  run(p, s, w, 0.5); assert.ok(p.statusEffects.blind && p.hp === 10000 && w.distance === 4); run(p, s, w, 0.5); assert.strictEqual(w.distance, 3, '스킬을 못 쓰면 다가온다');
// 6-1. 드래곤 브레스: 공격력의 100×레벨 %·명중 2배, 다크 브레스는 절반이 헛나가고 지금 HP의 일부
{
  const at = n => Object.values(monsters).find(m => m.name === n).inflict.filter(e => e.mul || e.hpPct).map(e => [e.skill, e.mul || e.hpPct, e.rate, e.delay]);
  assert.deepStrictEqual(at('드라코'), [['파이어 브레스', 3, 5, 5]]); assert.deepStrictEqual(at('디타르데우르스'), [['파이어 브레스', 5, 5, 5], ['다크 브레스', 50, 5, 5]]);
  assert.deepStrictEqual(at('하이드로랜서'), [['다크 브레스', 25, 5, 5]]); assert.deepStrictEqual(at('니드호그의 그림자'), [['다크니스 브레스', 10, 100, 35], ['파이어 브레스', 5, 100, 15]]);
  assert(!html.includes('m.race === "용족"'));
  const fire = { skill: '파이어 브레스', kind: 'hit', rate: 100, delay: 5, elem: '화속성', mul: 3, hitPct: 100, ranged: true }, dark = { skill: '다크 브레스', kind: 'magic', rate: 100, delay: 5, elem: '암속성', hpPct: 25, fail: 50 };
  const lost = (inf, roll, st, o, pl) => { const p = P(pl); run(p, S({ ...s, ...st }), mob({ atk: 100, inflict: [inf], ...o }), roll); return 10000 - p.hp; };
  assert.strictEqual(lost(fire, 0.5), 300); assert.strictEqual(lost(fire, 0.5, { cardElemReduce: { 화속성: 50 } }), 150); assert.strictEqual(lost(fire, 0.5, { cardRangedDmgReduce: 50 }), 150);
  assert.strictEqual(lost(fire, 0.5, { hardDef: 50, softDef: 10 }), 140, '물리 방어를 받는다'); assert.strictEqual(lost(fire, 0.5, {}, {}, { statusEffects: { pneuma: { turns: 9 } } }), 0, '뉴마가 막는다');
  assert.strictEqual(lost(fire, 0.5, {}, { hit: 50 }), 300, '명중률 30%가 60%로'); assert.strictEqual(lost(fire, 0.7, {}, { hit: 50 }), 0);
  assert.strictEqual(lost(dark, 0.5), 2500); assert.strictEqual(lost(dark, 0.49), 0, '절반은 헛나간다'); assert.strictEqual(lost(dark, 0.5, { hardMDef: 20 }), 2000, '마법 방어를 받는다');
}
}

// 7. 연결: 침묵·행동 불능·치료
assert.ok(html.includes("if(!bledOut&&!manualOverride&&!playerHeldBy(p)&&autoPotion(s))"));
assert.match(html,/if\(se\.silence\|\|se\.berserk\)\{[^}]*return null;/);
assert.ok(html.includes("let dd = bledOut || runMonsterTurn(p, castingStats(s,combatWorld.cast));") && html.includes('clearPlayerBad(p);'));
assert.ok(!html.includes('"confusion"]') && !fs.readFileSync(path.join(root, 'source/data/db-items.json'), 'utf8').includes('"blind", "confusion"'));
F.PLAYER_BAD_KEYS.forEach(k => assert.ok(statusEffects[k] && new RegExp('\\n  ' + k + ': +\\{ emoji').test(html), k));
console.log('OK - 몬스터가 거는 상태이상');
