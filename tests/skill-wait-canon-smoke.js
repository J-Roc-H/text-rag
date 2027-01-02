'use strict';
// 시전·대기가 없던 스킬의 원작화와 게임만의 재사용 대기(2027-01-02)
const assert = require('assert'), fs = require('fs'), { html } = require('./_item-effect-harness');
const G = { combatWorld: null, cooldowns: {}, battles: [] };
const F = new Function('G', 'const isMagicJobCode = () => false;' + fs.readFileSync('source/item-effects.js', 'utf8') + '\nreturn { mobElem, areaTarget, skillTiming, startSkillWait, skillWait, debuffIsIdle, skillTimingText, SECOND_CASTS, BOLT_ELEMENTS, advanceMonkChain, STRIKES, strikeTooSlow };')(G);
// 게임만의 대기(cooldown)는 효과가 게임식인 스킬에만 남는다
const KEEP = '스트립 쉴드,스트립 아머,스트립 웨폰,워프 포탈,리저렉션,응급치료,죽은척하기,애로우 리펠,텔레포트,인티미데이트,아브라카다브라,성체강복,희생,진검백파도,궁신탄영,진기주입,백 슬라이딩,클로즈 컨파인'.split(',');
const defs = [...html.matchAll(/^ *,?\s*"([^"\n]+)":\s*\{ rank:\d, ?job:"\w+", ?type:"([^"]+)"([^\n]*)/gm)];
assert.deepStrictEqual(defs.filter(m => /\bcooldown:/.test(m[3])).map(m => m[1]).sort(), KEEP.slice().sort());
for (const n of KEEP) assert(!F.SECOND_CASTS[n], n + ': 시전표와 게임 대기를 함께 쓰지 않는다');
assert(!/cooldown:["']ASPD/.test(html));
for (const n of Object.keys(F.SECOND_CASTS)) assert(defs.some(m => m[1] === n), n + ': 없는 스킬');
// 상황에 따라 달라지는 시전
const t = (n, lv, s, m) => F.skillTiming(n, lv, s || {}, m);
assert.deepStrictEqual([0, 1, 3, 5].map(n => t('탄지신통', 5, { castParts: { spheres: n } }).cast), [1000, 2000, 4000, 6000]);
assert.strictEqual(t('탄지신통', 2, { castParts: { spheres: 5 } }).cast, 3000, '레벨보다 많은 구슬은 세지 않는다');
assert.deepStrictEqual([1, 3, 4, 7, 13].map(d => t('차지 어택', 1, {}, { distance: d }).cast), [500, 500, 1000, 1500, 1500]);
const foe = { entityId: 7, currentHp: 10 }; G.combatWorld = { tick: 1 };
assert.strictEqual(t('아수라 패황권', 5, {}, foe).cast, 2000);
F.advanceMonkChain(G.combatWorld, foe, '맹룡과강', true); assert.deepStrictEqual(t('아수라 패황권', 5, {}, foe), { cast: 0, delay: 1000 }, '맹룡과강에서 이으면 시전이 없다');
assert.strictEqual(t('아수라 패황권', 5, {}, { entityId: 8 }).cast, 2000); G.combatWorld = null;
// 전투 밖: 바로 나가고 시전 + 대기(또는 재사용 대기)만큼 그 스킬만 쉰다
const near = (n, lv, ms) => { G.cooldowns = {}; F.startSkillWait(n, {}, {}, lv); const w = F.skillWait(n); assert(w <= ms && w > ms - 200, n + ' ' + w); };
near('마니피캇', 5, 6000); near('인듀어', 10, 10000); near('힐', 10, 1000); near('리커버리', 1, 2000);
G.cooldowns = {}; F.startSkillWait('배쉬', {}, {}, 10); assert.strictEqual(F.skillWait('배쉬'), 0); F.startSkillWait('스틸', { cooldown: 3000 }, {}, 1); assert(F.skillWait('스틸') > 2800);
assert.strictEqual(F.skillTimingText('마니피캇', 5, {}), '시전 4초 · 대기 2초'); assert.strictEqual(F.skillTimingText('배쉬', 1, {}), ''); assert.strictEqual(F.skillTimingText('인듀어', 1, {}), '재사용 10초');
// 대기가 짧아져도 자동 사냥이 헛쓰지 않는다
const mob = o => ({ currentHp: 10, def: 20, softDef: 10, element: '무속성', race: '동물', statusEffects: {}, ...o }), idle = (n, ...m) => F.debuffIsIdle(n, m[0], m);
assert(!idle('프로보크', mob())); assert(idle('프로보크', mob({ _provoked: 10 })));
assert(!idle('시그넘 크루시스', mob({ element: '불사속성' }))); assert(idle('시그넘 크루시스', mob({ element: '불사속성', _crucis: 1 }), mob()));
assert(idle('콰그마이어', mob({ statusEffects: { quagmire: 5 } }))); assert(!idle('콰그마이어', mob({ statusEffects: { quagmire: 5 } }), mob()));
assert(idle('스틸 코인', mob({ _coinStolen: true }))); assert(!idle('팽 보이스', mob())); assert(idle('팽 보이스', mob({ statusEffects: { chaos: 5, bleeding: 5 } })));
for (const n of ['랜드 프로텍터', '몬스터 감정', '디텍팅', '리무브 트랩', '스프링 트랩']) assert(idle(n, mob()), n);
// 자동 사냥 비교표는 원작 배율과 같다(중형 적이 1칸 앞). 침투경·탄지신통은 적과 구슬에 따라 달라 빼고 본다
const ratio = JSON.parse(fs.readFileSync('source/reference/rathena-pre-re/skill-ratio.json', 'utf8')).skills;
for (const [n, k] of Object.entries(F.STRIKES)) if (!k.orbs) { if (!ratio[n]) { assert(['화살 감아 던지기'].includes(n), n); continue; } ratio[n][1].forEach((v, i) => assert.strictEqual(k.pct(i + 1, { size: '중형', distance: 1 }), v, n + ' Lv.' + (i + 1))); }
// 프로보크와 시그넘 크루시스는 겹쳐 쌓이지 않는다
const make = n => { const m = defs.find(d => d[1] === n); let i = html.indexOf('{', m.index), d = 0, q = null; const a = i; for (; ; i++) { const c = html[i]; if (q) { if (c === '\\') i++; else if (c === q) q = null; continue; } if (`"'\``.includes(c)) { q = c; continue; } if (c === '{') d++; else if (c === '}' && !--d) break; } return new Function('G', 'isBossType', 'bossResistMsg', 'areaTarget', 'mobElem', 'return ' + html.slice(a, i + 1))(G, () => false, () => null, F.areaTarget, F.mobElem); };
{ const k = make('프로보크'), m = mob({ def: 100, softDef: 100 }); k.effect({}, {}, m, 5); k.effect({}, {}, m, 5); assert.deepStrictEqual([m.def, m.softDef], [85, 75]); k.effect({}, {}, m, 10); assert.deepStrictEqual([m.def, m.softDef], [70, 50]); }
{ const k = make('시그넘 크루시스'), m = mob({ def: 100, softDef: 100, element: '불사속성' }); G.battles = [m]; k.effect({}, {}, m, 5); k.effect({}, {}, m, 5); assert.deepStrictEqual([m.def, m.softDef], [85, 75]); k.effect({}, {}, m, 10); assert.deepStrictEqual([m.def, m.softDef], [70, 50]); }
{ const k=make('시그넘 크루시스'), m=mob({def:100,softDef:100,element:'화속성',_buffs:{mobElement:{v:'불사속성',lv:1,until:1000}}});
  G.battles=[m]; k.effect({}, {}, m, 5); assert.deepStrictEqual([m.def,m.softDef],[85,75]); }
// 시전이나 대기가 생긴 버프의 지속 시간(pre-re Duration1)
const DUR = { 안젤루스: [lv => 30 * lv, 'angelus'], 마니피캇: [lv => 15 + 15 * lv, 'magnificat'], '민첩성 증가': [lv => 40 + 20 * lv, 'agility'], '에너지 코트': [() => 300, 'energyCoat'], 볼케이노: [lv => 60 * lv, 'volcano'], 델쥬르: [lv => 60 * lv, 'deluge'], '바이어런스 게일': [lv => 60 * lv, 'violentGale'], '임포시티오 마누스': [() => 60, 'imposMannus'], 아스페르시오: [lv => 30 + 30 * lv, 'aspersio'], 글로리아: [lv => 5 + 5 * lv, 'gloria'], '프레임 런쳐': [lv => lv < 5 ? 1200 : 1800, 'flameLauncher'], '프로스트 웨폰': [lv => lv < 5 ? 1200 : 1800, 'frostWeapon'], '라이트닝 로더': [lv => lv < 5 ? 1200 : 1800, 'lightningLoader'], '사이즈믹 웨폰': [lv => lv < 5 ? 1200 : 1800, 'seismicWeapon'] };
for (const [n, [f, key]] of Object.entries(DUR)) { const k = make(n); for (let lv = 1; lv <= k.maxLv; lv++) { const p = { statusEffects: {} }; k.effect(p, {}, null, lv); assert.strictEqual(p.statusEffects[key].turns, f(lv), n + ' Lv.' + lv); } }
// 사냥을 멈춘 전투에서는 대기가 없는 스킬도 공격 간격만큼 기다린다
G.battles = [mob()]; G.actionUntil = 0; F.startSkillWait('배쉬', {}, { aspdDelay: 900 }, 10); assert(G.actionUntil - Date.now() > 800 && G.actionUntil - Date.now() <= 900);
G.battles = []; G.actionUntil = 0; F.startSkillWait('배쉬', {}, { aspdDelay: 900 }, 10); assert.strictEqual(G.actionUntil, 0);
// 배선
assert(html.includes("if(name!=='캐스트 캔슬'&&!G.autoHunt&&G.battles.length&&G.actionUntil>Date.now()){"));
assert(html.includes("if(!t && sk.type === '액티브' && !SECOND_CASTS[name]?.out){"), '힐은 전투 밖에서도 쓴다'); assert(F.SECOND_CASTS['힐'].out);
assert(html.includes('if(strikeTooSlow(sn,slv,')); assert(html.includes('&& !healTooSlow(')); assert(html.includes("if(sn==='렉스 에테르나'&&allActSkills.some("));
 assert(html.includes('!SECOND_CASTS[name]?.out')); assert(html.includes('startSkillWait(name,sk,s,slv);'));
console.log('OK - 스킬 시전·대기 원작화와 남은 게임 대기', KEEP.length, '종');
