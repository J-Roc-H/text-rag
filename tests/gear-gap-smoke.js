'use strict';
// 원작 대조 때 「아직 작동 안 함」으로 남겨 두었던 장비 효과가 실제로 작동하는지 (소스 함수를 그대로 실행)
const assert = require('assert'), fs = require('fs'), path = require('path');
const { extractFunction, extractBetween, runCalcStats, makeDB, makePlayer, items } = require('./_item-effect-harness.js');
const root = path.join(__dirname, '..');
const html = fs.readFileSync(path.join(root, 'source/template.html'), 'utf8').replace(/\r\n/g, '\n');
const src = fs.readFileSync(path.join(root, 'source/item-effects.js'), 'utf8');
const statusEffects = JSON.parse(html.match(/id="db-status"[^>]*>([\s\S]*?)<\/script>/)[1]);
const elementMatrix = JSON.parse(html.match(/id="db-element"[^>]*>([\s\S]*?)<\/script>/)[1]);
const names = 'castItemSpell,CARD_SPELLS,triggerCardHurt,triggerWeaponCardHit,triggerItemEffects,getCardKillDrops,resolveCardMagicDefense,applyIncomingItemReduction,armorChangeDamage,applyMobStatus,mobAtk,mobSoftDef,mobHardDef,mobDelayMul,monsterAttackTime,mobJoint,JOINT,rollBoxPool,physicalCardDamage';
const G = { battles: [] }, log = () => {}, close = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, `${a} != ${b}`);
const F = new Function('Date', 'G', src + '\nreturn {' + names + '};')({ now: () => 1e6 }, G);
const DB = Object.assign(makeDB(items), { statusEffects, elementMatrix });
const mob = o => Object.assign({ name: '표적', race: '동물', element: '무속성', size: '중형', lv: 50, hp: 1e6, maxHp: 1e6, currentHp: 1e6, atk: 200, str: 0, agi: 0, vit: 0, int: 0, dex: 0, luk: 1, def: 0, softDef: 0, range: 1, distance: 1, statusEffects: {} }, o);
const slotOf = n => ({ 무기: '무기', 방패: '방패', 갑옷: '갑옷' })[items[n].type] || items[n].type;
function wear(item, refine, over) {
  const p = Object.assign(makePlayer(), { hp: 1000, maxHp: 5000, sp: 10, maxSp: 500, statusEffects: {}, weaponElement: '무속성' }, over || {});
  p.equip = {}; if (item) p.equip[slotOf(item)] = (refine ? '+' + refine + ' ' : '') + item;
  return { p, s: runCalcStats(DB, { player: p }) };
}
const spells = (s, ev) => s.itemEffects.events[ev].filter(e => /autoSpell|hurtSpell/.test(e.kind)).map(e => [e.skill, e.lv, e.rate]);
const lost = (m, f) => { const a = m.currentHp; f(); return a - m.currentHp; };

