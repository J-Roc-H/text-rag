'use strict';
// 약화 스킬 5종과 턴 언데드 확률은 원작(rAthena pre-re)을 따른다 (2027-01-01)
// 원작: skill.cpp skill_strip_equip·UNT_ANKLESNARE, decagi.cpp, winkofcharm.cpp, status.cpp SC_*, battle.cpp PR_TURNUNDEAD
const assert = require('assert'), fs = require('fs'), path = require('path');
const { html, extractFunction } = require('./_item-effect-harness');
const src = fs.readFileSync(path.join(__dirname, '..', 'source', 'item-effects.js'), 'utf8').replace(/^\uFEFF/, '');
const monsters = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'source', 'data', 'db-monsters.json'), 'utf8').replace(/^\uFEFF/, ''));
const skill = (n) => { const i = html.indexOf(`"${n}":{ rank`); assert(i >= 0, n); return html.slice(i, html.indexOf('\n}}', i) + 3); };
const NAMES = ['앵클 스네어', '클로즈 컨파인', '매혹의 윙크', '민첩성 감소', '스트립 헬름', '턴 언데드'];
let roll = 0, now = 1e6;
const M = Object.assign(Object.create(Math), { random: () => roll }); ['floor', 'max', 'min', 'round', 'trunc', 'abs', 'pow'].forEach((k) => { M[k] = Math[k]; });
const G = { battles: [] }, DB = { elementMatrix: JSON.parse(html.match(/id="db-element"[^>]*>([\s\S]*?)<\/script>/)[1]) };
const F = new Function('Math', 'G', 'DB', 'log', 'Date', src + '\nreturn { applyMobStatus, tickMobStatus, mobFlee, mobAgi, mobInt, mobCanCast, mobCanApproach, monsterAttackTime, mobMatk, ankleTarget, turnUndeadChance, debuffIsIdle, CHARM_RACES, _mobHas, skills: {' + NAMES.map(skill).join(',\n') + '} };')(M, G, DB, () => {}, { now: () => now });
const mob = (o) => Object.assign({ name: '시험', lv: 50, hp: 1000, maxHp: 1000, currentHp: 1000, agi: 20, flee: 70, int: 50, dex: 50, luk: 10, vit: 10, mdef: 0, race: '인간형', element: '무속성', distance: 5, statusEffects: {} }, o);
const P = () => ({ baseLv: 80, luk: 1, statusEffects: {} }), S = { int: 60, luk: 30, dex: 50, matk: 100 };
const cast = (n, t, lv, r = 0, all) => { roll = r; G.battles = all || [t]; const p = P(), out = F.skills[n].effect(p, S, t, lv); return { p, t, out, se: t.statusEffects }; };
const sec = (m, n) => { now += n * 1000; F.tickMobStatus(m, () => {}); };
const near = (a, b) => assert(Math.abs(a - b) < 1e-9, a + ' ≠ ' + b);

// 1. 앵클 스네어: 가장 가까이 다가온 적 하나만, 20초 × (1 - AGI/200), 보스형 1/5, 최소 30ms × (레벨+100)
{ const a = mob({ distance: 1 }), b = mob({ distance: 3 }), c = mob({ distance: 5 }); cast('앵클 스네어', a, 5, 0, [a, c, b]);
  assert.deepStrictEqual([a, b, c].map((m) => m.statusEffects.ankle || 0), [0, 18, 0]); assert(!F.mobCanApproach(b) && F.mobCanApproach(c));
  sec(b, 5); sec(b, 5); assert.strictEqual(b.statusEffects.ankle, 8); sec(b, 5); sec(b, 5); assert(F.mobCanApproach(b), '풀리면 다시 다가온다'); }
