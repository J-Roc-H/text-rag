// 속성 레벨 1~4와 유령속성 -- 게임 안 속성표가 원작 attr_fix.yml과 같고, 평타·스킬·갑옷이 같은 함수로 읽는지 본다.
const fs = require('fs'), assert = require('assert');
const src = fs.readFileSync('source/item-effects.js', 'utf8'), html = fs.readFileSync('source/template.html', 'utf8');
const matrix = JSON.parse(html.match(/id="db-element"[^>]*>([\s\S]*?)<\/script>/)[1]);
const KO = { Neutral: '무속성', Water: '수속성', Earth: '지속성', Fire: '화속성', Wind: '풍속성', Poison: '독속성', Holy: '성속성', Dark: '암속성', Ghost: '염속성', Undead: '불사속성' };
const canon = {}; let lv, atk, m0;
fs.readFileSync('source/reference/rathena-pre-re/attr_fix.yml', 'utf8').split('Body:')[1].split(/\r?\n/).forEach(l => {
  if ((m0 = l.match(/^  - Level: (\d)/))) canon[lv = m0[1]] = {};
  else if ((m0 = l.match(/^    (\w+):\s*$/))) canon[lv][atk = KO[m0[1]]] = {};
  else if ((m0 = l.match(/^      (\w+): (-?\d+)/))) canon[lv][atk][KO[m0[1]]] = +m0[2];
});
assert.deepStrictEqual(matrix, canon, '속성표는 원작과 같다');

const F = new Function(src + '\nreturn { elemRate, skillElem, normalWeaponDamage, noteImmune, applyIncomingItemReduction };')();
const DB = { elementMatrix: matrix, sizeMatrix: { 맨손: { 소형: 100, 중형: 100, 대형: 100 } } };
const mob = o => Object.assign({ element: '무속성', size: '중형', race: '무형', def: 0, softDef: 0, currentHp: 1000, statusEffects: {} }, o);
assert.strictEqual(F.skillElem(DB, '무속성', mob({ element: '유령속성', elementLv: 1 })), 0.25);
assert.strictEqual(F.skillElem(DB, '무속성', mob({ element: '유령속성', elementLv: 3 })), 0);
assert.strictEqual(F.skillElem(DB, '염속성', mob({ element: '유령속성', elementLv: 4 })), 2);
assert.strictEqual(F.skillElem(DB, '화속성', mob({ element: '지속성', elementLv: 4 })), 2);
assert.strictEqual(F.skillElem(DB, '화속성', mob({ element: '화속성', elementLv: 4 })), 0, '음수 배율은 회복이 아니라 0');
assert.strictEqual(F.skillElem(DB, '화속성', mob({ element: '화속성' })), 0.25, '레벨이 없으면 1레벨');
assert.strictEqual(F.skillElem(DB, '화속성', mob({ element: '화속성', elementLv: 4, statusEffects: { freeze: 5 } })), 0.5, '얼면 수속성 1레벨');
assert.strictEqual(F.elemRate(matrix, '없는속성', '무속성', 1), 1);

// 평타: 속성 배율은 방어력을 뺀 뒤에 곱한다
const st = { baseAtk: 100, weaponAtk: 100, itemEffects: null }, pl = e => ({ weaponType: '맨손', weaponElement: e, skills: {}, statusEffects: {} });
const hit = (e, o) => F.normalWeaponDamage(pl(e), st, mob(o), {}, DB, false).tot;
assert.strictEqual(hit('무속성', { softDef: 100 }), 100);
assert.strictEqual(hit('무속성', { softDef: 100, element: '유령속성', elementLv: 2 }), 25);
assert.strictEqual(hit('무속성', { element: '유령속성', elementLv: 3 }), 0);
assert.strictEqual(hit('화속성', { element: '불사속성', elementLv: 4 }), 400);
// 갑옷 속성은 1레벨
assert.strictEqual(F.applyIncomingItemReduction(1000, { kind: 'physical', element: '무속성', elementMatrix: matrix }, { itemEffects: { combat: { armorElement: '염속성' } } }), 250);

// 통하지 않는 공격: 세 번이면 물러나고, 피해가 들어가면 다시 센다. 막힌 스킬은 기억한다
{ const m = mob({ element: '유령속성', elementLv: 4 });
  assert.deepStrictEqual([F.noteImmune(m), F.noteImmune(m)], [false, false]); m.currentHp -= 5;
  assert.deepStrictEqual([F.noteImmune(m), F.noteImmune(m), F.noteImmune(m)], [false, false, true]);
  F.noteImmune(m, '화이어 볼트'); assert.ok(m._immuneSkills['화이어 볼트']); }

// 자료: 레벨은 1~4 정수, 대표 몬스터
const M = JSON.parse(fs.readFileSync('source/data/db-monsters.json', 'utf8')), by = n => Object.values(M).find(x => x.name === n).elementLv;
Object.values(M).forEach(x => assert.ok(x.elementLv == null || [1, 2, 3, 4].includes(x.elementLv), x.name));
assert.ok(Object.values(M).filter(x => x.elementLv).length >= 460);
assert.deepStrictEqual(['위스퍼', '고스트링', '오크 로드', '심연의 기사', '본건'].map(by), [3, 4, 4, 4, 1]);

// 연결: 속성표를 직접 뒤지는 곳이 없다
[['item-effects.js', src], ['template.html', html]].forEach(([n, s]) => assert.strictEqual(s.match(/elementMatrix\s*(\)|\|\|[^;]*)?\[/), null, n + ': 속성표는 elemRate로만 읽는다'));
assert.ok(html.includes('!autoMagicEffective(sn,t)') && src.includes('!t._immuneSkills?.[name]'));
assert.ok(src.includes('elemRate(DB.elementMatrix,element,mobElem(m),mobElemLv(m))'));
assert.ok(/"네이팜 발칸":\{[^\n]*effect\([^\n]*\{[^}]*skillElem\(DB,['"]염속성['"]/.test(html) && /"소울 스트라이크":[^\n]*skillElem\(DB,"염속성"/.test(html));
console.log('ALL TESTS PASS - element-level-smoke');
