'use strict';
// 몬스터에게 걸리는 독·저주·침묵·혼란·암흑·출혈이 원작(rAthena pre-re status.cpp) 규칙대로 작동하는지 검증한다.
const assert = require('assert');
const fs = require('fs'), path = require('path');
const { html, extractFunction, items } = require('./_item-effect-harness');
const src = fs.readFileSync(path.join(__dirname, '..', 'source', 'item-effects.js'), 'utf8');
let now = 1000000;
const F = new Function('Date', src + '\nreturn { applyMobStatus, tickMobStatus, mobAtk, mobHit, mobFlee, mobCanCast, mobCanApproach, physicalCardDamage, triggerItemEffects, triggerCardHurt, MOB_STATUS_DEF };')({ now: () => now });
const mob = o => Object.assign({ name: '표적', lv: 50, hp: 10000, currentHp: 10000, atk: 1000, hit: 100, flee: 101, def: 40, softDef: 41, vit: 0, int: 0, luk: 10, str: 0, statusEffects: {} }, o);
const on = (m, k, o) => F.applyMobStatus(m, k, Object.assign({ srcLv: 50, random: () => 0 }, o));
const pass = (m, sec) => { for (let i = 0; i < sec; i++) { now += 1000; F.tickMobStatus(m, () => {}, () => 0); } };

// 지속시간: 몬스터의 독은 30초 - VIT당 0.2초
assert.strictEqual(on(mob(), 'poison'), 30);
assert.strictEqual(on(mob({ vit: 50 }), 'poison'), 20);
assert.strictEqual(on(mob({ luk: 0 }), 'silence'), 30);
assert.strictEqual(on(mob({ vit: 50, luk: 0 }), 'silence', { random: () => 0 }), 15);
assert.strictEqual(on(mob({ luk: 1 }), 'curse'), 30);
assert.strictEqual(on(mob({ luk: 0 }), 'curse'), 0, 'LUK 0은 저주 면역');
console.log('OK - 지속시간과 LUK 0 저주 면역');

// 확률: VIT 50이면 절반, 레벨이 10 낮으면 1%p 더 잘 걸림
const edge = (o, k, opt, p) => { assert.ok(on(mob(o), k, Object.assign({ random: () => p - 0.0002 }, opt)) > 0); assert.strictEqual(on(mob(o), k, Object.assign({ random: () => p + 0.0002 }, opt)), 0); };
edge({ vit: 50, luk: 0 }, 'poison', { chance: 0.4 }, 0.2);
edge({ lv: 40, luk: 0 }, 'poison', { chance: 0.4 }, 0.41);
edge({ vit: 30, int: 30, luk: 0 }, 'blind', { chance: 0.5 }, 0.35);
assert.strictEqual(on(mob({ isMvp: true }), 'poison'), 0, '보스 면역');
assert.strictEqual(on(mob({ currentHp: 0 }), 'poison'), 0);
{ const m = mob(); on(m, 'poison'); pass(m, 5); assert.strictEqual(on(m, 'poison'), 0, '걸린 동안 갱신 안 됨'); assert.strictEqual(m.statusEffects.poison, 25); }
console.log('OK - 저항 확률·보스 면역·중복 부여');

// 독: 초당 2+0.5%, HP 25%에서 멈춤, 물리 방어 25% 감소
{ const m = mob(); on(m, 'poison'); pass(m, 1); assert.strictEqual(m.currentHp, 10000 - 52); pass(m, 40); assert.strictEqual(m.currentHp, 10000 - 52 * 30); assert.ok(!('poison' in m.statusEffects)); }
{ const m = mob({ currentHp: 2520 }); on(m, 'poison'); pass(m, 30); assert.strictEqual(m.currentHp, 2468, '25% 아래에서는 더 깎지 않음'); }
{ const m = mob(); const a = F.physicalCardDamage(1000, m, {}, 41, 40, true); on(m, 'poison'); const b = F.physicalCardDamage(1000, m, {}, 41, 40, true); assert.strictEqual(a, Math.floor(959 * 0.6)); assert.strictEqual(b, Math.floor(970 * 0.7)); assert.strictEqual(m.def, 40, '원래 방어력은 건드리지 않음'); }
// 출혈: 10초마다 200~799, 죽이지 않음
{ const m = mob(); on(m, 'bleeding'); pass(m, 9); assert.strictEqual(m.currentHp, 10000); pass(m, 1); assert.strictEqual(m.currentHp, 9800); m.currentHp = 50; pass(m, 20); assert.strictEqual(m.currentHp, 1); }
// 사냥을 멈춰 둔 시간은 최대 5초
{ const m = mob(); on(m, 'poison'); now += 3600e3; F.tickMobStatus(m, () => {}); assert.strictEqual(m.statusEffects.poison, 25); }
console.log('OK - 독·출혈 피해와 시간');

{ const m = mob(); on(m, 'curse'); assert.strictEqual(F.mobAtk(m), 750); assert.deepStrictEqual([1, 2, 3, 4, 5].map(() => F.mobCanApproach(m)), [false, false, false, true, false]); }
{ const m = mob(); on(m, 'blind'); assert.strictEqual(F.mobHit(m), 75); assert.strictEqual(F.mobFlee(m), 76); }
{ const m = mob(); on(m, 'silence'); assert.strictEqual(F.mobCanCast(m), false); pass(m, 30); assert.strictEqual(F.mobCanCast(m), true); }
{ const m = mob(); on(m, 'confusion'); assert.ok(m.statusEffects.chaos); assert.strictEqual(F.mobCanApproach(m), false); }
{ const m = mob(); assert.deepStrictEqual([F.mobAtk(m), F.mobHit(m), F.mobFlee(m), F.mobCanCast(m), F.mobCanApproach(m)], [1000, 100, 101, true, true]); F.tickMobStatus(m, () => {}, () => { throw Error('난수 호출'); }); }
console.log('OK - 저주·암흑·침묵·혼란');

// 연결: 직접 대입이 다시 생기면 저항·면역·시간 처리를 건너뛴다
const direct = html.match(/\b[tm]\.statusEffects\.(poison|curse|silence|chaos|confusion|blind|bleeding)\s*=[^=]/g);
assert.strictEqual(direct, null, '몬스터 상태는 applyMobStatus로만 건다: ' + direct);
const turn = extractFunction(html, 'function runMonsterTurn(p, s){');
['tickMobStatus(m', 'mobHit(m)', 'mobAtk(m)', 'mobCanCast(m)', 'mobCanApproach(m)'].forEach(x => assert.ok(turn.includes(x), x));
assert.ok(html.includes('s.hit-mobFlee(t)'));
{ const m = mob(); F.triggerCardHurt({ hp: 1, lv: 50 }, { itemEffects: { events: { onDamaged: [{ kind: 'hurtStatus', se: 'blind', chance: 1, turns: 30 }] }, combat: {} } }, m, {}, () => {}, 10, 'physical', () => 0); assert.ok(m.statusEffects.blind > 0); }
Object.values(items).forEach(v => { if (v.hitEffect && F.MOB_STATUS_DEF[v.hitEffect.se]) assert.strictEqual(v.hitEffect.turns, F.MOB_STATUS_DEF[v.hitEffect.se].secs); });
console.log('ALL TESTS PASS - mob-status-smoke');