// 1. 장비마다 적힌 스킬·레벨·확률 (제련도 조건, 제련도=레벨)
{
  const at = (n, r) => spells(wear(n, r).s, 'onHit'), hurt = (n, r) => spells(wear(n, r).s, 'onDamaged');
  assert.deepStrictEqual(at('야수의 발톱', 8), [['치명적인 상처', 1, 0.1]]); assert.deepStrictEqual(at('야수의 발톱', 9), [['치명적인 상처', 2, 0.1]]);
  assert.deepStrictEqual(at('헌팅스피어'), [['조인트 비트', 3, 0.1]]); assert.deepStrictEqual(at('드릴 카타르'), [['풀 스트립', 1, 0.15]]);
  assert.deepStrictEqual(at('전기 뱀장어'), [['유피텔 썬더', 3, 0.02]]); assert.deepStrictEqual(at('전기 뱀장어', 7)[1], ['애로우 발칸', 7, 0.05]);
  assert.deepStrictEqual(hurt('트라이앵글 룬 캡', 6), [['매직 미러', 7, 0.15]]); assert.deepStrictEqual(hurt('트라이앵글 룬 캡', 7), [['매직 미러', 8, 0.15]]);
  assert.ok(hurt('링 오브 레조넌스').some(e => e[0] === '아숨프티오' && e[1] === 3));
}
// 2. 무기 스킬의 피해 배율: 치명 100 / 펄스 500 / 스프레드 200 / 뱀파이어 200·300 / 발칸 100×(2+Lv)
{
  const { p, s } = wear('드릴 카타르'), base = s.baseAtk + s.weaponAtk, t = mob(); G.battles = [t];
  p.statusEffects={...p.statusEffects,maximizePower:{},weaponPerfect:{}}; // 배율 시험은 무기 변동과 크기 페널티를 고정한다.
  const hit = (n, lv) => lost(t, () => F.CARD_SPELLS[n](p, s, t, lv, DB, () => 0));
  for (const [n, lv, pct] of [['치명적인 상처', 1, 100], ['펄스 스트라이크', 5, 500], ['스프레드 어택', 6, 200], ['뱀파이어 기프트', 1, 200], ['뱀파이어 기프트', 2, 300], ['애로우 발칸', 7, 900]])
    assert.strictEqual(hit(n, lv), Math.floor(base * pct / 100), n + lv);
  assert.strictEqual(hit('프레셔', 2), 1100);
  const hard = mob({ softDef: 9999, element: '유령속성' }); G.battles = [hard]; assert.strictEqual(lost(hard, () => F.CARD_SPELLS['프레셔'](p, s, hard, 2, DB)), 1100, '방어·속성을 무시');
}
// 3. 범위: 플레이어 둘레 / 맞은 적 둘레
{
  const { p, s } = wear('드릴 카타르'), ms = [1, 3, 6, 8].map(d => mob({ distance: d })), who = f => { ms.forEach(m => { m.currentHp = 1e6; m.statusEffects = {}; }); G.battles = ms; f(); return ms.filter(m => m.currentHp < 1e6 || m.statusEffects.bleeding).map(m => m.distance); };
  assert.deepStrictEqual(who(() => F.CARD_SPELLS['펄스 스트라이크'](p, s, ms[0], 5, DB)), [1, 3, 6]);
  assert.deepStrictEqual(who(() => F.CARD_SPELLS['스프레드 어택'](p, s, ms[1], 6, DB)), [1, 3]);
  assert.deepStrictEqual(who(() => F.CARD_SPELLS['뱀파이어 기프트'](p, s, ms[0], 1, DB)), [1, 3]);
  assert.deepStrictEqual(who(() => F.CARD_SPELLS['와이드 블리딩'](p, s, ms[0], 1, DB, () => 0)), [1]);
  assert.deepStrictEqual(who(() => F.CARD_SPELLS['와이드 블리딩'](p, s, ms[0], 2, DB, () => 0)), [1, 3]);
  const v = wear('죽음의 인도자'); v.p.hp = 10; G.battles = [mob()]; const r = F.CARD_SPELLS['뱀파이어 기프트'](v.p, v.s, G.battles[0], 1, DB); assert.strictEqual(v.p.hp, Math.min(v.p.maxHp, 10 + r.sum), '준 피해만큼 회복');
  v.p.hp = 10; v.p.statusEffects.berserk = { turns: 9 }; F.CARD_SPELLS['뱀파이어 기프트'](v.p, v.s, G.battles[0], 1, DB); assert.strictEqual(v.p.hp, 10);
}
// 4. 조인트 비트: 부위별 효과, 겹침, 목은 2배+출혈, 보스에게도
{
  const { p, s } = wear('헌팅스피어'), base = s.baseAtk + s.weaponAtk, sure = s.hit = 9999, beat = (m, part) => { let i = 0; return lost(m, () => F.CARD_SPELLS['조인트 비트'](p, s, m, 3, DB, () => i++ ? 0 : part / 6 + 0.01)); };
  p.statusEffects={...p.statusEffects,maximizePower:{},weaponPerfect:{}}; // 배율 시험은 무기 변동과 크기 페널티를 고정한다.
  const m = mob({ race: '인간형', softDef: 100, vit: 10 }); G.battles = [m]; const plain = F.physicalCardDamage(base * 0.8, m, s, 100, 0, true);
  assert.strictEqual(beat(m, 0), plain); assert.strictEqual(F.mobJoint(m), F.JOINT.ankle);
  m.distance=10;
  assert.deepStrictEqual(Array.from({length:6},()=>{F.monsterAttackTime(m,{canMove:true,walkMs:200},200);return m.distance;}),[10,9,8,8,7,6],'발목 부상 이동 시간 +50%');
  beat(m, 1); close(F.mobDelayMul(m), 1.25); beat(m, 2); close(F.mobDelayMul(m), 1.35); beat(m, 3); assert.strictEqual(F.mobSoftDef(m, 100), 50);
  beat(m, 4); assert.strictEqual(F.mobSoftDef(m, 100), 25); close(F.mobAtk(m), 150);
  assert.ok(!m.statusEffects.bleeding); m.softDef = 0; assert.strictEqual(beat(m, 5), Math.floor(base * 1.6)); assert.ok(m.statusEffects.bleeding);
  const boss = mob({ bossType: '보스형', race: '인간형' }); beat(boss, 4); assert.ok(boss.statusEffects.jointBeat === 30);
  const strong = mob({ str: 75, race: '인간형' }); F.CARD_SPELLS['조인트 비트'](p, s, strong, 3, DB, () => 0); assert.ok(!strong.statusEffects.jointBeat, 'STR이 높으면 걸리지 않는다');
}
// 5. 풀 스트립: 공격 -25%, 방어 -15%, VIT 방어 -40%, 보스 면역 / 토마호크
{
  const skill = n => new Function('itemHitMsg', 'itemWeaponHit', 'applyMobStatus', 'DB', 'log', 'farShot', 'return {' + html.slice(html.indexOf(`,"${n}":{`) + 1).split('\n}}\n')[0] + '\n}}}')((e, n2, l, d) => ({ sum: d }), (p, s, t, d, pct) => pct, F.applyMobStatus, DB, log, s => s)[n];
  const st = skill('풀 스트립'), cast = (m, dex) => { const r = Math.random; Math.random = () => 0.0699; try { return st.effect({ baseLv: 50 }, { dex }, m, 1); } finally { Math.random = r; } };
  const m = mob({ dex: 50 }); cast(m, 50); assert.strictEqual(m.statusEffects.fullStrip, 90); close(F.mobAtk(m), 150); assert.strictEqual(F.mobHardDef(m, 40), 34); assert.strictEqual(F.mobSoftDef(m, 100), 60);
  const q = mob(); cast(q, 60); assert.strictEqual(q.statusEffects.fullStrip, 120, 'DEX 차이 1당 0.5초'); const boss = mob({ bossType: '보스형' }); cast(boss, 99); assert.ok(!boss.statusEffects.fullStrip);
  assert.strictEqual(skill('토마호크 던지기').effect({}, {}, m, 1).sum, 100); assert.strictEqual(wear('토마호크').s.itemEffects.skill.grantSkill['토마호크 던지기'], 1);
}
// 6. 매직 미러·스톤 스킨·안티 매직·다크 스트라이크
{
  const mir = wear('플래티넘 쉴드'), m = mob(); F.triggerCardHurt(mir.p, mir.s, m, DB, log, 10, 'physical', () => 0); assert.ok(!mir.p.statusEffects.magicMirror);
  F.triggerCardHurt(mir.p, mir.s, m, DB, log, 10, 'magic', () => 0); assert.deepStrictEqual(mir.p.statusEffects.magicMirror, { turns: 2, v: 40 });
  const back = r => { const x = mob(); return [F.resolveCardMagicDefense(100, x, mir.s, log, () => r, mir.p.statusEffects), 1e6 - x.currentHp]; };
  assert.deepStrictEqual(back(0.39), [0, 100]); assert.deepStrictEqual(back(0.41), [100, 0]); assert.strictEqual(F.resolveCardMagicDefense(100, mob(), mir.s, log, () => 0, {}), 100);
  const w = wear('울프헤딘'); F.triggerCardHurt(w.p, w.s, m, DB, log, 10, 'physical', () => 0); assert.strictEqual(F.armorChangeDamage(w.p, 100, false), 80); assert.strictEqual(F.armorChangeDamage(w.p, 100, true), 120);
  const a = wear('미스릴 마법망토'); F.triggerCardHurt(a.p, a.s, m, DB, log, 10, 'magic', () => 0); assert.strictEqual(F.armorChangeDamage(a.p, 100, false), 120); assert.strictEqual(F.armorChangeDamage(a.p, 100, true), 80); assert.strictEqual(F.armorChangeDamage({}, 100, true), 100);
  const d = wear('강령술사의 두건'), t = mob(); assert.strictEqual(lost(t, () => F.triggerCardHurt(d.p, d.s, t, DB, log, 10, 'magic', () => 0)), Math.floor(d.s.matk) * 3);
}
// 7. 나머지 한 가지씩
{
  const pi = wear('스태프 오브 피어싱', 5).s.itemEffects.combat.mdefIgnorePct; assert.deepStrictEqual(pi, { 일반: 15, 보스: 15 });
  assert.strictEqual(wear('궁그닐').s.itemEffects.combat.perfectHitPct, 25); assert.strictEqual(wear('RJC 꽃의 카츄사').s.itemEffects.combat.skillCast['헤븐즈 드라이브'], -25);
  const e = wear('엘리스인형'); F.triggerWeaponCardHit(e.p, e.s, mob(), DB, log, false, null, () => 0); assert.ok(e.p.statusEffects.sleep);
  const e2 = wear('엘리스인형'); F.triggerWeaponCardHit(e2.p, e2.s, mob(), DB, log, false, null, () => 0.002); assert.ok(!e2.p.statusEffects.sleep);
  const f = wear('링 오브 플레임로드'); f.p.statusEffects = {}; F.CARD_SPELLS['정신구 한꺼번에 모으기'](f.p); assert.strictEqual(f.p.statusEffects.spiritSphere, 5);
  const drops = (n, o) => F.getCardKillDrops(mob(o), wear(n, 0, { str: 80 }).s);
  assert.deepStrictEqual(drops('마력 깃든 돌', { name: '나가' }), [['빛나는 수정', 0.7]]); assert.deepStrictEqual(drops('마력 깃든 돌'), []);
  assert.deepStrictEqual(drops('루나칼리고', { race: '식물' }), [['녹색의 샐러드', 5]]); assert.deepStrictEqual(drops('크리스마스 카드'), [['백지 카드', 10]]);
}
// 8. 새 아이템: 성속성 갑옷, 내성, 부쉬 드 노엘, 과자주머니
{
  const on = se => wear(null, 0, { statusEffects: se }).s, base = on({}), take = (s, element) => F.applyIncomingItemReduction(100, { element, elementMatrix, kind: 'magic' }, s);
  assert.strictEqual(take(on({ armorResist: { turns: 9, v: 20 } }), '화속성'), 80); assert.strictEqual(take(on({ armorResist: { turns: 9, v: 20 } }), '암속성'), 100);
  close(take(on({ holyArmor: { turns: 9, v: '성속성' } }), '암속성'), Math.max(0, elementMatrix[1]['암속성']['성속성'])); assert.strictEqual(take(base, '암속성'), 100);
  const n = on({ noelCake: { turns: 9, v: 3 } }); assert.ok(n.maxHp > base.maxHp && n.hit >= base.hit); assert.strictEqual(n.crit, base.crit + 7);
  assert.strictEqual(on({ food_hit: { turns: 9, v: 30 } }).hit, base.hit + 30); assert.strictEqual(on({ food_flee: { turns: 9, v: 30 } }).flee, base.flee + 30);
  const bag = items['과자주머니']; bag.boxPool.forEach(([k]) => assert.ok(items[k] && !items[k]._stub, k)); assert.strictEqual(bag.boxPool.reduce((a, x) => a + x[1], 0), 48);
  assert.deepStrictEqual(F.rollBoxPool(bag.boxPool, 3, () => 0), ['사탕', '사탕', '사탕']); assert.deepStrictEqual(F.rollBoxPool(bag.boxPool, 1, () => 0.9999), ['무지개떡']);
  Object.values(items).forEach(i => [].concat(i.buff || []).forEach(b => assert.ok(html.includes('\n  ' + b.key + ':'), b.key)));
}
console.log('OK - 남아 있던 장비 효과: 자동 시전 13종·풀 스트립·토마호크·필중·부작용·드롭·새 아이템');
