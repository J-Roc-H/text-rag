// 물리 스킬의 속성(원작 skill_db Element): 실제 스킬 코드를 그대로 돌려 본다.
const fs = require('fs'), assert = require('assert');
const src = fs.readFileSync('source/item-effects.js', 'utf8'), html = fs.readFileSync('source/template.html', 'utf8').replace(/\r\n/g, '\n');
const DB = { elementMatrix: JSON.parse(html.match(/id="db-element"[^>]*>([\s\S]*?)<\/script>/)[1]), items: {} };
function skillSrc(name) { // "이름":{ ... } 를 문자열·템플릿을 건너뛰며 괄호 짝으로 자른다
  const at = html.indexOf('"' + name + '":{ rank'); assert.ok(at >= 0, name); let i = html.indexOf('{', at), d = 0, q = '';
  for (let k = i; ; k++) { const c = html[k];
    if (q) { if (c === '\\') k++; else if (c === q) q = ''; continue; }
    if (c === '"' || c === "'" || c === '`') { q = c; continue; }
    if (c === '{') d++; if (c === '}' && --d === 0) return html.slice(i, k + 1); } }
const G = { battles: [] };
const ai = html.slice(html.indexOf('const MONSTER_AI_SCHEMA_VERSION='),html.indexOf('function registerLegacyAutoPickup('));
const mk = name => new Function('G', 'DB', 'log', 'parseItem', 'Math', src + '\n' + ai + '\nreturn ' + (name === '베넘 스플래셔' ? '{ effect: (p, s, t, lv) => splashVenom(p, s, t, lv, DB, log) }' : name === '오토 카운터' ? '{ effect: (p, s, t, lv) => counterStrike({ stance: { lv } }, p, s, t, DB, log) }' : skillSrc(name)) + ';')(G, DB, () => {}, () => null, Object.assign(Object.create(Math), Object.fromEntries(['floor', 'max', 'min', 'round', 'trunc'].map(k => [k, Math[k]])), { random: () => 0 }));
const mob = (element, elementLv) => ({ name: '허수아비', element, elementLv, race: '무형', size: '중형', def: 0, softDef: 0, vit: 0, luk: 0, lv: 1, hp: 1e7, currentHp: 1e7, statusEffects: {} });
function dmg(name, weapon, element, lv) {
  const m = mob(element, lv); G.battles = [m];
  const p = { lv: 50, dex: 50, int: 50, sp: 100, maxHp: 1000, hp: 1000, zeny: 1e6, weaponElement: weapon, equip: {}, inventory: { 돌: 5 }, skills: { 급소치기: 1 }, statusEffects: { spiritSphere: 5 } };
  mk(name).effect(p, { hit:100, baseAtk: 300, weaponAtk: 300, matk: 300, dex: 50, int: 50, itemEffects: null }, m, name === '카트 레볼루션' || name === '매직 크래셔' ? 1 : 5);
  return { d: 1e7 - m.currentHp, m };
}
const near = (a, b, msg) => assert.ok(Math.abs(a - b) <= Math.max(12, b * 0.01), `${msg}: ${a} ≠ ${b}`);

const WEAPON = '볼링 배쉬,오토 카운터,소닉 블로우,육합권,배쉬,더블 스트레이핑,애로우 샤워,애로우 리펠,화살 감아 던지기,연환전신장,맹룡과강,그림투스,백 스탭,기습,인티미데이트,매머나이트,피어스,스피어 스텝,창 부메랑,브랜디쉬 스피어,차지 어택,탄지신통,진검백파도,발경,차지 애로우,팬타즈믹 애로우,뮤지컬 스트라이크,베넘 스플래셔'.split(',');
const NEUTRAL = '아수라 패황권,쉴드 부메랑,쉴드 차지,침투경,베넘 나이프,블리츠 비트,애시드 테러,돌 던지기'.split(',');
assert.equal(dmg('해머폴','화속성','지속성',4).d,0,'해머폴은 직접 피해가 없다');
WEAPON.forEach(n => {
  const base = dmg(n, '무속성', '무속성', 1).d; assert.ok(base > 0, n);
  assert.strictEqual(dmg(n, '무속성', '유령속성', 3).d, 0, n + ': 무속성 무기는 유령 3레벨에 0');
  near(dmg(n, '화속성', '지속성', 4).d, base * 2, n + ': 화속성 무기 → 지속성 4레벨 200%');
  assert.strictEqual(dmg(n, '화속성', '화속성', 4).d, 0, n);
});
NEUTRAL.forEach(n => {
  const base = dmg(n, '화속성', '지속성', 4).d; assert.ok(base > 0, n);
  assert.strictEqual(base, dmg(n, '무속성', '무속성', 1).d, n + ': 무기 속성을 따르지 않는다');
  assert.strictEqual(dmg(n, '화속성', '유령속성', 3).d, 0, n + ': 언제나 무속성');
});
['카트 레볼루션', '매직 크래셔'].forEach(n => { // 무기 속성 다음 무속성
  const base = dmg(n, '무속성', '무속성', 1).d;
  near(dmg(n, '화속성', '지속성', 4).d, base * 2, n); near(dmg(n, '화속성', '유령속성', 1).d, base / 4, n); near(dmg(n, '무속성', '유령속성', 1).d, base / 16, n);
});
{ const base = dmg('인베넘', '화속성', '무속성', 1).d; // 독속성 두 번
  near(dmg('인베넘', '화속성', '암속성', 1).d, base / 4, '인베넘'); assert.strictEqual(dmg('인베넘', '화속성', '독속성', 1).d, 0); }
