// 원거리 피해 %(bLongAtkRate)는 무기가 아니라 스킬 사거리로 가른다.
// 원작: rAthena e985006 battle_range_type(사거리 4 미만이면 근거리), skill_range_by_distance 끔, 평타는 화살을 쏠 때만 원거리.
const fs = require('fs'), path = require('path'), assert = require('assert');
const read = f => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
const src = read('source/item-effects.js'), html = read('source/template.html');
// 스킬 사거리(pre-re skill_db). 배열은 레벨별
const RANGE = { '더블 스트레이핑': 9, '애로우 샤워': 9, '차지 애로우': 9, '팬타즈믹 애로우': 9, 탄지신통: 9, '매직 크래셔': 9, '토마호크 던지기': 9, '샤프 슈팅': 9,
  '애로우 발칸': 9, '뮤지컬 스트라이크': 9, '화살 감아 던지기': 9, '차지 어택': 14, '스피어 스텝': 4, '쉴드 체인': 4,
  '창 부메랑': [3, 5, 7, 9, 11], '쉴드 부메랑': [3, 5, 7, 9, 11], 그림투스: [3, 4, 5, 6, 7],
  배쉬: 1, '매그넘 브레이크': 0, 매머나이트: 1, 인베넘: 2, 피어스: 2, '브랜디쉬 스피어': 2, '볼링 배쉬': 2, '소닉 블로우': 1, '카트 레볼루션': 1, '백 스탭': 1, 기습: 0,
  인티미데이트: 1, '쉴드 차지': 3, '홀리 크로스': 2, 침투경: 2, '아수라 패황권': 2, 연환전신장: 2, 맹룡과강: 2, 진검백파도: 0 };
const OWN = ['애로우 리펠', '육합권']; // 원작에 없는 스킬
// 원작이 물리 추가 피해 카드를 받지 않는 스킬: IgnoreAtkCard, 그리고 공격력 몫이 카드 계산을 거치지 않는 그랜드 크로스
const IGNORES_CARDS = ['소울 브레이커', '베넘 나이프', '모래 뿌리기', '베넘 스플래셔', '발경', '애시드 테러', '그랜드 크로스'];
const body = name => { const i = html.indexOf(`"${name}":{ rank`); assert(i > 0, name); return html.slice(i, html.indexOf('{ rank:', i + name.length + 12)); };
const inst = src.slice(src.indexOf('function instrumentAttack('), src.indexOf('function brandishRatio('));
assert(/physicalCardDamage\([^\n]*farShot\(s\)/.test(inst));
for (const [name, r] of Object.entries(RANGE)) {
  const b = body(name), far = /farShot\(s\)|instrumentAttack\(/.test(b), byLv = b.includes('farShot(s,slv>1)');
  if (Array.isArray(r)) { assert(byLv, name); r.forEach((x, i) => assert.strictEqual(x >= 4, i + 1 > 1, name)); }
  else { assert.strictEqual(far, r >= 4, `${name} 사거리 ${r}`); assert(!byLv, name); }
}
// 물리 카드 계산을 쓰는 스킬은 모두 위 표에 있어야 한다
for (const [, name] of html.matchAll(/"([^"\n]+)":\{ rank/g))
  if (/physicalCardDamage\(|itemWeaponHit\(|instrumentAttack\(/.test(body(name))) assert(name in RANGE || OWN.includes(name), `${name}: 사거리 미확인`);
for (const name of IGNORES_CARDS) assert(!/physicalCardDamage\(|applyOutgoingRaceElemSizeBossAtk|itemWeaponHit\(/.test(body(name)), `${name}: 카드를 받으면 안 된다`);
assert(body('그랜드 크로스').includes('s.matk*magicCardMul(m,s)'), '그랜드 크로스의 마법력 몫은 마법 카드를 받는다');

const F = new Function(src + '\nreturn { physicalCardDamage, farShot, applyOutgoingRaceElemSizeBossAtk, getCardCritBonus };')();
const m = { race: '무형', size: '중형', element: '무속성', def: 0, softDef: 0 };
const wear = o => ({ usesArrow: false, isRangedWeapon: false, itemEffects: { combat: { rangedAtkPct: 10, rangedCrit: 15 } }, ...o });
const bow = wear({ usesArrow: true, isRangedWeapon: true }), lute = wear({ isRangedWeapon: true }), spear = wear();
const hit = s => F.physicalCardDamage(1000, m, s, 0, 0, true), swing = s => Math.round(1000 * F.applyOutgoingRaceElemSizeBossAtk(1, m, s));
assert.deepStrictEqual([bow, lute, spear].map(swing), [1100, 1000, 1000], '평타: 화살을 쏠 때만');
assert.deepStrictEqual([bow, lute, spear].map(hit), [1000, 1000, 1000], '짧은 스킬: 활을 들어도 근거리');
assert.deepStrictEqual([bow, lute, spear].map(s => hit(F.farShot(s))), [1100, 1100, 1100], '긴 스킬: 무기와 상관없이 원거리');
assert.strictEqual(hit(F.farShot(spear, false)), 1000);
assert.strictEqual(spear.longRange, undefined, '원래 능력치를 바꾸지 않는다');
assert.deepStrictEqual([bow, lute, spear].map(s => F.getCardCritBonus(m, s)), [15, 0, 0], '원거리 크리티컬은 화살 평타만');
console.log('ranged-rate-canon-smoke OK');