assert.strictEqual(cast('앵클 스네어', mob({ bossType: '보스형', agi: 0 }), 5).se.ankle, 5, '보스형 4초 → 최소 5.4초'); assert.strictEqual(cast('앵클 스네어', mob({ agi: 200 }), 5).se.ankle, 5);
assert.strictEqual(cast('앵클 스네어', mob({ distance: 1 }), 5).out.type, 'miss');
// 2. 클로즈 컨파인: 붙은 적과 10초
{ const r = cast('클로즈 컨파인', mob({ distance: 1 }), 1); assert.strictEqual(r.se.confine, 10); assert.deepStrictEqual(r.p.statusEffects.confined, { turns: 10 }); const q = cast('클로즈 컨파인', mob(), 1); assert(!q.se.confine && !q.p.statusEffects.confined); }
assert(html.includes('if(se.confined) skillFlee+=10;') && html.includes("_mobHas(m,'confine'))) delete p.statusEffects.confined"));
// 3. 매혹: 레벨 차 + 40%, 종족, 스킬만 막고 맞으면 풀린다
{ const r = cast('매혹의 윙크', mob(), 1, 0.69); assert.strictEqual(r.se.charm, 10); assert(!F.mobCanCast(r.t) && F.mobCanApproach(r.t)); r.t.currentHp -= 1; assert(F.mobCanCast(r.t), '맞으면 풀림'); }
assert(!cast('매혹의 윙크', mob(), 1, 0.71).se.charm); assert(!cast('매혹의 윙크', mob({ lv: 120 }), 1, 0).se.charm, '레벨 차 -40이면 0%'); assert(!cast('매혹의 윙크', mob({ race: '동물' }), 1).se.charm);
assert.strictEqual(cast('매혹의 윙크', mob({ bossType: '보스형' }), 1).se.charm, 10, '원작은 보스형도 걸린다');
{ const t = mob({ statusEffects: { sleep: 20 }, _holdHp: 1000, currentHp: 900 }); cast('매혹의 윙크', t, 1); assert(!F._mobHas(t, 'sleep') && F._mobHas(t, 'charm'), '맞아서 깬 수면이 되살아나지 않는다'); }
const races = new Set(Object.values(monsters).map((m) => m.race)); F.CHARM_RACES.forEach((r) => assert(races.has(r), '자료에 없는 종족 ' + r));
// 4. 민첩성 감소: 50+3Lv+(레벨+INT)/5 %, MDEF 저항, AGI -(2+Lv), 이동 25%
{ const r = cast('민첩성 감소', mob(), 5, 0); assert.strictEqual(r.se.decAgi, 80); assert.strictEqual(F.mobAgi(r.t), 13); assert.strictEqual(F.mobFlee(r.t), 63); assert.strictEqual(r.t.flee, 70, '본래 수치는 그대로');
  const far = { ...r.t, distance: 200, range: 1 }; F.monsterAttackTime(far, { canMove: true, walkMs: 1000 }, 100000); assert.strictEqual(200 - far.distance, 80); cast('민첩성 감소', r.t, 10); assert.strictEqual(F.mobAgi(r.t), 13, '겹쳐 걸리지 않는다');
  for (let i = 0; i < 16; i++) sec(r.t, 5); assert.strictEqual(F.mobFlee(r.t), 70, '끝나면 돌아온다'); }
assert(cast('민첩성 감소', mob(), 5, 0.92).se.decAgi && !cast('민첩성 감소', mob(), 5, 0.94).se.decAgi); assert(cast('민첩성 감소', mob({ mdef: 50 }), 5, 0.46).se.decAgi && !cast('민첩성 감소', mob({ mdef: 50 }), 5, 0.47).se.decAgi);
// 5. 스트립 헬름: (50×(Lv+1) + 2×DEX 차)/1000, INT -40%
{ const r = cast('스트립 헬름', mob(), 5, 0.299); assert.strictEqual(r.se.stripHelm, 150); assert.strictEqual(F.mobInt(r.t), 30); assert.deepStrictEqual([F.mobMatk(r.t, () => 0), F.mobMatk(r.t, () => 0.999)], [30 + 16, 30 + 36]); assert.deepStrictEqual([F.mobMatk(mob(), () => 0), F.mobMatk(mob(), () => 0.999)], [50 + 49, 50 + 100]); assert.strictEqual(F.mobMatk(mob({ int: 0 }), () => 0.5), 0); }
assert(!cast('스트립 헬름', mob(), 5, 0.301).se.stripHelm); assert(!cast('스트립 헬름', mob({ dex: 250 }), 5, 0).se.stripHelm); assert(html.includes('mobSkillHit(m,inf,{hard:s.hardDef,soft:s.softDef,mhard:s.hardMDef,msoft:s.softMDef},p.hp)'));
for (const n of ['클로즈 컨파인', '민첩성 감소', '스트립 헬름']) assert.deepStrictEqual(cast(n, mob({ bossType: 'MVP', distance: 1 }), 5).se, {}, n);
// 6. 턴 언데드: (20Lv + LUK + INT + 레벨 + 200 - 200×HP 비율)/1000, 최대 70%
{ const u = (hp, lv, s) => F.turnUndeadChance(P(), s || S, mob({ currentHp: hp }), lv); near(u(1000, 10), 0.37); near(u(500, 10), 0.47); near(u(1, 10), 0.57); near(u(1, 10, { int: 500, luk: 99 }), 0.7); near(u(1000, 1), 0.19); }
{ const t = mob({ element: '불사속성' }); cast('턴 언데드', t, 10, 0.36); assert.strictEqual(t.currentHp, 0); const q = mob({ element: '불사속성' }); cast('턴 언데드', q, 10, 0.38); assert(q.currentHp > 0 && q.currentHp < 1000); }
// 7. 자동 사냥은 소용없는 약화 스킬을 고르지 않는다. 전투가 읽지 않는 옛 표시는 남지 않는다
{ const t = mob({ race: '동물', distance: 1 }); for (const n of ['앵클 스네어', '매혹의 윙크', '턴 언데드']) assert(F.debuffIsIdle(n, t, [t]), n); for (const n of ['민첩성 감소', '스트립 헬름', '클로즈 컨파인', '배쉬']) assert(!F.debuffIsIdle(n, t, [t]), n); }
assert.strictEqual(html.split('debuffIsIdle(sn,t,G.battles)').length - 1, 2, '공격과 강화 스킬을 고르는 두 곳'); assert(!/rooted|slowAgi/.test(html + src));
console.log('OK - 약화 스킬 5종과 턴 언데드 확률');
