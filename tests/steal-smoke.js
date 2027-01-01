'use strict';
// 스틸·스내쳐: 원작 pc_steal_item / RG_SNATCHER (2026-12-31)
const assert = require('assert'), vm = require('vm'), { extractFunction, html, items } = require('./_item-effect-harness');
const effects = require('fs').readFileSync(require.resolve('../source/item-effects.js'), 'utf8');
const rolls = []; let calls = 0;
const c = { DB: { items }, G: {}, isBossType: m => !!m.bossType, recordCombatEvent() {}, mobHeldBy: m => (m.statusEffects || {}).stun > 0 ? 'stun' : '', next: () => { calls++; return rolls.length ? rolls.shift() : 0.999999; } };
vm.createContext(c); vm.runInContext('Math.random=()=>next();' + extractFunction(effects,'function stealChance(') + extractFunction(html, 'function stealItem(p, s, t, lv){') + ';this.steal=stealItem;', c);
const mob = o => Object.assign({ name: '시험', dex: 20, drops: { '젤로피': 50, '나이프': 1, '포링 카드': 0.04 }, statusEffects: {} }, o), p = () => ({ inventory: {} });
const run = (t, dex, lv, ...r) => { rolls.length = 0; rolls.push(...r); calls = 0; const q = p(), got = c.steal(q, { dex }, t, lv); return { got, inv: q.inventory, calls, t }; };

// 1. 확률 = 드롭률 × (DEX 차이/2 + 레벨×6 + 4)%. DEX 60 대 20·Lv10이면 84% → 젤로피 42%, 나이프 0.84%
assert.strictEqual(run(mob(), 60, 10, 0.4199).got, '젤로피'); assert.strictEqual(run(mob(), 60, 10, 0.4201).got, '');
assert.match(run(mob(), 60, 10, 0.9, 0.0083).got, /^나이프/); assert.strictEqual(run(mob(), 60, 10, 0.9, 0.0085).got, '');
assert.strictEqual(run(mob(), 1, 1, 0).got, '젤로피', '20 낮으면 (−19/2→−9)+10 = 1%'); assert.strictEqual(run(mob({ dex: 23 }), 1, 1, 0).got, '', '1% 미만이면 실패');
// 2. 카드는 굴리지도 않는다
{ const r = run(mob({ drops: { '포링 카드': 100 } }), 99, 10, 0, 0); assert.strictEqual(r.got, ''); assert.strictEqual(r.calls, 0); }
// 3. 한 번에 하나, 한 마리에 한 번. 실패한 몬스터는 다시 시도할 수 있다
{ const t = mob(), a = run(t, 60, 10, 0, 0); assert.deepStrictEqual(a.inv, { 젤로피: 1 }); assert.strictEqual(run(t, 60, 10, 0).got, ''); const f = mob(); run(f, 60, 10); assert.strictEqual(run(f, 60, 10, 0).got, '젤로피'); }
// 4. 보스·부하·행동 불능은 못 훔친다. 부하는 소환할 때 표시한다
for (const o of [{ bossType: '보스형' }, { isSlave: true }, { statusEffects: { stun: 3 } }, { statusEffects: { stoneWait: 2 } }]) assert.strictEqual(run(mob(o), 99, 10, 0).got, '');
assert.match(extractFunction(html,'function spawnMvpSlaves('),/isSlave:true,masterId:boss.entityId/);
// 5. 소켓 장비는 드롭과 같은 이름으로 들어온다
{ const k = Object.keys(items).find(x => items[x].type === '무기' && items[x].slots === 3); assert.deepStrictEqual(run(mob({ drops: { [k]: 100 } }), 99, 10, 0).inv, { [`${k} [3]`]: 1 }); }
// 6. 스내쳐 발동: (5.5 + 1.5×레벨 + 스틸 레벨)%, 활 제외
assert(html.includes(`snatchLv>0&&p.weaponType!=='활'&&Math.random()*1000<snatchLv*15+55+stealLv*10`)); assert(html.includes('let item=stealItem(p,s,t,stealLv);') && html.includes('let item=stealItem(p,s,t,slv);'));
console.log('OK - 스틸·스내쳐 원작 확률');
