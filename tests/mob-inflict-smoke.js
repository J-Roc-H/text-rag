'use strict';
// 몬스터 기술: 원작 자료 대조, 상태이상 저항 공식, 지속 피해, 시전·강화·약화, 실제 몬스터 차례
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
const F = new Function('Date', src + '\nreturn { applyPlayerStatus, castMobInflict, rollMobInflict, tickPlayerBad, wakePlayer, playerHeldBy, clearPlayerBad, applyIncomingItemReduction, PLAYER_BAD_KEYS, PLAYER_MARKS, MOB_BUFF_DEF, advanceMobCast, rollOwnSkill, mobSkillHit, castMobSelf, mobEvents, mobReflectBack, mobBuff, mobWard, mobAtk, mobHit, mobFlee, mobAgi, mobDelayMul, mobHardDef, mobElem, mobElemLv, mobMagicDef, weaponRates, rollWeaponHit, removableBuffs, plainPhysicalDamage, magicDamage, healPowerMul, itemHealMul, skillTiming };')({ now: () => now });

// 일반 몬스터와 소환 부하를 함께 센다.
{
  const slaves=JSON.parse(fs.readFileSync(path.join(root,'source/data/db-slaves.json'),'utf8'));
  const rows=[...Object.values(monsters),...Object.values(slaves)].flatMap(m=>m.inflict||[]);
  const warp=rows.filter(e=>e.warp&&!e.field), orcs=rows.filter(e=>e.se==='orcish');
  assert.deepStrictEqual([warp.length,warp.filter(e=>e.when==='rude').length,warp.filter(e=>e.when==='화이어 월').length,warp.filter(e=>e.hp).length],[20,9,2,4]);
  for(const [id,targets,extra,rate,hp] of [[168,['515','165'],1,5,10],[515,['165'],0,10,30],[165,['515'],0,10,30],[251,['251'],1,0.5,null]]){
    const e=monsters[id].inflict.find(x=>x.morph);
    assert.deepStrictEqual([e.morph,e.extra,e.rate,e.delay,e.cast||0],[targets,extra,rate,hp?60:5,hp?0:5]);
    const m={inflict:[e],currentHp:hp?(hp+1)*10:900,maxHp:1000}, ctx={mobs:[m]};
    if(hp){assert.strictEqual(F.rollMobInflict(m,false,()=>0,ctx),null);m.currentHp--;}
    assert.strictEqual(F.rollMobInflict(m,false,()=>rate/100,ctx),null);
    assert.ok(!m._cast);
    const pick=F.rollMobInflict(m,false,()=>0,ctx);
    assert.strictEqual(pick||m._cast.e,e);
  }
  assert.strictEqual(rows.filter(e=>e.escape).length,6);
  for(const [id,hp] of [[204,0],[279,30],[283,1]]){
    const run=monsters[id].inflict.filter(e=>e.escape);
    assert.deepStrictEqual(run.map(e=>!!e.chase),[false,true]);
    for(const e of run) assert.deepStrictEqual([e.escape,e.rate,e.delay,e.hp||null],[7,100,0,hp?[0,hp]:null]);
  }
  const mirrors=rows.filter(e=>e.buff==='mobMirror');
  assert.deepStrictEqual(mirrors.map(e=>e.v).sort(),[20,20,20,20,60,60]);
  assert.ok(mirrors.every(e=>e.kind==='self'&&e.secs===30&&e.rate===100));
  assert.strictEqual(mirrors.filter(e=>e.chase).length,3);
  const field=rows.filter(e=>e.field);
  assert.deepStrictEqual(['idle','walk'].map(k=>field.filter(e=>e.field===k).length),[200,54]);
  assert.ok(field.every(e=>e.warp&&e.kind==='self'));
  const strip=rows.filter(e=>e.strip==="Armor");
  assert.equal(strip.length,8);
  assert.equal(strip.filter(e=>e.chase).length,1);
  assert.ok(strip.every(e=>e.reach===1&&e.secs===60+15*e.v));
  for(const part of ['Full','Weapon']){
    const skills=rows.filter(e=>e.strip===part);
    assert.equal(skills.length,3);
    assert.ok(skills.every(e=>e.reach===1&&e.secs===60+15*e.v));
    assert.deepStrictEqual(skills.map(e=>e.rate).sort(),part==='Full'?[15,20,20]:[5,5,5]);
  }
  const sight=rows.filter(e=>e.buff==='mobSight'), counter=rows.filter(e=>e.buff==='mobCounter'), webs=rows.filter(e=>e.web);
  assert.deepStrictEqual([sight.length,counter.length,webs.length],[2,4,3]);
  assert.ok(sight.every(e=>e.chase&&e.secs===10&&e.v===3&&e.rate===20));
  assert.ok(counter.every(e=>e.secs===2&&e.rate===5&&e.v===5));
  assert.equal(counter.filter(e=>e.angry).length,1);
  assert.ok(webs.every(e=>e.reach===9&&e.secs===8&&e.delay===10));
  assert.equal(webs.filter(e=>e.chase).length,1);
  const traps=rows.filter(e=>e.trap);
  assert.equal(statusEffects.changeUndead.duration,60);
  assert.equal(traps.length,6);
  assert.equal(traps.filter(e=>e.around===2).length,3);
  assert.ok(traps.every(e=>e.rate===5&&e.v===5&&e.reach===3&&e.delay===5&&e.secs>0));
  const randomElem=rows.filter(e=>e.buff==='mobElement'&&e.v==='무작위'), undead=rows.filter(e=>e.undead);
  assert.deepStrictEqual([randomElem.length,undead.length],[4,6]);
  assert.ok(randomElem.every(e=>e.secs===1800&&e.lv===1));
  assert.deepStrictEqual(undead.map(e=>e.chance).sort(),[10,10,10,20,20,50]);
  assert.ok(undead.every(e=>e.kind==='hit'&&e.hitPct===20&&e.elem==='불사속성'&&e.secs===60&&e.reach===2));
  const expel=rows.filter(e=>e.expel), hell=rows.filter(e=>e.hellPower);
  assert.deepStrictEqual([expel.length,hell.length],[4,4]);
  assert.deepStrictEqual(expel.map(e=>e.rate).sort((a,b)=>a-b),[0.5,1,10,10]);
  assert.ok(expel.every(e=>e.cast===1&&e.reach===7));
  assert.ok(hell.every(e=>e.cast===0.8&&e.reach===7&&e.rate===100&&e.hp[1]===60&&e.delay===35&&e.chance===20&&e.secs===180));
  assert.equal(hell.filter(e=>e.chase).length,2);
  const taunts=rows.filter(e=>e.releaseTarget);
  assert.equal(taunts.length,7);
  assert.ok(taunts.every(e=>e.chase&&e.rate===2&&e.delay===5));
  const grounds=rows.filter(e=>e.ground);
  assert.deepStrictEqual(['clear','land'].map(k=>grounds.filter(e=>e.ground===k).length),[11,6]);
  assert.deepStrictEqual([...new Set(grounds.filter(e=>e.ground==='land').map(e=>e.secs))].sort(),[165,255,345]);
  assert.equal(orcs.length,18);
  assert.ok(orcs.every(e=>e.secs===1200&&e.delay===30&&(!e.chase||e.reach===9)));
  assert.deepStrictEqual(['환각','세이프티 월','인듀어'].map(k=>rows.filter(e=>e.skill===k).length),[31,18,14]);
  assert.ok(rows.filter(e=>e.buff==='mobEndure').every(e=>e.motion>0&&e.secs===7+3*e.v));
  assert.ok(rows.filter(e=>e.buff==='mobSafetyWall').every(e=>e.secs===(e.v-1)*5));
  assert.ok(rows.filter(e=>e.se==='hallucination').every(e=>e.secs===30&&e.chance===20&&(!e.chase||e.reach===9)));
}
// 1. 자료: 생성 도구가 만든 값과 같다
{
  const py = ['python3', 'python'].find(c => cp.spawnSync(c, ['--version']).status === 0);
  const r = cp.spawnSync(py, ['-X', 'utf8', path.join(root, 'tools/build_mob_skills.py'), '--check'], { encoding: 'utf8' });
  assert.strictEqual(r.status, 0, 'db-monsters의 inflict가 원작 기준 자료와 다름: ' + r.stdout + r.stderr);
  const slaves = JSON.parse(fs.readFileSync(path.join(root, 'source/data/db-slaves.json'), 'utf8'));
  const list = Object.values(monsters).filter(m => m.inflict); assert.strictEqual(list.length, 485); assert.strictEqual(Object.values(monsters).filter(m => m.ownSkill).length, 13); assert.ok(!list.some(m => m.ownSkill)); list.forEach(m => m.inflict.filter(e => e.skill === '스파이럴 피어스').forEach(e => assert.deepStrictEqual([e.mul, e.hits, e.noDef], [1, 5, true], '배율은 플레이어 무기 무게에만 붙는다')));
  const hidden=list.flatMap(m=>m.inflict.filter(e=>e.conceal));
  assert.deepStrictEqual(['하이딩','클로킹','투명화'].map(n=>hidden.filter(e=>e.skill===n).length),[11,23,8]);
  list.forEach(m => m.inflict.forEach(e => {
    if(e.conceal){assert.equal(e.kind,'self');assert.equal(e.secs,e.skill==='클로킹'?undefined:30);return;}
    assert.ok(e.skill && ['hit', 'magic', 'misc', 'only', 'self'].includes(e.kind) && e.rate > 0 && e.rate <= 100 && e.delay >= 0 && !(e.cast <= 0), m.name);
    if (e.kind === 'self') { assert.ok(e.buff ? F.MOB_BUFF_DEF[e.buff] && e.secs > 0 : e.summon ? e.n > 0 && e.summon.every(id => monsters[id] || slaves[id]) : e.releaseTarget || e.ground || e.warp || e.emote || e.relocate || e.recall || e.heal || e.healPct || e.escape || e.morph || e.potion, m.name + e.skill); return; }
    if (e.break) assert.ok(['무기', '갑옷', '방패', '투구'].includes(e.break) && e.breakChance > 0 && e.breakChance <= 15, m.name);
    if (e.mark) assert.ok(F.PLAYER_MARKS[e.mark] && e.secs > 0 && e.chance > 0, m.name + e.skill);
    if (e.kind === 'only') assert.ok(e.expel || e.hellPower || e.trap || e.web || e.strip || e.stop || e.se || e.oneOf || e.mark || e.coma || e.dispel || e.spPct || e.breaker, m.name + e.skill);
    if (e.kind === 'magic') assert.ok(e.mul > 0 || e.hpPct, m.name + e.skill);
    if (e.kind === 'misc') assert.ok(e.flat > 0 || e.boom, m.name + e.skill);
    if (!e.se && !e.oneOf) return;
    (e.oneOf || [e]).forEach(x => assert.ok(F.PLAYER_BAD_KEYS.includes(x.se) && x.secs > 0, m.name + ' ' + x.se));
  }));
  const rows=Object.values({...monsters,...slaves}).flatMap(m=>m.inflict||[]);
  const moods=rows.filter(e=>e.emote);
  assert.deepStrictEqual([moods.length,moods.filter(e=>e.mode).length,moods.filter(e=>e.when==='힐').length],[165,113,18]);
  assert.equal(rows.filter(e=>e.relocate&&e.reach===18).length,20);
  assert.equal(rows.filter(e=>e.stop===15).length,16);
  const snake = Object.values(monsters).find(m => m.name === '스네이크').inflict;
  assert.deepStrictEqual(snake.filter(e => e.se), [{ skill: '포이즌 어택', kind: 'hit', se: 'poison', chance: 40, secs: 60, rate: 5, delay: 5, cast: 0.8 }]);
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
  assert.strictEqual(F.rollMobInflict(m, false, () => 0), null, '재사용 대기'); m._clock = 5000; assert.strictEqual(F.rollMobInflict(m, false, () => 0), e);
  assert.strictEqual(F.rollMobInflict({ ...m, _skillCd: {}, statusEffects: { silence: 5 } }, false, () => 0), null, '침묵이면 못 쓴다');
  const low = { ...m, _skillCd: {}, inflict: [{ ...e, hp: [0, 50] }] }; assert.strictEqual(F.rollMobInflict(low, false, () => 0), null); low.currentHp = 50; assert.ok(F.rollMobInflict(low, false, () => 0));
  const far = { currentHp: 1, maxHp: 1, inflict: [{ ...e, chase: true, delay: 0 }] }; assert.strictEqual(F.rollMobInflict(far, false, () => 0), null);
  assert.ok(F.rollMobInflict(far, true, () => 0)); assert.strictEqual(F.rollMobInflict(far, true, () => 0), null, '접근 중에는 1초에 한 번'); far._clock = 1000; assert.ok(F.rollMobInflict(far, true, () => 0));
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
  const nova = { skill: '메테오 스톰', kind: 'magic', mul: 1, se: 'stun', chance: 100, secs: 5, rate: 100, delay: 5, elem: '화속성', chase: true };
  p = P(); r = run(p, s, mob({ distance: 4, inflict: [nova] }), 0.5); assert.ok(p.statusEffects.stun && p.hp < 10000 && r.logs.includes('메테오 스톰'));
  p = P(); r = run(p, S({ ...s, cardMagicImmune: true }), mob({ distance: 4, inflict: [nova] }), 0.5); assert.ok(!p.statusEffects.stun && p.hp === 10000, '마법 면역은 피해와 상태를 함께 막는다');
  p = P(); const w = mob({ distance: 4, inflict: [{ skill: '와이드 커스', kind: 'only', se: 'blind', chance: 100, secs: 30, rate: 100, delay: 20, chase: true }] });
  run(p, s, w, 0.5); assert.ok(p.statusEffects.blind && p.hp === 10000 && w.distance === 4); run(p, s, w, 0.5); assert.strictEqual(w.distance, 3, '스킬을 못 쓰면 다가온다');
// 6-1. 드래곤 브레스: 공격력의 100×레벨 %·명중 2배, 다크 브레스는 절반이 헛나가고 지금 HP의 일부
{
  const at = n => Object.values(monsters).find(m => m.name === n).inflict.filter(e => e.skill.includes('브레스')).map(e => [e.skill, e.mul || e.hpPct, e.rate, e.delay]);
  assert.deepStrictEqual(at('드라코'), [['파이어 브레스', 3, 5, 5]]); assert.deepStrictEqual(at('디타르데우르스'), [['파이어 브레스', 5, 5, 5], ['다크 브레스', 50, 5, 5]]);
  assert.deepStrictEqual(at('하이드로랜서'), [['다크 브레스', 25, 5, 5]]); assert.deepStrictEqual(at('니드호그의 그림자'), [['다크니스 브레스', 10, 100, 35], ['파이어 브레스', 5, 100, 15]]);
  assert(!html.includes('m.race === "용족"'));
  const fire = { skill: '파이어 브레스', kind: 'hit', rate: 100, delay: 5, elem: '화속성', mul: 3, hitPct: 100 }, dark = { skill: '다크 브레스', kind: 'magic', rate: 100, delay: 5, elem: '암속성', hpPct: 25, fail: 50 };
  const lost = (inf, roll, st, o, pl) => { const p = P(pl); run(p, S({ ...s, ...st }), mob({ atk: 100, inflict: [inf], ...o }), roll); return 10000 - p.hp; };
  assert.strictEqual(lost(fire, 0.5), 300); assert.strictEqual(lost(fire, 0.5, { cardElemReduce: { 화속성: 50 } }), 150); assert.strictEqual(lost({ ...fire, chase: true }, 0.5, { cardRangedDmgReduce: 50 }, { distance: 4 }), 150); assert.strictEqual(lost(fire, 0.5, { cardRangedDmgReduce: 50 }), 300, '3칸 안은 근거리');
  assert.strictEqual(lost(fire, 0.5, { hardDef: 50, softDef: 10 }), 140, '물리 방어를 받는다'); assert.strictEqual(lost({ ...fire, chase: true }, 0.5, {}, { distance: 4 }, { statusEffects: { pneuma: { turns: 9 } } }), 0, '뉴마가 막는다');
  assert.strictEqual(lost(fire, 0.5, {}, { hit: 50 }), 300, '명중률 30%가 60%로'); assert.strictEqual(lost(fire, 0.7, {}, { hit: 50 }), 0);
  assert.strictEqual(lost(dark, 0.5), 2500); assert.strictEqual(lost(dark, 0.49), 0, '절반은 헛나간다'); assert.strictEqual(lost(dark, 0.5, { hardMDef: 20 }), 2000, '마법 방어를 받는다');
}
// 6-2. 시전: 걸린 시간만큼 멈추고, 끊기는 기술은 맞으면 끊기며, 대기는 끝난 때부터 같은 이름 전체에 걸린다
{
  const slow = { skill: '파이어 볼트', kind: 'magic', elem: '화속성', mul: 1, hits: 3, rate: 100, delay: 5, cast: 2, cut: true };
  let m = mob({ int: 0, inflict: [slow] }), p = P(); m.int = undefined;
  run(p, s, m, 0.5); assert.ok(m._cast && p.hp === 10000); run(p, s, m, 0.5); assert.ok(m._cast && p.hp === 10000);
  run(p, s, m, 0.5); assert.ok(!m._cast); assert.strictEqual(p.hp, 10000 - 150, '공격력 50 × 3연타(INT를 모르는 몬스터)');
  assert.strictEqual(m._skillCd['파이어 볼트'], 8000);
  m = mob({ inflict: [slow] }); p = P(); run(p, s, m, 0.5); m.currentHp -= 1; const r = run(p, s, m, 0.5); assert.ok(!m._cast && r.logs.includes('끊겼습니다') && p.hp === 9950, '끊기면 그 차례에 평타를 친다');
  m = mob({ inflict: [{ ...slow, cut: false }] }); p = P(); run(p, s, m, 0.5); m.currentHp -= 1; run(p, s, m, 0.5); assert.ok(m._cast, '끊기지 않는 기술');
  m.statusEffects.stun = 5; run(p, s, m, 0.5); assert.ok(!m._cast, '기절하면 끊긴다');
}
// 6-3. 강화·회복·자폭·흡수
{
  const up = o => mob({ _clock: 0, _buffs: Object.fromEntries(Object.entries(o).map(([k, v]) => [k, { until: 1e9, ...v }])), agi: 20, flee: 70, mdef: 50, def: 40, int: 0, vit: 0 });
  assert.strictEqual(F.mobAtk(up({ mobPower: {} })), 150); assert.strictEqual(F.mobHit(up({ mobPower: {} })), 400); assert.strictEqual(F.mobFlee(up({ mobAgile: {} })), 140); assert.strictEqual(F.mobFlee(up({ mobIncAgi: { v: 12 } })), 82);
  assert.strictEqual(F.mobDelayMul(up({ mobQuicken: { v: 40 }, mobAdrenaline: {} })), 0.6); assert.strictEqual(F.mobHardDef(up({ mobKeep: {} }), 5), 90); assert.strictEqual(F.mobHardDef(up({ mobStoneSkin: { v: 100 } }), 40), 80);
  assert.strictEqual(F.mobMagicDef(up({ mobStoneSkin: { v: 60 } }), S()).hard, 20); assert.deepStrictEqual([F.mobElem(up({ mobElement: { v: '성속성', lv: 3 } })), F.mobElemLv(up({ mobElement: { v: '성속성', lv: 3 } }))], ['성속성', 3]);
  const ward = (k, magic, far) => F.mobWard(up({ [k]: {} }), 800, magic, far);
  assert.deepStrictEqual([ward('mobBarrier'), ward('mobAssumptio', true), ward('mobDefender', false, true), ward('mobDefender', false, false), ward('mobDefender', true, true), ward('mobPneuma', false, true), ward('mobPneuma', true, true)], [1, 400, 100, 800, 800, 0, 800]);
  assert.strictEqual(F.rollWeaponHit({ guard: 100, crit: 100, hit: 100 }), 'miss'); assert.deepStrictEqual(F.removableBuffs(up({ mobKeep: {}, mobPower: {} })), ['mobKeep']);
  const boss = up({}); F.castMobSelf(boss, { skill: '파워 업', buff: 'mobPower', secs: 5 }, () => {}); assert.ok(F.mobBuff(boss, 'mobPower')); boss._clock = 5000; assert.strictEqual(F.mobBuff(boss, 'mobPower'), null, '5초 뒤 끝난다');
  const hurt = mob({ currentHp: 100, int: 30 }); assert.strictEqual(F.castMobSelf(hurt, { skill: '힐', heal: 5 }, () => {}), 440); assert.strictEqual(F.castMobSelf(hurt, { skill: '힐', heal: 11 }, () => {}), 460);
  const friend = mob({ currentHp: 10 }), priest = mob({ int: 30, inflict: [{ skill: '힐', kind: 'self', heal: 1, rate: 100, delay: 5, ally: 50 }] }), e = F.rollMobInflict(priest, false, () => 0, { mobs: [priest, friend] });
  F.castMobSelf(priest, e, () => {}); assert.strictEqual(friend.currentHp, 130); assert.strictEqual(F.rollMobInflict({ ...priest, _skillCd: {} }, false, () => 0, { mobs: [priest] }), null, '다친 동료가 없으면 쓰지 않는다');
  let p = P(), m = mob({ currentHp: 400, inflict: [{ skill: '자폭', kind: 'misc', elem: '화속성', boom: true, rate: 100, delay: 5 }] }); run(p, S({ ...s, hardDef: 99, softDef: 500 }), m, 0.99); assert.deepStrictEqual([p.hp, m.currentHp, m.expShare], [9600, 0, 0.75], '남은 HP만큼 방어와 회피를 무시하고, 경험치는 입힌 몫 60%에 25%를 얹는다');
  p = P(); m = mob({ currentHp: 400, inflict: [{ skill: '블러드 드레인', kind: 'hit', mul: 2, sure: true, drain: true, rate: 100, delay: 5 }] }); run(p, s, m, 0.5); assert.deepStrictEqual([p.hp, m.currentHp], [9900, 500]);
  m = mob({ _buffs: { mobReflect: { v: 40, until: 1e9 } } }); p = P(); assert.strictEqual(F.mobReflectBack(p, m, { physical: true, far: false, hit: new Map([[m, 100]]) }, () => {}), 40); assert.strictEqual(F.mobReflectBack(p, m, { physical: true, far: true, hit: new Map([[m, 100]]) }, () => {}), 0); assert.strictEqual(p.hp, 9960);
}
// 6-4. 계기가 있어야 쓰는 기술, 선공 몬스터의 첫 기술, 동료 수, 닿는 거리
{
  const e = { skill: '뉴마', kind: 'self', buff: 'mobPneuma', secs: 10, rate: 100, delay: 0, when: 'far' }, m = mob({ inflict: [e] }), roll = (x, c, ctx) => F.rollMobInflict(x, c, () => 0, ctx);
  assert.strictEqual(roll(m, false), null); assert.strictEqual(roll(m, false, { events: ['cast'] }), null); assert.strictEqual(roll(m, false, { events: ['배쉬', 'far'] }), e);
  const world = { act: { name: '배쉬', far: false, hit: new Map([[m, 5]]) }, wallHit: new Set([m]), cast: { id: 7 } }; m.entityId = 7;
  assert.deepStrictEqual(F.mobEvents(m, world), ['배쉬', '화이어 월', 'cast']); assert.deepStrictEqual(F.mobEvents(m, { ...world, act: null }), [], '시전은 한 번만 알아챈다');
  const first = mob({ inflict: [{ skill: 'a', kind: 'only', rate: 100, delay: 0, angry: true }, { skill: 'b', kind: 'only', rate: 100, delay: 0 }] }); assert.strictEqual(roll(first, false).skill, 'a'); first.provoked = true; assert.strictEqual(roll(first, false).skill, 'b');
  const crowd = mob({ inflict: [{ skill: 'c', kind: 'hit', rate: 100, delay: 0, crowd: 2 }] }); assert.strictEqual(roll(crowd, false, { foes: 1 }), null); assert.ok(roll(crowd, false, { foes: 2 }));
  const reach = mob({ distance: 6, inflict: [{ skill: 'd', kind: 'only', rate: 100, delay: 0, chase: true, reach: 5 }] }); assert.strictEqual(roll(reach, true), null); reach.distance = 5; reach._clock = 1000; assert.ok(roll(reach, true));
  assert.strictEqual(F.rollOwnSkill(mob({}), () => 0), null, '원작 몬스터는 게임 자체 기술을 쓰지 않는다'); assert.strictEqual(F.rollOwnSkill(mob({ ownSkill: true, element: '화속성' }), () => 0).skill, '파이어 어택');
}
// 6-5. 피해 공식: 마법 공격력, 지진(방어 무시), 둘을 더하는 그랜드 다크니스, 덧붙는 피해
{
  const d = { hard: 50, soft: 10, mhard: 50, msoft: 10 }, hit = (e, o) => F.mobSkillHit(mob({ atk: 100, int: 70, ...o }), e, d, 1000, () => 0.5).dealt;
  const matk = 70 + 100 + Math.floor(0.5 * 97); assert.strictEqual(hit({ kind: 'magic', mul: 1, hits: 2 }), (Math.floor(matk / 2) - 10) * 2); assert.strictEqual(hit({ kind: 'magic', mul: 10, hits: 3, base: 'atk', noDef: true }), 3000);
  assert.strictEqual(hit({ kind: 'magic', mul: 2, base: 'both' }), (40 + Math.floor(matk / 2) - 10) * 2); assert.strictEqual(hit({ kind: 'hit', mul: 1, plus: 30 }), 70); assert.strictEqual(hit({ kind: 'misc', flat: 30 }), 30); assert.strictEqual(hit({ kind: 'hit', mul: 0.75, noDef: true }), 75);
}
// 6-6. 약화: 민첩성 감소·SP·혼수·디스펠·렉스 에테르나
{
  const cast = (e, pl, st, r) => { const p = P(pl); F.castMobInflict(p, S(st), { lv: 50, int: 50, name: 'x' }, e, DB, () => {}, () => r || 0); return p; };
  const dec = { mark: 'decAgi', chance: 53, secs: 20, v: 3 }; assert.deepStrictEqual(cast(dec, { statusEffects: { agility: { turns: 9 } } }).statusEffects, { decAgi: { turns: 20, v: 3 } }); assert.ok(!cast(dec, {}, {}, 0.74).statusEffects.decAgi); assert.ok(!cast(dec, {}, { hardMDef: 50 }, 0.4).statusEffects.decAgi);
  assert.strictEqual(cast({ spPct: 20 }).sp, 400); const c = cast({ coma: true, chance: 55 }); assert.deepStrictEqual([c.hp, c.sp], [1, 1]); assert.strictEqual(cast({ coma: true, chance: 55 }, {}, {}, 0.55).hp, 10000);
  assert.deepStrictEqual(Object.keys(cast({ dispel: true, chance: 100 }, { statusEffects: { blessing: {}, food_str: {}, cpArmor: {}, bragi: {} } }).statusEffects), ['food_str', 'cpArmor', 'bragi']);
  const p = P({ statusEffects: { lexDoom: { turns: 9 } } }); run(p, s, mob({}), 0.5); assert.strictEqual(p.hp, 9900); assert.ok(!p.statusEffects.lexDoom);
  assert.strictEqual(F.healPowerMul({ healCut: 40, itemEffects: { combat: {} } }, '힐', true), 0.6); assert.strictEqual(F.healPowerMul({ healCut: 40, itemEffects: { combat: {} } }, '힐'), 1); assert.strictEqual(F.itemHealMul({ healCut: 40 }, '빨간포션'), 0.6);
  assert.strictEqual(F.skillTiming('유피텔 썬더', 1, { slowCast: 100, castReduction: 0 }).cast, 5000);
}
}

// 7. 연결: 침묵·행동 불능·치료
assert.ok(html.includes("if(!bledOut&&!manualOverride&&!playerHeldBy(p)&&autoPotion(s))"));
assert.match(html,/if\(se\.silence\|\|se\.berserk\)\{[^}]*return null;/);
assert.ok(html.includes("let dd = bledOut || p.hp<=0 || runMonsterTurn(p, castingStats(s,combatWorld.cast));") && html.includes('clearPlayerBad(p);'));
assert.ok(!html.includes('"confusion"]') && !fs.readFileSync(path.join(root, 'source/data/db-items.json'), 'utf8').includes('"blind", "confusion"'));
Object.keys(F.PLAYER_MARKS).forEach(k => assert.ok(new RegExp('\\n  ' + k + ': +\\{ emoji').test(html), k));
F.PLAYER_BAD_KEYS.forEach(k => assert.ok(statusEffects[k] && new RegExp('\\n  ' + k + ': +\\{ emoji').test(html), k));
console.log('OK - 몬스터 기술과 상태이상');
