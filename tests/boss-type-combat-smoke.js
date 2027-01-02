'use strict';
// 보스형의 전투 특성은 원작 표시(bossType)를 따른다. HP나 「맵 보스로 나온 개체」(isMvp)로 짐작하지 않는다 (2027-01-01)
// 원작: mob.cpp CLASS_BOSS → MD_STATUSIMMUNE, status.yml BossResist, pc.cpp pc_steal_item, battle.cpp PR_TURNUNDEAD
const assert = require('assert'), fs = require('fs'), path = require('path');
const { html, extractFunction, items } = require('./_item-effect-harness');
const read = (...f) => fs.readFileSync(path.join(__dirname, '..', 'source', ...f), 'utf8').replace(/^\uFEFF/, '');
const src = read('item-effects.js'), monsters = JSON.parse(read('data', 'db-monsters.json'));
const M = Object.create(Math, { random: { value: () => 0 } }); ['floor', 'max', 'min', 'round', 'trunc', 'abs'].forEach((k) => { M[k] = Math[k]; });
const skill = (n) => { const i = html.indexOf(`"${n}":{ rank`); assert(i >= 0, n); return html.slice(i, html.indexOf('\n}}', i) + 3); };
const NAMES = ['프로보크', '민첩성 감소', '스트립 헬름', '스트립 쉴드', '스트립 아머', '스트립 웨폰', '풀 스트립', '클로즈 컨파인', '스톤 커스', '렉스 디비나', '팽 보이스', '스틸 코인'];
const EXTRA = ['턴 언데드', '애시드 테러', '콰그마이어', '시그넘 크루시스', '매혹의 윙크'];
const G = { battles: [] }, DB = { items, monsters, elementMatrix: JSON.parse(html.match(/id="db-element"[^>]*>([\s\S]*?)<\/script>/)[1]) };
const F = new Function('Math', 'G', 'DB', 'log', 'recordCombatEvent', src + '\n' + extractFunction(html, 'function stealItem(p, s, t, lv){')
  + '\nreturn { isBossType, applyMobStatus, comaMob, transformMonster, canIceWallBlock, bossResistsSkill, BOSS_RESIST_SKILLS, stealItem, applyIncomingItemReduction, skills: {' + NAMES.concat(EXTRA).map(skill).join(',\n') + '} };')(M, G, DB, () => {}, () => {});
const of = (name, o) => { const base = Object.values(monsters).find((m) => m.name === name); assert(base, name); return Object.assign({}, base, { currentHp: base.hp, maxHp: base.hp, statusEffects: {}, distance: 5 }, o); };
const player = () => ({ baseLv: 99, lv: 99, int: 99, luk: 50, vit: 1, hp: 100, maxHp: 1000, sp: 100, maxSp: 100, zeny: 0, inventory: {}, statusEffects: {}, skills: {}, equip: {} });
const S = { matk: 500, baseAtk: 300, weaponAtk: 200, int: 99, dex: 150, luk: 50, itemEffects: null };
const cast = (n, t, lv = 5) => { G.battles = [t]; const p = player(), r = F.skills[n].effect(p, S, t, lv); return { p, r }; };
const shape = (t) => JSON.stringify(t);