// 피해가 0이면 상태이상도 없다
assert.ok(dmg('기습', '무속성', '무속성', 1).m.statusEffects.stun > 0);
['기습', '베넘 스플래셔', '베넘 나이프', '배쉬'].forEach(n => assert.deepStrictEqual(Object.keys(dmg(n, '무속성', '유령속성', 4).m.statusEffects), [], n));

// physicalCardDamage를 쓰는 스킬은 모두 속성을 거친다
html.split('\n').filter(l => l.includes('physicalCardDamage((') || l.includes('physicalCardDamage(s.')).forEach(l => assert.ok(/elemDmg\(|el>0\?/.test(l), '속성을 거치지 않는 물리 스킬: ' + l.trim().slice(0, 90)));

// 속성 부여는 화살 속성보다 우선한다
{ const H = require('./_item-effect-harness.js'), bow = se => { const p = H.makePlayer('보우'); p.inventory = { '무형의 화살': 10 }; p.statusEffects = se; H.runCalcStats(H.makeDB(JSON.parse(fs.readFileSync('source/data/db-items.json', 'utf8'))), { player: p }); return p.weaponElement; };
  assert.strictEqual(bow({}), '염속성'); assert.strictEqual(bow({ aspersio: { turns: 9 } }), '성속성'); }

const items = JSON.parse(fs.readFileSync('source/data/db-items.json', 'utf8')), M = Object.values(JSON.parse(fs.readFileSync('source/data/db-monsters.json', 'utf8')));
assert.deepStrictEqual(['무형의 화살', '녹슨 화살', '독화살', '은화살'].map(n => items[n].element), ['염속성', '독속성', '독속성', '성속성']);
const el = n => { const m = M.find(x => x.name === n); return m.element + m.elementLv; };
assert.deepStrictEqual(['드레이크', '도깨비', '폭풍의 기사', '카호', '타나토스의 절망', '백소진'].map(el), ['불사속성1', '암속성1', '풍속성4', '화속성4', '유령속성4', '풍속성3']);
console.log('ALL TESTS PASS - weapon-element-skill-smoke');

// 같은 표적을 기준으로 물리·마법 방어와 타수, 속성 무효를 따로 검사한다.
function measure(name,level,changes={},stats={}){
  const target={...mob('무속성',1),...changes};
  G.battles=[target];
  const before=target.currentHp;
  mk(name).effect({skills:{},weaponElement:'무속성',statusEffects:{}},
    {baseAtk:100,weaponAtk:0,matk:100,...stats},target,level);
  return before-target.currentHp;
}
assert.equal(measure('배쉬',1,{def:50,softDef:5,mdef:80}),60);
assert.equal(measure('더블 스트레이핑',10),380);
assert.equal(measure('애로우 샤워',1),80);
assert.equal(measure('애로우 샤워',10),125);
assert.equal(measure('인베넘',10),250);
const merchant={zeny:1000,weaponElement:'무속성'};
const tough=mob('무속성',1);
Object.assign(tough,{def:50,softDef:10});
mk('매머나이트').effect(merchant,{baseAtk:100,weaponAtk:0},tough,10);
assert.equal(tough.hp-tough.currentHp,290);
assert.equal(merchant.zeny,0);
assert.equal(measure('매그넘 브레이크',5),200);
assert.equal(measure('화이어 볼',1),80);
assert.equal(measure('프로스트 다이버',10),200);
assert.equal(measure('유피텔 썬더',10),1200);
assert.equal(measure('썬더 스톰',5),400);
const armored={def:70,softDef:99,mdef:20,int:10,vit:5};
assert.equal(measure('화이어 볼트',3,armored),204);
assert.equal(measure('화이어 볼트',3,{...armored,element:'지속성',elementLv:4}),408);
assert.equal(measure('화이어 볼트',3,{...armored,element:'화속성',elementLv:4}),0);
const incoming=new Function(src+'\nreturn incomingDamage;')();
assert.equal(incoming(100,{element:'무속성',elementMatrix:{1:{무속성:{염속성:0}}}},{statusElement:'염속성'}),0);
console.log('OK - 방어 종류·타수·속성 무효');