// 1. HP 1,800인 보스형도 면역이고(이클립스), 맵 보스지만 원작에서 보통 몬스터인 프루스는 걸린다
const SE = ['poison', 'curse', 'silence', 'chaos', 'blind', 'bleeding', 'stun', 'sleep', 'freeze', 'stoneCurse', 'fullStrip'];
for (const k of SE) {
  assert.strictEqual(F.applyMobStatus(of('이클립스'), k, { srcLv: 99, random: () => 0 }), 0, '이클립스 ' + k);
  assert(F.applyMobStatus(of('프루스', { isMvp: true, vit: 0, int: 0, mdef: 0 }), k, { srcLv: 99, random: () => 0 }) > 0, '프루스 ' + k);
}
assert(F.applyMobStatus(of('이클립스'), 'jointBeat', { srcLv: 99, random: () => 0 }) > 0, '관절 부상은 보스형에게도 걸린다');
// 2. 약화 스킬: 보스형은 그대로이고, 보통 몬스터는 달라진다
for (const n of NAMES) {
  const boss = of('이클립스'), a = shape(boss), b = cast(n, boss); assert.strictEqual(shape(boss), a, n + ' 보스형이 바뀜'); assert(!b.p.zeny && !b.p.statusEffects.confined, n);
  const t = of('포링', { def: 20, softDef: 20, flee: 50, atk: 100, vit: 0, int: 0, mdef: 0, distance: n === '클로즈 컨파인' ? 1 : 5 }), c = shape(t); cast(n, t); assert.notStrictEqual(shape(t), c, n + ' 보통 몬스터');
}
// 3. 원작에서 보스형에게도 통하는 것은 막지 않는다
for (const n of ['콰그마이어', '시그넘 크루시스', '매혹의 윙크']) { const t = of('다크 프리스트', { element: '암속성', def: 50, softDef: 50 }), a = shape(t); cast(n, t); assert.notStrictEqual(shape(t), a, n); }
// 4. 즉사 · 코마 · 훔치기 · 변신 · 얼음벽 · 방어구 파괴
{ const b = of('다크 프리스트', { element: '불사속성', elementLv: 1 }), n = of('좀비'); cast('턴 언데드', b, 10); cast('턴 언데드', n, 10); assert(b.currentHp > 0); assert.strictEqual(n.currentHp, 0); }
{ const b = of('이클립스'), n = of('포링'); F.comaMob(b, () => {}); F.comaMob(n, () => {}); assert.strictEqual(b.currentHp, b.hp); assert.strictEqual(n.currentHp, 1); }
{ const loot = { drops: { 젤로피: 100 }, dex: 1 }; assert.strictEqual(F.stealItem(player(), S, of('이클립스', loot), 10), ''); assert.strictEqual(F.stealItem(player(), S, of('포링', loot), 10), '젤로피'); }
assert(!F.canIceWallBlock(of('이클립스')) && F.canIceWallBlock(of('프루스', { isMvp: true })));
{ const b = of('이클립스', { def: 50, currentHp: 1e6 }), n = of('포링', { def: 50, currentHp: 1e6 }); cast('애시드 테러', b); cast('애시드 테러', n); assert.strictEqual(b.def, 50); assert.strictEqual(n.def, 35); }
for (let i = 0; i < 1; i += 0.01) { const t = of('포링'); F.transformMonster(t, DB, () => {}, () => i); assert(!F.isBossType(t), '변신한 보스형 ' + t.name); }
// 5. 자동 사냥은 보스형에게 통하지 않는 스킬을 고르지 않는다
for (const n of NAMES.concat('스틸')) { assert(F.bossResistsSkill(n, of('이클립스')), n); assert(!F.bossResistsSkill(n, of('포링')), n); }
assert.strictEqual(F.BOSS_RESIST_SKILLS.length, NAMES.length + 1); assert.strictEqual(html.split('bossResistsSkill(sn,t)').length - 1, 1);
// 6. 강한 기술과 받는 피해 감소도 같은 구분을 쓰고, 전투 계산에 HP 기준이나 isMvp가 남아 있지 않다
assert(fs.readFileSync(path.join(__dirname, '../source/item-effects.js'), 'utf8').includes("isBossType(m) ? [['헬 저지먼트', 2.2]"), '원작에 짝이 없는 보스만 게임 자체 기술을 쓴다');
assert(!/hp ?>= ?40000/.test(html + src)); // 평타, 기술, 적 함정이 각각 같은 보스 판정을 거친다.
for(const body of [extractFunction(src,'function finishMonsterBasicDamage('),extractFunction(src,'function springEnemyTrap('),extractFunction(html,'function runMonsterTurn(')])
  assert.ok(body.includes('boss:isBossType(m)'));
assert.deepStrictEqual(src.split('\n').filter((l) => /\.isMvp/.test(l.replace(/\/\/.*/, ''))), []);
console.log('OK - 보스형 전투 특성');
