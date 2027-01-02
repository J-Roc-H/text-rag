// ══════════════════════════════════════════════
// P0-B — 아이템/카드 효과 집계 단일화
//
// collectItemEffects(p, DB, parseItem)는 장착 상태를 읽어 "현재 활성 아이템/카드 효과"를
// 한 번 집계하는 정본 진입점이다. calcStats()는 이 결과를 받아 자기 bonus 객체에 합산만
// 한다 — calcStats가 카드 DB 표현 방법(effect.type/effect.effect/최상위 필드 등)을 몰라도
// 되게 만드는 것이 목적이다.
//
// 물리 기본 성능(무기 ATK/방어구 DEF/제련/무기타입·속성/슬롯/화살 ATK·속성/무게/장착 가능
// 여부)은 여기서 다루지 않는다 — calcStats()에 그대로 남아 있다. "장비의 물리적 기본 성능"과
// "아이템 효과"는 다른 개념이다(P0-B 지시 §4).
//
// P0-A 교정(18eeeab)에서 밝혀진 실제 소비 경로:
//   - raceBonus/seProc/lifesteal: processTurn()이 매 히트마다 장착 카드를 직접 재파싱해
//     card.effect.type을 즉시 읽어 적용한다(source/template.html ~6307행). calcStats()
//     자신의 bonus.cardRaceBonus/cardSeProc/cardLifesteal 계산은 반환 객체에 포함된 적이
//     없는 죽은 계산이었다(P0-B에서 제거).
//   - hpDrain/spDrain/inflict/autoSpell: 같은 processTurn()의 더 오래된 직접 경로
//     (~6270행)가 카드 최상위 필드를 직접 읽는다. 현재 DB에 이 필드를 쓰는 아이템은 0건.
// 이번 P0-B는 이 두 경로의 실행을 옮기지 않는다(§6) — collectItemEffects()는 이 이벤트를
// events.onHit에 "정규화된 데이터"로만 모아 둔다. 실제 실행은 여전히 processTurn 이
// DB.items를 직접 재파싱해서 한다. P0-C에서 이 실행을 events 소비로 이관한다.
//
// _pendingVerification:true (P0-A 교정에서 원작 근거를 찾지 못해 되돌린 73건에 표시)는
// 절대 active 취급하지 않는다 — stat/combat/skill/events 어디에도 들어가지 않고 pending[]에만
// 출처만 남는다.
// ══════════════════════════════════════════════

var KNOWN_ITEM_EFFECT_TYPES = ['stat', 'mixed', 'special', 'raceBonus', 'seProc', 'lifesteal'];

function makeEmptyItemEffects() {
  return {
    stat: { str: 0, agi: 0, vit: 0, int: 0, dex: 0, luk: 0 },
    combat: {
      atk: 0, def: 0, mdef: 0, hit: 0, flee: 0, crit: 0, aspd: 0, pd: 0,
      maxHp: 0, maxSp: 0, maxHpPct: 0, maxSpPct: 0, hpRegenPct: 0, spRegenPct: 0, atkPct: 0,
      raceAtk: null, elemAtk: null, sizeAtk: null, magicRaceAtk: null, bossAtk: 0,
      raceDmgReduce: null, elemReduce: null, dmgReduceAll: 0, rangedDmgReduce: 0,
      armorElement: null, immune: null, magicImmune: false,
      spCostMul: 1, healBoost: 0, castReduction: 0, doubleAtkCard: 0,
      defIgnore: false, hpDrainSelf: 0, dropBonus: null,
      // 장비 원작 대조(2026-12-31): 종족 방어 무시·상태 내성(%)·자연 회복 없음
      defIgnoreRace: null, statusResist: null, noRegen: null,
      // P2-A.5: bMatkRate/bUseSPrate(rAthena pre-RE `sd->matk_rate`/`sd->dsprate`,
      // 둘 다 100 기준 additive accumulator) 대응 신규 필드. "10 = 10%"(형제
      // %필드와 같은 관례) additive 누적, 기존 spCostMul(곱연산 배율, 기본값 1)과는
      // 별개 필드다 -- 재사용하지 않는다(COMBO_ENGINE_EXTENSION_P2A5.md §6 근거).
      matkPct: 0, spCostRatePct: 0, physicalDamagePct: 0, attackSpCost: 0, defRatioAttack: 0, splashRange: 0,
    },
    status: {},
    skill: { skillDmg: null, grantSkill: null },
    events: { onHit: [], onDamaged: [], onKill: [], onTick: [] },
    ledger: [],
    unsupported: [],
    pending: [],
  };
}

function _itemEffIsPending(it) {
  if (!it) return false;
  if (it._pendingVerification === true) return true;
  if (it.effect && typeof it.effect === 'object' && it.effect._pendingVerification === true) return true;
  return false;
}

// 마커가 아이템/카드 "루트"에 있으면(형제필드 형태) 그 항목 전체가 미검증 대상이라는
// 뜻이다(P0-A 교정 지시: "_pendingVerification 마커는 effect 객체 또는 형제필드 형태인
// 경우 아이템 루트에 배치"). 반대로 .effect 객체 안에만 있으면 그 effect 표현 하나만
// 분쟁 대상이고, 같은 카드의 다른 최상위 단순 필드(str/atk/... )는 별개로 이미 확정된
// 값이다. 이 구분이 없으면 "루트가 pending인데 sibling 단순 필드가 있는" 카드의 그
// 단순 필드가 collectSimpleFields를 통해 활성화돼 버린다 -- P0-C3에서 immune 필드로
// 테스트하다 발견(현재 db-items.json의 루트-pending 2건은 이런 sibling 단순 필드가
// 없어 지금까지는 관측되지 않았을 뿐인 잠재 버그였다).
function _itemEffIsRootPending(it) {
  return !!(it && it._pendingVerification === true);
}

// 최상위 "단순 무조건 수치" 필드 -- 정본 그대로 합산한다. atk/def는 카드에서만 받는다
// (장비 자신의 기본 ATK/DEF는 물리 기본 성능이라 calcStats가 이미 처리했다).
var _ITEM_EFF_SIMPLE_STAT_KEYS = ['str', 'agi', 'vit', 'int', 'dex', 'luk'];
// aspdRatePct 이하 7개는 카드 원작 대조(2026-12-31): 10=10%, delayReduction만 0.3=30%(bragi와 같은 단위)
var _ITEM_EFF_SIMPLE_COMBAT_KEYS = [
  'mdef', 'maxHp', 'maxSp', 'hit', 'flee', 'crit', 'aspd',
  'maxHpPct', 'maxSpPct', 'hpRegenPct', 'spRegenPct', 'atkPct',
  'bossAtk', 'dmgReduceAll', 'rangedDmgReduce', 'healBoost', 'castReduction', 'hpDrainSelf',
  // P2-A.5: matkPct/spCostRatePct 둘 다 rAthena additive accumulator(matk_rate/
  // dsprate)와 정확히 같은 방식으로 이 제네릭 루프에 태워 추가 코드 없이 additive
  // 누적 + ledger 기록 + mergeItemEffectsIntoBonus 병합까지 재사용한다.
  'matkPct', 'spCostRatePct', 'physicalDamagePct', 'attackSpCost',
  'aspdRatePct', 'rangedAtkPct', 'rangedCrit', 'critDmgPct', 'meleeReflectPct', 'magicReflectPct', 'delayReduction',
  // 2차(542종): 10초마다 회복, 장비·VIT 방어 %, 받는 힐 %, 경험치 %, 물리 피해 감소 %, 즉사(HP 1) 확률, 명중률 %
  'hpTick', 'spTick', 'defRatePct', 'healRecvPct', 'expPct', 'physDmgReduce', 'coma', 'hitPct',
  'classChange', // 카드 원작 대조(2026-12-31): 물리 공격 시 몬스터 변환 확률
  'perfectHitPct', // 장비 109종(2026-12-31): 반드시 맞힐 확률(bPerfectHitRate)
  'spDrainSelf', 'healPower', // 장비 원작 대조(2026-12-31): 10초마다 SP 감소, 힐·생츄어리 회복량 %
];
var _ITEM_EFF_COUNTER_KEYS = ['raceAtk', 'elemAtk', 'sizeAtk', 'magicRaceAtk', 'raceDmgReduce', 'elemReduce',
  'groupAtk', 'critRace', 'sizeDmgReduce', 'classDmgReduce', 'expRace', 'statusResist',
  'itemHeal', 'skillHeal', 'skillHealRecv', 'mobAtk', 'defIgnoreRacePct',
  'mobDmgReduce', 'mdefIgnorePct', 'skillCast'];

// P0 종료감사: _ITEM_EFF_SIMPLE_COMBAT_KEYS 중 소비처가 없는 키 -> unsupported[] 사유.
// 값 자체는 여전히 정상 집계된다(위 forEach는 그대로 실행); 여기 있는 키만 "집계는 되지만
// 게임에 아무 영향도 주지 않는다"는 사실을 ledger 옆의 unsupported[]에도 남긴다.
var _DEFERRED_SIMPLE_COMBAT_REASONS = {
  healBoost: '소비처 없음(원작검증필요 -- 주는/받는 힐 증가·포션 회복 증가·자연회복 증가 중 의미 미확정)',
};

// 카드 조건(원작 if문): refineMax/refineMin/baseMin/baseBelow/jobLine/job(+Not)
var CARD_JOB_LINES = {
  '검사': ['소드맨', '검사', '기사', '크루세이더', '로드나이트', '팔라딘'],
  '마법사': ['마법사', '위저드', '세이지', '하이위저드', '프로페서'],
  '궁수': ['궁수', '헌터', '바드', '댄서', '스나이퍼', '클로운', '집시'],
  '복사': ['복사', '프리스트', '몽크', '하이프리스트', '챔피언'],
  '도둑': ['도둑', '어쌔신', '로그', '어쌔신크로스', '스토커'],
  '상인': ['상인', '블랙스미스', '알케미스트', '화이트스미스', '크리에이터'],
};
// rAthena BaseJob은 전승 직업을 원래 직업으로 되돌린 값이다.
var CARD_JOBS = {
  Job_Priest: ['프리스트', '하이프리스트'], Job_Rogue: ['로그', '스토커'], Job_Sage: ['세이지', '프로페서'],
  Job_Monk: ['몽크', '챔피언'], Job_Crusader: ['크루세이더', '팔라딘'], Job_Bard: ['바드', '클로운'],
  Job_Alchemist: ['알케미스트', '크리에이터'], Job_Assassin: ['어쌔신', '어쌔신크로스'], Job_Dancer: ['댄서', '집시'], Job_Novice: ['노비스', '하이노비스', '하이 노비스'], Job_SuperNovice: ['슈퍼노비스', '슈퍼 노비스'],
};
// 제련도에 따라 달라지는 자동 시전: lvRefine = 제련도가 곧 레벨(전기 뱀장어), perRefine = 제련도 1당 확률
function refineSpell(e, refine) {
  if (!e.lvRefine && !e.perRefine) return e;
  var o = Object.assign({}, e);
  if (e.lvRefine) o.lv = Math.max(1, Math.min(10, refine || 0));
  if (e.perRefine) o.rate = e.rate + e.perRefine * (refine || 0);
  return o;
}
function isCardConditionMet(cond, p, refine) {
  var job = typeof normalizeJob === 'function' ? normalizeJob(p.job) : p.job;
  function inAny(table, keys) { return keys.some(function (k) { return (table[k] || []).indexOf(job) !== -1; }); }
  function base(k) { return Number(p[k]) || 1; }
  return Object.keys(cond || {}).every(function (k) {
    var v = cond[k];
    switch (k) {
      case 'refineMax': return refine <= v;
      case 'refineMin': return refine >= v;
      case 'baseMin': return Object.keys(v).every(function (x) { return base(x) >= v[x]; });
      case 'baseBelow': return Object.keys(v).every(function (x) { return base(x) < v[x]; });
      case 'jobLine': return inAny(CARD_JOB_LINES, v);
      case 'jobLineNot': return !inAny(CARD_JOB_LINES, v);
      case 'job': return inAny(CARD_JOBS, v);
      case 'jobNot': return !inAny(CARD_JOBS, v);
      case 'jobNow': return v.indexOf(job) !== -1;                      // Class == Job_X (전승·상위 직업은 해당 없음)
      case 'weapon': return v.indexOf(p.weaponType || '맨손') !== -1;   // 오른손 무기 종류
      case 'lvMax': return (Number(p.baseLv) || 1) <= v;
      case 'jobLvMax': return (Number(p.jobLv) || 1) <= v;
      case 'skillMin': return Object.keys(v).every(function (x) { return ((p.skills && p.skills[x]) || 0) >= v[x]; });
      case 'skillBelow': return Object.keys(v).every(function (x) { return ((p.skills && p.skills[x]) || 0) < v[x]; });
      case 'any': return v.some(function (x) { return isCardConditionMet(x, p, refine); });
      case 'date': var d = new Date(), md = ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2); return md >= v[0] && md <= v[1];
      default: return false; // 모르는 조건은 켜지 않는다
    }
  });
}

// 장비의 계산식(tools/card_script.py _expr): 숫자 | 변수 이름 | [연산자, 왼쪽, 오른쪽]. 나눗셈은 소수점을 버린다.
function evalGearExpr(e, vars) {
  if (typeof e === 'number') return e;
  if (typeof e === 'string') return vars[e] || 0;
  if (e[0] === 'skill') return Number((vars.skills || {})[e[1]]) || 0; // 배운 스킬 레벨
  var a = evalGearExpr(e[1], vars), b = evalGearExpr(e[2], vars);
  switch (e[0]) {
    case '+': return a + b; case '-': return a - b; case '*': return a * b;
    case 'min': return Math.min(a, b);
    case '/': return Math.trunc(a / b); case '>': return a > b ? 1 : 0;
  }
  return 0;
}
// 장비의 일시 강화. 여러 장비가 겹쳐도 각자 남은 시간을 센다: on[id] = 전체 남은 초가 이 값 이하가 되면 끝.
function startGearBuff(p, id, secs) {
  if (!p.statusEffects) p.statusEffects = {};
  var g = p.statusEffects.gearBuff, old = g ? g.turns : 0, on = {}, t = Math.max(old, secs);
  if (g) Object.keys(g.on || {}).forEach(function (k) { if (old > g.on[k]) on[k] = g.on[k] + t - old; });
  on[id] = t - secs;
  p.statusEffects.gearBuff = { turns: t, on: on };
}
function gearBuffOn(p, id) {
  var g = p.statusEffects && p.statusEffects.gearBuff;
  return !!(g && g.on && id in g.on && g.turns > g.on[id]);
}

// sets: combo-engine.js만 넘긴다. {fx, list:[{id,label,fields}]} 이미 모은 fx에 세트 효과를 카드·장비와 같은 규칙으로 더한다.
// 지금 쏘는 화살: 장전한 화살(p.arrow)이 남아 있으면 그것, 아니면 가방의 첫 화살. 없으면 null
function currentArrow(p, DB) {
  var inv = (p && p.inventory) || {};
  function ok(n) { return inv[n] > 0 && DB.items[n] && DB.items[n].ammo; }
  return ok(p && p.arrow) ? p.arrow : (Object.keys(inv).find(ok) || null);
}

function collectItemEffects(p, DB, parseItem, sets) {
  var fx = sets ? sets.fx : makeEmptyItemEffects();
  if (!p || !p.equip || typeof parseItem !== 'function' || !DB || !DB.items) return fx;

  var setId = null;
  function ledger(entry) { if (setId) entry.sourceId = setId; fx.ledger.push(entry); }

  function collectSimpleFields(it, source, sourceType) {
    ['defRatioAttack','splashRange'].forEach(function(key){
      if(!it[key]) return;
      fx.combat[key]=Math.max(fx.combat[key],Number(it[key]));
      ledger({source:source,sourceType:sourceType,type:'combat',key:key,value:it[key],active:true});
    });
    _ITEM_EFF_SIMPLE_STAT_KEYS.forEach(function (key) {
      var v = it[key];
      if (!v) return;
      var n = Number(v);
      fx.stat[key] += n;
      ledger({ source: source, sourceType: sourceType, type: 'stat', key: key, value: n, active: true });
    });
    _ITEM_EFF_SIMPLE_COMBAT_KEYS.forEach(function (key) {
      var v = it[key];
      if (!v) return;
      var n = Number(v);
      fx.combat[key] = (fx.combat[key] || 0) + n;
      ledger({ source: source, sourceType: sourceType, type: 'combat', key: key, value: n, active: true });
      // P0 종료감사: healBoost/rangedDmgReduce는 값은 정상 집계되지만 소비처가 없다.
      // healBoost는 의미가 "주는 힐 증가/받는 힐 증가/포션 회복 증가/자연회복 증가" 중
      // 무엇인지 원작 검증 없이 확정할 수 없어 미구현(모든 P0-C 단계에서 반복 확인, 최종
      // 보류). rangedDmgReduce는 전투 계산에 "이 공격이 원거리인가"를 판별할 메타데이터가
      // 전혀 없어 미구현(P0-C3에서 확인). 둘 다 unsupported[]로 "집계됨 vs 실행됨"을
      // 구분되게 한다 -- ITEM_EFFECT_P0_CLOSEOUT.md 참조.
      if (_DEFERRED_SIMPLE_COMBAT_REASONS[key]) {
        fx.unsupported.push({ source: source, sourceType: sourceType, label: key + ': ' + _DEFERRED_SIMPLE_COMBAT_REASONS[key] });
      }
    });
    if (sourceType === 'card' && it.atk) {
      var atkN = Number(it.atk);
      fx.combat.atk += atkN;
      ledger({ source: source, sourceType: sourceType, type: 'combat', key: 'atk', value: atkN, active: true });
    }
    if (sourceType === 'card' && it.def) {
      var defN = Number(it.def);
      fx.combat.def += defN;
      ledger({ source: source, sourceType: sourceType, type: 'combat', key: 'def', value: defN, active: true });
    }
    if (sourceType === 'card' && it.matk) { // rAthena bMatk: calcStats의 flat MATK 자리(bonus.matk)
      fx.combat.matk = (fx.combat.matk || 0) + Number(it.matk);
      ledger({ source: source, sourceType: sourceType, type: 'combat', key: 'matk', value: Number(it.matk), active: true });
    }
    // 장비가 효과로 더하는 ATK·DEF·MATK(기본 성능 atk·def와 구분한 이름)
    [['bonusAtk', 'atk'], ['bonusDef', 'def'], ['bonusMatk', 'matk']].forEach(function (k) {
      if (!it[k[0]]) return;
      fx.combat[k[1]] = (fx.combat[k[1]] || 0) + Number(it[k[0]]);
      ledger({ source: source, sourceType: sourceType, type: 'combat', key: k[1], value: Number(it[k[0]]), active: true });
    });
    if (it.weaponElement) {
      fx.combat.weaponElement = it.weaponElement;
      ledger({ source: source, sourceType: sourceType, type: 'combat', key: 'weaponElement', value: it.weaponElement, active: true });
    }
    if (it.doubleAtk) {
      var daN = Number(it.doubleAtk);
      fx.combat.doubleAtkCard += daN;
      ledger({ source: source, sourceType: sourceType, type: 'combat', key: 'doubleAtkCard', value: daN, active: true });
      // P0-C5: 값은 정상 집계하지만(미래 단계가 바로 쓸 수 있게) 소비처는 아직 없다 -- 단위
      // (확률%/고정추가타), 기존 더블어택(스킬+단검/카타르 전용) 확률과의 중첩 방식, 상한이
      // 전부 원작/기존 데이터 근거 없이는 확정할 수 없어 이번 단계에서 보류했다
      // (ITEM_EFFECT_OFFENSE_PATCH_NOTES.md 참조). ledger는 active:true(집계 성공)이지만
      // unsupported[]에도 남겨 "지원한다고 표시하면서 실행 안 되는" 상태를 구분되게 한다.
      fx.unsupported.push({ source: source, sourceType: sourceType, label: 'doubleAtkCard: 소비처 없음(P0-C5 보류 -- 단위/중첩방식/상한 근거 부족)' });
    }
    if (it.perfectFlee) {
      var pdN = Number(it.perfectFlee);
      fx.combat.pd += pdN;
      ledger({ source: source, sourceType: sourceType, type: 'combat', key: 'pd', value: pdN, active: true });
    }
    if (it.defIgnore) {
      // 'normal' = 일반 몬스터만(rAthena bIgnoreDefClass,Class_Normal), true = 전부
      fx.combat.defIgnore = (fx.combat.defIgnore === true || it.defIgnore !== 'normal') ? true : 'normal';
      ledger({ source: source, sourceType: sourceType, type: 'combat', key: 'defIgnore', value: it.defIgnore, active: true });
    }
    ['defIgnoreRace', 'noRegen'].forEach(function (key) {
      if (!it[key]) return;
      fx.combat[key] = (fx.combat[key] || []).concat(it[key]);
      ledger({ source: source, sourceType: sourceType, type: 'combat', key: key, value: it[key], active: true });
    });
    for (const key of ['noCastCancel','noWalkDelay']) {
      if (!it[key]) continue;
      fx.combat[key]=true;
      ledger({source,sourceType,type:'combat',key,value:true,active:true});
    }
    if (it.intravision) {
      fx.combat.intravision=true;
      ledger({source,sourceType,type:'combat',key:'intravision',value:true,active:true});
    }
    if (it.fullRevive) { // 오시리스 카드 (rAthena bRestartFullRecover)
      fx.combat.fullRevive = true;
      ledger({ source: source, sourceType: sourceType, type: 'combat', key: 'fullRevive', value: true, active: true });
    }
    if (it.noSizePenalty) { // 드레이크 카드 (rAthena bNoSizeFix)
      fx.combat.noSizePenalty = true;
      ledger({ source: source, sourceType: sourceType, type: 'combat', key: 'noSizePenalty', value: true, active: true });
    }
    if (it.noGemstone) { // 미스트레스 카드 (rAthena bNoGemStone)
      fx.combat.noGemstone = true;
      ledger({ source: source, sourceType: sourceType, type: 'combat', key: 'noGemstone', value: true, active: true });
    }
    ['unbreakWeapon', 'unbreakArmor', 'unbreakHelm', 'unbreakShield', 'unbreakGarment', 'unbreakShoes'].forEach(function (key) { // rAthena bUnbreakable*
      if (!it[key]) return;
      fx.combat[key] = true;
      ledger({ source: source, sourceType: sourceType, type: 'combat', key: key, value: true, active: true });
    });
    if (it.magicImmune) {
      fx.combat.magicImmune = true;
      ledger({ source: source, sourceType: sourceType, type: 'combat', key: 'magicImmune', value: true, active: true });
    }
    if (it.spCostMul) {
      var mulN = Number(it.spCostMul);
      fx.combat.spCostMul *= mulN;
      ledger({ source: source, sourceType: sourceType, type: 'combat', key: 'spCostMul', value: mulN, active: true });
    }
    if (it.armorElement) {
      fx.combat.armorElement = it.armorElement;
      ledger({ source: source, sourceType: sourceType, type: 'combat', key: 'armorElement', value: it.armorElement, active: true });
    }
    if (it.immune) {
      if (!fx.combat.immune) fx.combat.immune = [];
      it.immune.forEach(function (im) { if (fx.combat.immune.indexOf(im) === -1) fx.combat.immune.push(im); });
      ledger({ source: source, sourceType: sourceType, type: 'combat', key: 'immune', value: it.immune, active: true });
    }
    _ITEM_EFF_COUNTER_KEYS.forEach(function (key) {
      if (!it[key]) return;
      if (!fx.combat[key]) fx.combat[key] = {};
      Object.entries(it[key]).forEach(function (pair) {
        fx.combat[key][pair[0]] = (fx.combat[key][pair[0]] || 0) + Number(pair[1]);
      });
      ledger({ source: source, sourceType: sourceType, type: 'combat', key: key, value: it[key], active: true });
    });
    if (it.skillDmg) {
      if (!fx.skill.skillDmg) fx.skill.skillDmg = {};
      Object.entries(it.skillDmg).forEach(function (pair) {
        fx.skill.skillDmg[pair[0]] = (fx.skill.skillDmg[pair[0]] || 0) + Number(pair[1]);
      });
      ledger({ source: source, sourceType: sourceType, type: 'skill', key: 'skillDmg', value: it.skillDmg, active: true });
    }
    if (it.grantSkill) {
      if (!fx.skill.grantSkill) fx.skill.grantSkill = {};
      Object.entries(it.grantSkill).forEach(function (pair) {
        fx.skill.grantSkill[pair[0]] = Math.max(fx.skill.grantSkill[pair[0]] || 0, pair[1]);
      });
      ledger({ source: source, sourceType: sourceType, type: 'skill', key: 'grantSkill', value: it.grantSkill, active: true });
    }
    if (it.dropBonus) {
      if (!fx.combat.dropBonus) fx.combat.dropBonus = [];
      fx.combat.dropBonus.push(it.dropBonus);
      ledger({ source: source, sourceType: sourceType, type: 'combat', key: 'dropBonus', value: it.dropBonus, active: true });
    }
  }

  // processTurn()의 실제 실행 코드는 두 개의 별도 루프다: 레거시 경로
  // (hpDrain/spDrain/inflict/autoSpell)가 장비/카드 전체를 한 바퀴 먼저 돌고, 그 다음에야
  // proc 경로(raceBonus/seProc/lifesteal)가 장비/카드를 다시 한 바퀴 돈다. 이 순서를 그대로
  //지키지 않으면 카드가 여러 장 있을 때 Math.random() 호출 순서가 원본과 달라져 같은 시드로도
  // 결과가 달라진다(P0-C1 지시 §7). 그래서 onHitEvent는 kind에 따라 두 버퍼 중 하나에 쌓아
  // 두고, collectItemEffects가 끝날 때 "레거시 전체 → proc 전체" 순서로 한 번만 합친다.
  var ONHIT_LEGACY_KINDS = { hpDrain: true, spDrain: true, inflict: true, autoSpell: true };
  var onHitLegacyBuffer = [];
  var onHitProcBuffer = [];

  function onHitEvent(source, sourceType, kind, payload) {
    var evt = Object.assign({ source: source, sourceType: sourceType, kind: kind }, payload);
    (ONHIT_LEGACY_KINDS[kind] ? onHitLegacyBuffer : onHitProcBuffer).push(evt);
    ledger({ source: source, sourceType: sourceType, type: 'event', key: kind, value: payload, active: true });
  }

  // hpDrain/spDrain/inflict/autoSpell -- 레거시 직접 경로용 최상위 필드. 현재 DB 0건이지만
  // 데이터가 생기면 바로 정규화되도록 미리 배선해 둔다(실행은 여전히 processTurn 담당).
  function collectLegacyDirectFields(card, source) {
    if (card.hpDrain) onHitEvent(source, 'card', 'hpDrain', card.hpDrain);
    if (card.spDrain) onHitEvent(source, 'card', 'spDrain', card.spDrain);
    if (card.inflict) onHitEvent(source, 'card', 'inflict', card.inflict);
    if (card.autoSpell) onHitEvent(source, 'card', 'autoSpell', card.autoSpell);
    // P0-C4: soulgain -- 원본(useSkill()의 처치 후처리)이 카드마다 무조건 이벤트를 만들고
    // 종족 일치 여부는 실행 시점(트리거)에서 판정했으므로, 여기서도 필드 존재만으로 이벤트를
    // 만든다(random() 없음 -- 원본도 없었다). 카드 0건, onKill 실행 데이터 P0-B 최초 배선.
    if (card.soulgain) {
      fx.events.onKill.push(Object.assign({ source: source, sourceType: 'card', kind: 'soulgain' }, card.soulgain));
      ledger({ source: source, sourceType: 'card', type: 'event', key: 'soulgain', value: card.soulgain, active: true });
    }
  }

  // 카드 한 장(또는 카드의 조건부 묶음 cond[i])의 필드를 모은다. 값의 근거는 전부 원작 Script이고
  // 변환 규칙은 tools/card_script.py가 소유한다.
  // 장비 자신의 효과(tools/build_equip_effects.py)도 같은 필드를 쓰므로 이 함수를 함께 쓴다(kind='equipment').
  function collectCardFields(card, source, refine, kind) {
    kind = kind || 'card';
    collectSimpleFields(card, source, kind);
    function addScaled(key, n) {
      if (!n) return;
      if (key in fx.stat) fx.stat[key] += n;
      else { var ck = key === 'perfectFlee' ? 'pd' : key; fx.combat[ck] = (fx.combat[ck] || 0) + n; }
      ledger({ source: source, sourceType: kind, type: key in fx.stat ? 'stat' : 'combat', key: key, value: n, active: true });
    }
    // 꽂힌 장비의 제련도 1당 (rAthena getrefine())
    Object.entries(card.refineStat || {}).forEach(function (pair) {
      var n = Number(pair[1]) * (refine || 0);
      addScaled(pair[0], pair[0] === 'healPower' ? Math.floor(n) : n);
    });
    if (card.refineResist && refine) {
      var rr = {};
      Object.keys(card.refineResist).forEach(function (k) { rr[k] = card.refineResist[k] * refine; });
      collectSimpleFields({ statusResist: rr }, source, kind);
    }
    // 순수 능력치·Job 레벨 N당 1 (rAthena readparam(bX)/N, JobLevel/N)
    Object.entries(card.statPer || {}).forEach(function (pair) {
      var sum = [].concat(pair[1].from).reduce(function (a, k) { return a + (Number(p[k === 'lv' ? 'baseLv' : k]) || 1); }, 0);
      addScaled(pair[0], Math.floor(sum / pair[1].per));
    });
    // 계산식 효과. 'raceAtk.인간형'처럼 점이 있으면 종족·크기·스킬별 값이다.
    if (card.calc) {
      var wp = p.equip['무기'] && parseItem(p.equip['무기']);
      var slotRefine = function (slot) { var it = p.equip[slot] && parseItem(p.equip[slot]); return (it && it.refine) || 0; };
      var vars = { shieldRefine: slotRefine('방패'), garmentRefine: slotRefine('걸칠것'), headRefine: slotRefine('투구_상단'),
        refine: refine || 0, weaponRefine: (wp && wp.refine) || 0, lv: Number(p.baseLv) || 1, jobLv: Number(p.jobLv) || 1, skills: p.skills };
      _ITEM_EFF_SIMPLE_STAT_KEYS.forEach(function (k) { vars[k] = Number(p[k]) || 1; });
      Object.keys(card.calc).forEach(function (path) {
        var n = evalGearExpr(card.calc[path], vars), at = path.split('.'), one = {};
        if (at.length === 1) { addScaled(path, path === 'castReduction' || path === 'delayReduction' ? n / 100 : n); return; }
        if (!n) return;
        one[at[0]] = {}; one[at[0]][at[1]] = n;
        collectSimpleFields(one, source, kind);
      });
    }
    if (kind === 'equipment') { // 카드는 collectLegacyDirectFields가 모은다
      if (card.hpDrain) onHitEvent(source, kind, 'hpDrain', card.hpDrain);
      if (card.spDrain) onHitEvent(source, kind, 'spDrain', card.spDrain);
    }
    (card.hitStatus || []).forEach(function (e) { onHitEvent(source, kind, 'seProc', e); });
    (card.hitSpell || []).forEach(function (e) { onHitEvent(source, kind, 'autoSpell', refineSpell(e, refine)); });
    // 장비 전용: 정한 스킬을 맞혔을 때(skillStatus·skillSpell), 물리 공격으로 잠시 강해지기(autoBuff)
    (card.skillStatus || []).forEach(function (e) {
      onHitEvent(source, kind, 'skillStatus', { on: e.on, se: e.se, turns: e.turns, chance: e.chance + (e.perRefine || 0) * (refine || 0) });
    });
    (card.skillSpell || []).forEach(function (e) { onHitEvent(source, kind, 'skillSpell', e); });
    (card.autoBuff || []).forEach(function (e, i) {
      var id = source + '#' + i, payload = { id: id, rate: e.rate + (e.perRefine || 0) * (refine || 0), turns: e.turns };
      ['by', 'hurt', 'on'].forEach(function (k) { if (e[k]) payload[k] = e[k]; });
      onHitEvent(source, kind, 'autoBuff', payload);
      if (gearBuffOn(p, id)) collectCardFields(e.give, source, refine, kind);
    });
    ['skillGain', 'hitSp', 'selfStatus', 'comaRace'].forEach(function (k) {
      (card[k] || []).forEach(function (e) { onHitEvent(source, kind, k, e); });
    });
    [['hurtStatus', 'onDamaged'], ['hurtSelf', 'onDamaged'], ['hurtSpell', 'onDamaged'], ['killGain', 'onKill'], ['killDrop', 'onKill'], ['killGroup', 'onKill'], ['killZeny', 'onKill']].forEach(function (k) {
      (card[k[0]] || []).forEach(function (e) {
        fx.events[k[1]].push(Object.assign({ source: source, sourceType: kind, kind: k[0] }, refineSpell(e, refine)));
        ledger({ source: source, sourceType: kind, type: 'event', key: k[0], value: e, active: true });
      });
    });
    (card.cond || []).forEach(function (c) { if (isCardConditionMet(c.if, p, refine)) collectCardFields(c, source, refine, kind); });
    // 원작에는 있으나 게임에 아직 대응 기능이 없는 부분
    (card.notWorking || []).forEach(function (label) { fx.unsupported.push({ source: source, sourceType: kind, label: label }); });
  }

  function collectCardEffectObject(card, source) {
    var eff = card.effect;
    if (eff == null) return;
    if (typeof eff === 'string') {
      // P0-A 교정 이후 형제필드 문자열 effect는 항상 미검증/레거시 상태다 -- 활성화하지 않는다.
      fx.unsupported.push({ source: source, sourceType: 'card', label: 'string effect: ' + eff });
      ledger({ source: source, sourceType: 'card', type: 'unsupported', label: 'string effect: ' + eff, active: false });
      return;
    }
    if (typeof eff !== 'object') return;
    var type = eff.type;
    if ((type === 'stat' || type === 'mixed') && eff.stats) {
      Object.entries(eff.stats).forEach(function (pair) {
        var sk = pair[0], sv = pair[1];
        if (!(sk in fx.stat)) return;
        fx.stat[sk] += sv;
        ledger({ source: source, sourceType: 'card', type: 'stat', key: sk, value: sv, active: true });
      });
    }
    if (type === 'special' && eff.weaponUnbreakable) {
      fx.combat.unbreakWeapon = true;
      ledger({ source: source, sourceType: 'card', type: 'combat', key: 'unbreakWeapon', value: true, active: true });
    }
    if (type === 'raceBonus' && eff.race && eff.dmgMult) {
      onHitEvent(source, 'card', 'raceBonus', { race: eff.race, dmgMult: eff.dmgMult });
    }
    if ((type === 'seProc' || type === 'mixed') && eff.seProc) {
      onHitEvent(source, 'card', 'seProc', { se: eff.seProc.se, chance: eff.seProc.chance, turns: eff.seProc.turns });
    }
    if (type === 'lifesteal' && eff.chance && eff.spRate) {
      onHitEvent(source, 'card', 'lifesteal', { chance: eff.chance, spRate: eff.spRate });
    }
    if (eff.bonus) {
      Object.entries(eff.bonus).forEach(function (pair) {
        var bk = pair[0], bv = pair[1];
        if (bk === 'atk') fx.combat.atk += bv;
        else if (bk === 'hit') fx.combat.hit += bv;
        else if (bk === 'crit') fx.combat.crit += bv;
        else if (bk === 'pd' || bk === 'perfectFlee') fx.combat.pd += bv;
        else if (bk === 'maxHp') fx.combat.maxHp += bv;
        else if (bk === 'maxSp') fx.combat.maxSp += bv;
        else return;
        ledger({ source: source, sourceType: 'card', type: 'combat', key: bk, value: bv, active: true });
      });
    }
    if (type != null && KNOWN_ITEM_EFFECT_TYPES.indexOf(type) === -1) {
      fx.unsupported.push({ source: source, sourceType: 'card', label: 'unknown effect.type: ' + type });
      ledger({ source: source, sourceType: 'card', type: 'unsupported', label: 'unknown effect.type: ' + type, active: false });
    }
  }

  if (sets) sets.list.forEach(function (s) { setId = s.id; collectCardFields(s.fields, s.label, 0, 'combo'); });
  else Object.keys(p.equip).forEach(function (eqKey) {
    var itemName = p.equip[eqKey];
    if (!itemName) return;
    var parsed = parseItem(itemName);
    if (!parsed || !parsed.base) return;
    var base = parsed.base;

    if (_itemEffIsPending(base)) {
      fx.pending.push({ source: itemName, reason: '_pendingVerification' });
      ledger({ source: itemName, sourceType: 'equipment', type: 'pending', reason: '_pendingVerification', active: false });
    } else {
      collectCardFields(base, itemName, parsed.refine || 0, 'equipment');
    }

    if (Array.isArray(parsed.cards)) {
      parsed.cards.forEach(function (cn) {
        var cardKey = cn + ' 카드';
        var card = DB.items[cardKey];
        if (!card) return;
        if (_itemEffIsPending(card)) {
          fx.pending.push({ source: cardKey, reason: '_pendingVerification' });
          ledger({ source: cardKey, sourceType: 'card', type: 'pending', reason: '_pendingVerification', active: false });
          // .effect 객체만 미검증인 형태(71건)는 최상위 단순 필드가 별개로 확정된 값이라
          // 그대로 집계한다. 루트 자체가 미검증인 형태(형제필드 쉐이프, 2건)는 카드 전체가
          // 분쟁 대상이므로 최상위 단순 필드도 함께 억제한다(_itemEffIsRootPending).
          if (!_itemEffIsRootPending(card)) {
            collectSimpleFields(card, cardKey, 'card');
          }
          return;
        }
        collectCardFields(card, cardKey, parsed.refine || 0);
        collectCardEffectObject(card, cardKey);
        collectLegacyDirectFields(card, cardKey);
      });
    }
  });

  // 레거시 경로 전체 → proc 경로 전체 순서로 합친다(원본 processTurn의 두 별도 루프 순서와
  // 동일 -- 위 onHitEvent 주석 참조). 각 버퍼 내부는 이미 장비→카드 순서 그대로다.
  fx.events.onHit = fx.events.onHit.concat(onHitLegacyBuffer, onHitProcBuffer);

  return fx;
}

// calcStats()의 bonus 누산기에 fx를 합산한다. calcStats는 이 함수 호출 후에도
// bonus.atk/bonus.def/... 를 그대로 계속 쓸 수 있다(탑승·상태이상·스킬 패시브 등 다른
// 소스가 같은 누산기를 계속 채우기 때문 -- item-effects.js는 아이템/카드 소스만 안다).
function mergeItemEffectsIntoBonus(fx, bonus) {
  if (!fx || !bonus) return;
  _ITEM_EFF_SIMPLE_STAT_KEYS.forEach(function (key) { bonus[key] = (bonus[key] || 0) + fx.stat[key]; });

  bonus.atk = (bonus.atk || 0) + (fx.combat.atk || 0); // wAtk에는 기존 라인(탑승 보너스와 동일 경로)이 합산
  bonus.def = (bonus.def || 0) + (fx.combat.def || 0);
  _ITEM_EFF_SIMPLE_COMBAT_KEYS.forEach(function (key) { bonus[key] = (bonus[key] || 0) + (fx.combat[key] || 0); });

  bonus.pd = (bonus.pd || 0) + (fx.combat.pd || 0);
  if (fx.combat.doubleAtkCard) bonus.doubleAtkCard = (bonus.doubleAtkCard || 0) + fx.combat.doubleAtkCard;
  if (fx.combat.defIgnore) bonus.defIgnore = fx.combat.defIgnore;
  if (fx.combat.matk) bonus.matk = (bonus.matk || 0) + fx.combat.matk;
  if (fx.combat.magicImmune) bonus.magicImmune = true;
  if (fx.combat.spCostMul !== 1) bonus.spCostMul = (bonus.spCostMul == null ? 1 : bonus.spCostMul) * fx.combat.spCostMul;
  // (spCostMul은 승수이므로 기본값 1일 때는 굳이 곱하지 않는다 -- 부동소수 누적 오차 방지)
  if (fx.combat.armorElement) bonus.armorElement = fx.combat.armorElement;
  if (fx.combat.immune) {
    fx.combat.immune.forEach(function (im) {
      if (!bonus.immune) bonus.immune = [];
      if (bonus.immune.indexOf(im) === -1) bonus.immune.push(im);
    });
  }
  _ITEM_EFF_COUNTER_KEYS.forEach(function (key) {
    if (!fx.combat[key]) return;
    if (!bonus[key]) bonus[key] = {};
    Object.entries(fx.combat[key]).forEach(function (pair) {
      bonus[key][pair[0]] = (bonus[key][pair[0]] || 0) + pair[1];
    });
  });
  if (fx.skill.skillDmg) {
    if (!bonus.skillDmg) bonus.skillDmg = {};
    Object.entries(fx.skill.skillDmg).forEach(function (pair) {
      bonus.skillDmg[pair[0]] = (bonus.skillDmg[pair[0]] || 0) + pair[1];
    });
  }
  if (fx.skill.grantSkill) {
    if (!bonus.grantSkill) bonus.grantSkill = {};
    Object.entries(fx.skill.grantSkill).forEach(function (pair) {
      bonus.grantSkill[pair[0]] = Math.max(bonus.grantSkill[pair[0]] || 0, pair[1]);
    });
  }
  if (fx.combat.dropBonus) {
    fx.combat.dropBonus.forEach(function (d) {
      if (!bonus.dropBonus) bonus.dropBonus = [];
      bonus.dropBonus.push(d);
    });
  }
}

// ══════════════════════════════════════════════
// P0-C2 — SP 소비 / 캐스팅 소비처 연결
//
// getSkillSpCost(baseCost, stats)는 스킬의 DB 기본 SP 비용에 아이템 효과의
// spCostMul(calcStats 반환 객체의 stats.cardSpCostMul, 기본값 1 -- 곱셈 승수이지
// 퍼센트가 아니다. 1.0=변화 없음, 0.7=30% 절감, 1.5=50% 증가)을 곱한 실제 비용을
// 계산한다. 반올림은 Math.floor를 쓴다 -- 새로 정하는 규칙이 아니라, 이 프로젝트가
// castReduction으로 쿨다운을 깎을 때 이미 쓰는 것과 똑같은 방식이다
// (`Math.floor(skObj.cooldown*(1-s.castReduction))` 등, template.html 참조). 이
// 프로젝트의 파생 수치 계산은 전부 Math.floor를 쓰고(피해/경험치/제련보너스 등),
// Math.ceil은 시간 카운트다운류에만, Math.round는 ms→틱 단위 변환에만 쓰인다 --
// SP 비용은 "파생 자원 수치"이지 카운트다운이나 단위 변환이 아니므로 floor가 기존
// 스타일과 맞다.
//
// SP 충분 여부 판정과 실제 차감이 반드시 이 함수 하나를 거쳐야 한다 -- 자동사냥
// 스킬 선택(4곳: 힐/티어/버프/폴백)과 실제 차감(1곳), 수동 스킬 사용의 판정·차감·환불
// (3곳)까지 총 8개 호출부가 전부 이 값을 봐야 "판정 40인데 차감 28" 같은 불일치가
// 생기지 않는다(P0-C2 지시 §5).
//
// P2-A.5 확장(bUseSPrate): rAthena skill.cpp 실코드 확인(`skill_get_requirement`,
// pinned commit e985006) 결과 실제 SP 소비식은
//   req.sp = base_sp_cost (+ sp_rate 항, 별개 스킬 자체 메커닉이라 여기 대상 아님)
//   if (dsprate != 100) req.sp = req.sp * dsprate / 100;   // 정수 나눗셈(절삭)
//   ... (skillusesprate/skillusesp -- bUseSPrate와 무관한 별개 상수, 대상 아님)
//   req.sp = cap_value(req.sp * sp_skill_rate_bonus/100, 0, SHRT_MAX);
// dsprate는 status.cpp에서 100을 기준으로 시작해 `sd->dsprate += val`(additive,
// P2-A.5 재확인)로 누적되고 `if(dsprate<0) dsprate=0` 하한 clamp가 걸린다(음수로
// 못 내려감, 0%가 하한). 새 canonical 필드 spCostRatePct(additive, "10=10%")를
// stats.cardSpCostRatePct로 노출해 (100+spCostRatePct)/100을 rate 배율로 삼고,
// 기존 spCostMul(콤보 SAFE 취소 사유였던 그 곱연산 필드, db-items.json에 실제
// 사용처 0건 재확인됨)은 건드리지 않은 채 같은 최종 곱셈에 함께 곱한다 -- 둘 다
// 기본값(0%/1.0)일 때 기존 결과와 완전히 동일(zero-effect parity).
function getSkillSpCost(baseCost, stats) {
  var legacyMul = (stats && stats.cardSpCostMul != null) ? stats.cardSpCostMul : 1;
  var ratePct = (stats && stats.cardSpCostRatePct != null) ? stats.cardSpCostRatePct : 0;
  var rateMul = Math.max(0, 100 + ratePct) / 100; // dsprate 0% 하한 clamp와 동일
  return Math.max(0, Math.floor((baseCost || 0) * rateMul * legacyMul));
}

// ══════════════════════════════════════════════
// P0-C3 — 받는 피해 감소 / 상태 면역 소비처 연결
//
// applyIncomingItemReduction(damage, context, stats)는 몬스터로부터 받는 전투 피해에
// dmgReduceAll/raceDmgReduce/elemReduce(모두 calcStats() 반환의 cardXxx 필드, 즉
// collectItemEffects → calcStats 정본 경로를 거친 값)를 적용한다. rangedDmgReduce는
// 이번 단계에서 소비하지 않는다 -- processTurn()의 몬스터 공격 해석에 "이 공격이
// 원거리인가"를 판별할 수 있는 메타데이터가 전혀 없다(m.range는 몬스터 편집기 폼에만
// 쓰이고 전투 계산에서는 한 번도 읽히지 않는다, m.distance는 "교전 전 접근 턴수"일 뿐
// 공격 자체의 원거리 여부가 아니다 -- 실제 전수 조사 결과, ITEM_EFFECT_DEFENSE_PATCH_NOTES.md
// 참조). 억지 ranged boolean을 만들지 않는다.
//
// 단위: raceDmgReduce/elemReduce/dmgReduceAll는 db-items.json에 이 필드를 쓰는 항목이
// 0건이라 실제 데이터로 확정할 수 없다. maxHpPct/maxSpPct/hpRegenPct/spRegenPct(같은
// collectItemEffects 반환 객체의 형제 필드)가 전부 "10 = 10%"를 뜻하는 원시 퍼센트 값을
// 저장하고 소비 시 /100 하는 방식이므로(template.html calcStats 참조), 다수 형제 필드의
// 관례를 따라 이 세 필드도 "10 = 10%"로 취급한다 -- 이것은 원작(rAthena) 근거가 아니라
// 이번에 정하는 TextRAG canonical rule이다(과제 지시 §9, 근거는 patch notes에 기록).
//
// 중첩 규칙(역시 TextRAG canonical rule, live 데이터 0건): processTurn()의 기존 방어
// 상태이상 체인(devotion→디바인프로텍션→kyrie→diamondBody→defender→siegfried→godsBless)이
// 이미 "각 출처가 순차적으로 (1-비율)을 곱한다"는 방식으로 여러 감소 출처를 합성하고
// 있으므로, item reduction도 같은 방식(순차 곱연산: 전체 → 종족 → 속성)을 따른다 --
// 합산 후 한 번에 곱하는 방식으로 새로 설계하지 않는다.
//
// 최종 clamp(Math.max(1,...))는 이 함수의 책임이 아니다 -- 기존 체인의 다른 모든 단계와
// 마찬가지로 호출부가 감싼다(과제 지시 §10). 이 함수는 감소만 계산해 돌려준다.
function applyIncomingItemReduction(damage, context, stats) {
  if (!stats || !damage) return damage;
  var ctx = context || {};
  var result = damage;
  // 소수점은 기존처럼 마지막까지 유지한다. 분석에는 각 단계의 누적 결과만 전달한다.
  function scale(factor,key,label,condition){
    result *= factor;
    if(ctx.trace && factor!==1) ctx.trace.step(label,result,key,condition);
  }
  var all = stats.cardDmgReduceAll;
  if (all) scale(1 - all / 100,'dmgReduceAll','전체 피해');
  var raceMap = stats.cardRaceDmgReduce;
  if (raceMap && ctx.attackerRace != null) { // 원작: subrace[종족] + subrace[RC_ALL]을 더한 뒤 한 번 적용
    scale(1 - ((raceMap[ctx.attackerRace] || 0) + (raceMap['모든 종족'] || 0)) / 100,'raceDmgReduce',ctx.attackerRace+' 내성',ctx.attackerRace);
  }
  var elemMap = stats.cardElemReduce;
  // 불사신 지그프리드는 장비의 속성 내성과 더한 뒤 한 번 적용한다(원작 subele)
  var gearElem = elemMap && ctx.element != null ? elemMapValue(elemMap, ctx.element) : 0;
  var songElem = ctx.element != null && ctx.element !== '무속성' ? stats.songElemReduce || 0 : 0;
  if (gearElem || songElem) scale(Math.max(0, 100 - gearElem - songElem) / 100,gearElem?'elemReduce':null,ctx.element+' 내성',ctx.element);
  var mobCut = ctx.kind === 'physical' && stats.itemEffects && stats.itemEffects.combat.mobDmgReduce; // bAddDefMonster
  if (mobCut && mobCut[ctx.attackerName]) scale(1 - mobCut[ctx.attackerName] / 100,'mobDmgReduce',ctx.attackerName+' 내성',ctx.attackerName);
  var physCut = ctx.kind === 'physical' && stats.itemEffects && stats.itemEffects.combat.physDmgReduce;
  if (physCut) scale(1 - physCut / 100,'physDmgReduce','물리 내성');
  var sizeMap = stats.itemEffects && stats.itemEffects.combat.sizeDmgReduce;
  if (sizeMap && sizeMap[ctx.attackerSize]) scale(1 - sizeMap[ctx.attackerSize] / 100,'sizeDmgReduce',ctx.attackerSize+' 내성',ctx.attackerSize);
  var classMap = stats.itemEffects && stats.itemEffects.combat.classDmgReduce;
  var cls = ctx.boss ? '보스' : '일반';
  if (classMap && classMap[cls]) scale(1 - classMap[cls] / 100,'classDmgReduce',cls+' 몬스터 내성',cls);
  // rAthena BF_LONG: 공격자 사거리 > 3 (battle.cpp is_infinite_defense/range 판정과 같은 기준)
  if (stats.cardRangedDmgReduce && ctx.kind === 'physical' && ctx.ranged) scale(1 - stats.cardRangedDmgReduce / 100,'rangedDmgReduce','원거리 내성');
  // 갑옷 속성(bDefEle): 게임이 이미 쓰는 속성표를 방어 쪽에 그대로 적용한다
  var armor = stats.statusElement || stats.buffElement || (stats.itemEffects && stats.itemEffects.combat.armorElement); // 얼면 수, 굳으면 지속성
  if (armor && ctx.element != null) scale(elemRate(ctx.elementMatrix, ctx.element, armor, 1),
    stats.statusElement||stats.buffElement?null:'armorElement',
    (stats.statusElement?'상태 이상':stats.buffElement?'속성 부여':'방어구')+' · '+ctx.element+' → '+armor,armor); // 갑옷 속성은 항상 1레벨
  return result;
}

// isStatusImmune(status, stats)는 collectItemEffects가 이미 정규화해 둔
// stats.cardImmune(문자열 배열, DB.statusEffects 정본 키 -- poison/stun/freeze/stone/
// curse/blind/silence/sleep/bleeding/chaos)만 본다. DB.items를 다시 읽지 않는다.
// _pendingVerification 표시 면역 효과는 collectItemEffects 단계에서 애초에
// stats.cardImmune에 들어가지 않으므로(파이프라인 구조상 도달 불가), 여기서 별도로
// pending을 걸러낼 필요가 없다.
// 상태 내성(bResEff): 걸릴 확률에 곱한다. 원작은 확률에서 그 비율만큼 덜어 낸다(status_get_sc_def).
function statusResistMul(status, stats) {
  var c = stats && stats.itemEffects && stats.itemEffects.combat, r = c && c.statusResist && c.statusResist[status];
  return r ? Math.max(0, 1 - r / 100) : 1;
}
function isStatusImmune(status, stats) {
  var list = stats && stats.cardImmune;
  return !!(list && list.indexOf(status) !== -1);
}

// ══════════════════════════════════════════════
// P0-C4 — grantSkill / soulgain(onKill) / dropBonus 소비처 연결
//
// getEffectiveSkills(player, stats)는 "영구 습득 스킬(player.skills, 절대 변경하지 않음)"과
// "현재 장비가 부여한 스킬"(calcStats() 반환의 stats.cardGrantSkill -- collectItemEffects가
// 이미 여러 장비/카드 사이에서 Math.max로 병합해 둔 값)을 합쳐 "지금 사용 가능한" 스킬
// 레벨 맵을 만든다. 같은 스킬이 양쪽에 있으면 더 높은 레벨을 쓴다(과제 §3의 두 예시:
// 영구3+부여1→3, 영구1+부여5→5). 이 함수는 player.skills를 절대 쓰지 않는다 -- 반환값은
// 매번 새로 만든 객체이므로 장비를 해제하면 다음 호출에서 즉시 그 스킬이 사라진다(세이브
// 데이터에 흔적을 남기지 않는다).
//
// 이 함수는 "액티브/버프 스킬을 지금 쓸 수 있는가"를 묻는 지점에만 쓴다(자동사냥 후보 산정,
// useSkill()의 사용 가능 판정, 핫바 등록 목록). 스킬 포인트 투자(upgradeSkill/showSkillModal),
// 전직(doJob), 탑승 조건(mount) 등 "영구 습득 여부" 자체가 필요한 판정은 이 함수를 쓰지
// 않고 player.skills를 그대로 읽는다 -- 구분 근거와 전수 목록은
// ITEM_EFFECT_UTILITY_PATCH_NOTES.md 참조.
function getEffectiveSkills(player, stats) {
  var learned = (player && player.skills) || {};
  var eff = {};
  Object.keys(learned).forEach(function (sn) { eff[sn] = learned[sn]; });
  var granted = stats && stats.cardGrantSkill;
  if (granted) {
    Object.keys(granted).forEach(function (sn) {
      var glv = Number(granted[sn]) || 0;
      if (glv > (eff[sn] || 0)) eff[sn] = glv;
    });
  }
  return eff;
}

// getItemDropBonus(stats)는 stats.cardDropBonus(collectItemEffects가 이미 소스별로 모아둔
// 원시 값 배열)를 합산해 하나의 가산 비율로 만든다.
//
// 0.05 = +5%p인 소수 가산값이고 카드와 일반 드롭에 똑같이 더한다. 여러 소스도 더한다.
function getItemDropBonus(stats) {
  var list = stats && stats.cardDropBonus;
  if (!list || !list.length) return 0;
  var sum = 0;
  list.forEach(function (v) { sum += Number(v) || 0; });
  return sum;
}

// ══════════════════════════════════════════════
// P0-C5 — 공격 측(player→monster) 아이템/카드 효과 정리
//
// raceAtk/elemAtk/sizeAtk/bossAtk/atkPct/defIgnore 6개는 이번 단계 이전부터 이미
// processTurn()의 평타(정상 공격) 블록에서 실제로 소비되고 있었다(calcStats() 반환의
// cardRaceAtk/cardElemAtk/cardSizeAtk/cardBossAtk/cardAtkPct/cardDefIgnore를 그 자리에서
// 직접 읽음). 이번 단계는 새 동작을 추가하는 게 아니라, 그 자리에 있던 계산을 그대로(순서·
// 반올림 위치 불변) 여기로 옮겨 이름을 붙인 것뿐이다 -- 실행 위치가 바뀌면(예: DEF 감산 전
// 적용이던 것을 감산 후로 옮기면) 결과가 달라질 수 있어서, 호출부는 원래와 정확히 같은
// 지점(rawAtk를 만들기 직전, DEF 감산 이전)에서만 이 함수들을 부른다.
//
// magicRaceAtk/skillDmg/doubleAtkCard는 이번 단계에서 연결하지 않는다(위 collectItemEffects
// 안의 각 필드별 주석과 ITEM_EFFECT_OFFENSE_PATCH_NOTES.md 참조) -- 공통 소비 지점이 없거나
// (마법 피해는 스킬마다 개별 하드코딩), 단위/중첩 규칙을 뒷받침할 근거가 없다
// (doubleAtkCard). collector는 계속 값을 모아 두므로 근거가 확보되면 나중에 연결한다.

// 카드 종족/속성/크기/보스 배율. 평타와 물리 스킬이 함께 쓴다.
// target(t)에 없는 정보(예: race 미지정 몬스터)는 자동으로 미적용된다(추정하지 않음).
// 고스트 속성은 몬스터 자료에 '유령속성', 속성표·카드에 '염속성'으로 적혀 있다 -- 같은 속성으로 읽는다
function elemMapValue(map, element) {
  return (map && map[element === '유령속성' ? '염속성' : element]) || 0;
}
// 원작 battle_calc_cardfix: 같은 종류끼리는 더하고, 종류가 다르면 곱한다.
// 수련과 기 구체(1개마다 3) 피해(pre-re battle_addmastery): 방어를 뺀 뒤에 더해 방어와 스킬 배율을 받지 않는다
function ridesPeco(p) { return !!p.mount && (p.mount.type === '페코페코' || p.mount.type === '그란드 페코') || ((p.skills && p.skills['페코페코 기수']) || 0) > 0; }
function masteryDamage(target, stats) {
  var m = stats && stats.mastery, orbs = stats && stats.sphereAtk || 0; if (!m) return orbs;
  return orbs + m.atk + (target.race === '악마' || mobElem(target) === '불사속성' ? m.demon : 0) + (target.race === '동물' || target.race === '곤충' ? m.beast : 0);
}
// 쉴드 부메랑·쉴드 체인·침투경·아수라 패황권은 수련·기 구체 피해도, 제련·별의 조각 공격력도 받지 않는다
function noMastery(stats) { return Object.assign({}, stats, { mastery: null, sphereAtk: 0, refineBonus: 0, starAtk: 0 }); }
// 제련과 별의 조각 공격력. 공격력 표시(weaponAtk)에는 들어 있지만 원작처럼 배율·방어를 거치지 않고 방어를 뺀 뒤에 더한다
function afterDefAtk(stats) { return (stats && stats.refineBonus || 0) + (stats && stats.starAtk || 0); }
// 치명타·아수라 패황권: 방어를 통째로 무시한다(몬스터가 방어를 90으로 올려도)
function pierced(stats) { return Object.assign({}, stats, { cardDefIgnore: true }); }
function applyOutgoingRaceElemSizeBossAtk(mul, target, stats) {
  if (!stats || !target) return mul;
  var c = stats.itemEffects && stats.itemEffects.combat || {}, of = function (map, key) { return (map && map[key]) || 0; };
  return [
    of(stats.cardRaceAtk, target.race),
    elemMapValue(stats.cardElemAtk, mobElem(target)),
    of(stats.cardSizeAtk, target.size),
    of(c.groupAtk, target.group),
    (c.physicalDamagePct || 0) + (isBossType(target) && stats.cardBossAtk || 0), // bAddClass: Class_All과 Class_Boss는 한 묶음
    of(c.mobAtk, target.name),
    (stats.longRange === undefined ? stats.usesArrow : stats.longRange) && c.rangedAtkPct || 0
  ].reduce(function (m, pct) { return m * (100 + pct) / 100; }, mul);
}

// ATK% -- 기존 cardAtkMul 그대로. 10=10%(퍼센트 값, 형제 필드 atkPct와 같은 관례).
function getOutgoingAtkPctMul(stats) {
  return 1 + ((stats && stats.cardAtkPct) || 0) / 100;
}

// DEF 무시 -- 기존 effSoftDef/effHardDef 그대로. soft/hard DEF를 완전히 0으로 만드는 전부
// 아니면 전무(all-or-nothing) 방식이며(부분 무시 아님), 이 기존 동작을 그대로 옮긴다.
function ignoresDef(target, stats) {
  var di = stats && stats.cardDefIgnore;
  if (di === true || (di === 'normal' && !isBossType(target))) return true;
  var c = stats && stats.itemEffects && stats.itemEffects.combat;
  return !!(c && c.defIgnoreRace && target && c.defIgnoreRace.indexOf(target.race) !== -1);
}
function getOutgoingDefIgnore(target, stats) {
  var ignore = ignoresDef(target, stats);
  return {
    softDef: ignore ? 0 : ((target && target.softDef) || 0),
    hardDef: ignore ? 0 : ((target && target.def) || 0),
  };
}

// ══════════════════════════════════════════════
// P0-C1 — 전투 중 카드 사건 효과 실행 경로 단일화
//
// triggerItemEffects(eventName, context, events)는 collectItemEffects()가 이미 정규화해
// 둔 fx.events.onHit(등)을 그대로 실행한다. processTurn()은 더 이상 장착 카드를
// parseItem()/DB.items로 다시 파싱하지 않는다 — 한 턴의 calcStats() 결과(s.itemEffects)만
// 쓴다.
//
// 원본 processTurn()에는 이 실행이 "레거시 경로"(hpDrain/spDrain/inflict/autoSpell, 항상
// 실행)와 "proc 경로"(raceBonus/seProc/lifesteal, target.currentHp>0일 때만 실행)라는
// 서로 다른 가드 조건의 두 별도 루프로 있었다. 이 차이는 실수가 아니라 원본 그대로 보존해야
// 하는 동작이라, triggerItemEffects 자체는 가드를 걸지 않고(어떤 이벤트든 넘어오면 실행),
// 호출부(processTurn)가 이벤트 목록을 kind로 갈라 두 번 호출하면서 각자의 가드 조건을
// 유지한다. collectItemEffects()는 이미 onHit 배열을 "레거시 전체 → proc 전체" 순서로
// 만들어 두므로(§ onHitEvent 주석), kind로 필터링해도 각 부분 집합 내부 순서는
// 원본과 동일한 장비→카드 순서가 유지된다.
//
// Math.random() 호출 횟수와 순서를 원본과 정확히 맞추는 것이 최우선이다 — 새로운 판정을
// 추가하거나 "더 올바른 방식"으로 고치지 않는다(P0-C1 지시 §6·§7).
function triggerItemEffects(eventName, context, events) {
  if (!events || !events.length) return;
  var log = context.log || function () {};
  var random = context.random || Math.random;
  events.forEach(function (evt) {
    if (eventName === 'onHit') _triggerOnHitEvent(context, evt, log, random);
    else if (eventName === 'onKill') _triggerOnKillEvent(context, evt, log);
    // onDamaged는 triggerCardHurt()가 실행한다. onTick은 아직 자료·소비처가 없다.
  });
}

// P0-C4: onKill -- 현재 soulgain 하나뿐이다. 원본(useSkill()의 처치 후처리 직접 재파싱)에는
// random() 호출이 없었으므로(종족 일치 시 결정적으로 SP 회복) 여기서도 추가하지 않는다.
// 적용 범위는 원본 그대로 useSkill()의 수동 처치 경로뿐이다 -- processTurn()의 자동
// 스킬/평타/광역 처치 경로에는 원래도 soulgain이 없었으므로 이번에 새로 넣지 않는다
// (ITEM_EFFECT_UTILITY_PATCH_NOTES.md §5 참조).
function _triggerOnKillEvent(context, evt, log) {
  var p = context.player, t = context.target;
  switch (evt.kind) {
    case 'soulgain':
      if (t && t.race && evt.race === t.race) {
        var sg = evt.sp || 0;
        p.sp = Math.min(p.maxSp, p.sp + sg);
        log('💜 <b>[소울게인]</b> ' + evt.race + ' 처치 SP +' + sg + '!', 'system');
      }
      break;
    default:
      break;
  }
}

function _triggerOnHitEvent(context, evt, log, random) {
  var p = context.player, t = context.target;
  switch (evt.kind) {
    case 'raceBonus':
      // 원본: cardEff.type==='raceBonus' && cardEff.race===t.race && cardEff.dmgMult 일 때만.
      // random() 호출 없음 -- 결정적 배율 적용.
      if (evt.race === t.race && evt.dmgMult) {
        var bonusDmg = Math.floor(context.damage * (evt.dmgMult - 1));
        t.currentHp -= bonusDmg;
        context.damage += bonusDmg;
        log('🃏 <b>[' + evt.source + ']</b> ' + t.race + ' 추가 데미지 <span class="hl-dmg">+' + bonusDmg + '</span>', 'combat');
      }
      break;
    case 'seProc':
      // 원본: 이벤트가 존재하면(=원래 cardEff.seProc가 있었으면) 항상 random() 1회 호출.
      applyMobStatus(t, evt.se, { chance: evt.chance, secs: evt.turns, srcLv: p.baseLv, srcLuk: context.stats && context.stats.luk, log: log, random: random });
      break;
    case 'lifesteal':
    case 'hpDrain':
    case 'spDrain': {
      const hp=evt.kind==='hpDrain', card=evt.kind==='lifesteal';
      if(random()>=(card?evt.chance:evt.rate)||(hp&&isBerserk(p))) break;
      const key=hp?'hp':'sp', cap=hp?p.maxHp:p.maxSp;
      const gain=Math.min(cap-p[key],Math.floor(context.damage*(card?evt.spRate:evt.pct)));
      if(gain>0){
        p[key]+=gain;
        const source=evt.source||(hp?'흡혈':'SP 흡수');
        log('🃏 <b>['+source+']</b> '+(hp?'흡혈 · HP':'SP 흡수')+' +'+gain,'heal battle-event');
        if(context.record) context.record('recovery',{kind:'gear',source,[key]:gain});
      }
      break;
    }
    case 'inflict':
      // 원본은 stun/confusion/random_debuff 각각 자기 하위 필드가 있을 때만 random()을
      // 부른다(세 필드가 모두 있으면 최대 3~4회 호출) -- 하위 필드 존재 여부로 개별 가드.
      if (evt.stun) applyMobStatus(t, 'stun', { chance: evt.stun, srcLv: p.baseLv, log: log, random: random });
      if (evt.confusion) applyMobStatus(t, 'chaos', { chance: evt.confusion, srcLv: p.baseLv, log: log, random: random });
      if (evt.random_debuff && random() < evt.random_debuff) {
        var dbs = ['stun', 'silence', 'sleep', 'blind', 'confusion'];
        var d = dbs[Math.floor(random() * dbs.length)];
        applyMobStatus(t, d, { srcLv: p.baseLv, log: log, random: random });
      }
      break;
    case 'autoSpell':
      // 원본: c.autoSpell이 존재하면 항상 random() 1회 호출(rate는 ||0 폴백).
      if (random() < (evt.rate || 0)) {
        var r = castItemSpell(evt, p, context.stats, t, context.DB, random);
        if (r) log('✨ <b>[오토스펠]</b> ' + r.msg, r.reflected?'warning battle-event':'crit');
      }
      break;
    default:
      break;
  }
}


// rAthena pre-RE e985006: bAddClass applies to weapon damage; penetration replaces
// ordinary DEF reduction with (hard DEF + soft DEF)/100. Critical hits do not pierce.
// ── 몬스터에게 걸리는 상태이상 (2026-12-31, rAthena pre-re b8c1634 status.cpp) ── 값 = 남은 초.
// 보스형 구분은 원작 표시(db-monsters의 bossType: '보스형' | 'MVP')를 따른다. HP로 짐작하지 않는다 (2027-01-01).
// 전투 특성(상태이상·즉사·훔치기 면역, 보스 카드, 강한 기술)은 모두 이것으로 묻는다. 전투 개체의 isMvp는 「맵 보스로 나온 개체」라는
// 뜻일 뿐이라(출현·부하·처치 기록) 전투 특성에 쓰지 않는다: 프루스는 맵 보스지만 원작에서 보통 몬스터다.
function isBossType(m) { return !!(m && m.bossType); }
// 보스형에게 아무 효과가 없는 스킬(원작 status.yml의 BossResist, pc_steal_item). 자동 사냥은 고르지 않는다
var BOSS_RESIST_SKILLS = ['프로보크', '민첩성 감소', '스트립 헬름', '스트립 쉴드', '스트립 아머', '스트립 웨폰', '풀 스트립', '클로즈 컨파인', '스톤 커스', '렉스 디비나', '팽 보이스', '스틸', '스틸 코인'];
function bossResistsSkill(name, m) { return isBossType(m) && BOSS_RESIST_SKILLS.indexOf(name) !== -1; }
function bossResistMsg(emoji, name, lv) { return { msg: emoji + ' <b>[' + name + ' Lv.' + lv + ']</b> 보스형에게는 통하지 않습니다.', type: 'miss' }; }
var MOB_STATUS_DEF = {
  poison:   { name: '독',   emoji: '☠️', secs: 60 },
  curse:    { name: '저주', emoji: '👻', secs: 30 },
  silence:  { name: '침묵', emoji: '🤐', secs: 30 },
  chaos:    { name: '혼란', emoji: '🌀', secs: 30 },
  blind:    { name: '암흑', emoji: '🌑', secs: 30 },
  bleeding: { name: '출혈', emoji: '🩸', secs: 120 },
  // hold = 행동 불능(한 번에 하나만), wake = 피해를 받으면 풀림
  stun:       { name: '스턴', emoji: '😵', secs: 5,  hold: true },
  sleep:      { name: '수면', emoji: '💤', secs: 30, hold: true, wake: true },
  freeze:     { name: '동빙', emoji: '🧊', secs: 12, hold: true, wake: true },
  stoneCurse: { name: '석화', emoji: '🗿', secs: 20, hold: true, wake: true },
  stoneWait:  { name: '석화 진행', emoji: '🗿', secs: 5 },   // 공격·스킬만 못 하고, 끝나면 석화가 된다
};
// 얼음벽(WZ_ICEWALL): 체력 200+200×Lv이 1초에 50씩 줄어 4+4×Lv초를 버틴다. 거리가 있는 적만 가로막고,
// 보스는 돌아서 온다. 이미 막힌 적에게 겹쳐 세울 수 없다.
// 조인트 비트(부위는 m._joint)는 보스에게도 걸린다. 풀 스트립: 공격력 -25%, 방어력 -15%, VIT·INT -40%
MOB_STATUS_DEF.jointBeat = { name: '관절 부상', emoji: '🦴', secs: 30, boss: true };
MOB_STATUS_DEF.fullStrip = { name: '장비 해제', emoji: '🧤', secs: 90 };
// 약화 스킬(2027-01-01). 앵클 스네어와 매혹의 윙크는 원작에서 보스형에게도 걸린다(BossResist 없음).
// 매혹: 스킬만 못 쓰고, 피해를 받으면 풀린다. 민첩성 감소량은 m._decAgi. 스트립 헬름: INT -40%
MOB_STATUS_DEF.ankle = { name: '발 묶임', emoji: '🪤', secs: 4, boss: true };
MOB_STATUS_DEF.confine = { name: '구속', emoji: '⛓️', secs: 10 };
MOB_STATUS_DEF.charm = { name: '매혹', emoji: '😉', secs: 10, boss: true, wake: true };
MOB_STATUS_DEF.decAgi = { name: '민첩성 감소', emoji: '🐢', secs: 40 };
MOB_STATUS_DEF.stripHelm = { name: '투구 해제', emoji: '👑', secs: 90 };
// 영원의 혼돈(pre-re): VIT 방어만 0이 되고 장비 방어(DEF)는 그대로다. 보스형에게도 걸린다
MOB_STATUS_DEF.eternalChaos = { name: '영원의 혼돈', emoji: '🎶', secs: 60, boss: true };
// 베넘 스플래셔(pre-re): 폭탄을 단 적이 먼저 쓰러지면 터지지 않는다. 스킬 레벨은 m._splashLv
MOB_STATUS_DEF.splasher = { name: '독 폭탄', emoji: '💣', secs: 2 };
// 그림투스: 1초 동안 걸음만 50% 느려진다. 때릴 때마다 다시 걸리므로 알림은 내지 않는다
MOB_STATUS_DEF.slowed = { name: '감속', emoji: '🦶', secs: 1, quiet: true };
function setMobTimer(m, key, secs) {
  if (!m.statusEffects) m.statusEffects = {};
  startMobClock(m);
  m.statusEffects[key] = secs;
}
// 적에게 거는 노래와 춤(pre-re, 2027-01-01). 효과는 부른 사람의 statusEffects에 남고, 새로 나타난 적에게도 미친다.
// 불협화음 3초마다 피해, 자장가 6초마다 수면 판정(둘 다 시작할 때 한 번 먼저), 썰렁한 농담은 3초 뒤 한 번.
function playerSong(key) { return typeof G !== 'undefined' && G && G.player && G.player.statusEffects && G.player.statusEffects[key] || null; }
function singDissonance(song, mobs, DB) {
  var sum = 0;
  mobs.forEach(function (m) {
    if (!(m.currentHp > 0)) return;
    var d = elemDmg(DB, '무속성', m, song.dmg);   // 방어와 카드는 보지 않고 속성만 본다
    m.currentHp -= d; sum += d;
    if (d > 0 && song.record) song.record(m, d);
  });
  return sum;
}
function singLullaby(p, song, mobs, log) {
  mobs.forEach(function (m) { applyMobStatus(m, 'sleep', { chance: (song.int + 100 + Math.floor(Math.random() * 201)) / 1000, srcLv: p.baseLv, log: log }); });
}
// 나에게 거는 노래와 춤(pre-re). lesson: 바드는 악기 수련, 댄서는 채찍 수련 레벨. 원작은 부른 사람이 효과를 받지 못하지만 혼자 하는 게임이라 받는다.
// 이둔의 사과의 최대 HP 식은 고정한 rAthena 커밋에 없어 클래식 위키(idrowiki.org/klasik)의 표를 따랐다.
function songBuff(key, lv, s, lesson) {
  var by = function (stat, n) { return Math.floor((s[stat] || 0) / n); }, half = Math.floor(lesson / 2);
  switch (key) {
    case 'whistle': return { turns: 60, flee: lv + by('agi', 10) + half, pd: Math.floor((lv + 1) / 2) + by('luk', 30) + Math.floor(lesson / 5) };
    case 'sunsetCross': return { turns: 120, rate: (5 + lv + by('agi', 20) + half) / 100 };
    case 'bragi': return { turns: 180, castReduce: (3 * lv + by('dex', 10) + lesson) / 100, delayReduce: ((lv < 10 ? 3 * lv : 50) + by('int', 5) + 2 * lesson) / 100 };
    case 'idunApple': return { turns: 180, sec: 0, hpPct: 5 + 2 * lv + by('vit', 10) + lesson, heal: 30 + 5 * lv + by('vit', 2) + 5 * lesson };
    case 'humming': return { turns: 60, hit: 1 + 2 * lv + by('dex', 10) + lesson };
    case 'luckyKiss': return { turns: 120, crit: 10 + lv + by('luk', 10) + lesson / 2 };
    // 합주: 능력치와 수련이 들어가지 않는다
    case 'warDrum': return { turns: 60, atk: 25 * (lv + 1), def: 2 * (lv + 1) };
    case 'nibelung': return { turns: 60, atk: 25 * (lv + 2) };                                   // 4레벨 무기에만
    case 'siegfried': return { turns: 60, eleRes: (55 + 5 * lv) / 100, statusRes: lv / 10 };      // 무속성을 뺀 모든 속성
    case 'intoAbyss': return { turns: 60 };                                                       // 젬스톤을 쓰지 않는다
    case 'richManKim': return { turns: 60, expPct: 25 + 11 * lv };                               // 보스형 제외
    case 'serviceForYou': return { turns: 180, spPct: 15 + lv + by('int', 10) + half, spReduce: 20 + 3 * lv + by('int', 10) + half };
  }
}
function healIdun(p, song) {
  var heal = p.statusEffects.berserk ? 0 : Math.min(song.heal, p.maxHp - p.hp);
  if (heal > 0) p.hp += heal;
  return Math.max(0, heal);
}
// 노래와 춤은 한 번에 하나다. 그치면 독창 여덟 곡은 효과가 20초 남고(원작 Duration2) 나머지와 합주는 바로 끝난다
var SONG_ECHO = ['whistle', 'sunsetCross', 'bragi', 'idunApple', 'humming', 'luckyKiss', 'serviceForYou', 'dontForget'];
function playingSong(p, DB) { return SONGS.find(function (n) { var b = p.statusEffects && p.statusEffects[DB.skills[n] && DB.skills[n].buffKey]; return b && b.own; }) || null; }
function stopSongs(p, DB, keep) {
  return SONGS.filter(function (n) {
    var key = DB.skills[n] && DB.skills[n].buffKey, b = key && p.statusEffects && p.statusEffects[key];
    if (!b || !b.own || n === keep) return false;
    if (SONG_ECHO.indexOf(key) === -1) delete p.statusEffects[key];
    else { delete b.own; b.turns = Math.min(b.turns, 20); }
    return true;
  });
}
function tickSongs(p, mobs, DB, log, record) {
  var se = p.statusEffects || {}, a = se.dissonance, b = se.lullaby, c = se.joke, d = se.idunApple, x = se.scream;
  // 부르는 중에 악기나 채찍을 놓으면 내가 부른 노래는 끊긴다(남이 걸어 준 노래는 그대로)
  if (p.weaponType && !holdsInstrument(p)) stopSongs(p, DB, null).forEach(function (n) { log('🎵 악기나 채찍을 놓아 ' + n + josa(n, '이가') + ' 끊겼습니다.', 'system'); });
  a = se.dissonance; b = se.lullaby; d = se.idunApple;
  if (d && d.heal && (d.sec = (d.sec || 0) + 1) % 6 === 0 && d.sec < 180) {
    var heal = healIdun(p, d);
    if (heal) log('🍎 이둔의 사과로 HP ' + heal + ' 회복.', 'heal');
  }
  if (a && ++a.sec % 3 === 0 && a.sec < 30) {
    var sum = singDissonance({ dmg: a.dmg, record: record }, mobs, DB);
    if (sum) log('🎵 <b>[불협화음]</b> <span class="hl-dmg">' + sum + '</span> 피해', 'dmg-dealt');
  }
  if (b && ++b.sec % 6 === 0 && b.sec < 60) singLullaby(p, b, mobs, log);
  if (c && ++c.sec >= 3) {
    delete se.joke;
    mobs.forEach(function (m) { applyMobStatus(m, 'freeze', { chance: (15 + 5 * c.lv) / 100, srcLv: p.baseLv, srcLuk: c.luk, log: log }); });
  }
  if (x && ++x.sec >= 3) {
    delete se.scream;
    mobs.forEach(function (m) { applyMobStatus(m, 'stun', { chance: (25 + 5 * x.lv) / 100, srcLv: p.baseLv, srcLuk: x.luk, log: log }); });
  }
}
function splashVenom(p, s, t, lv, DB, log) {
  var ratio = (500 + lv * 50 + 20 * ((p.skills && p.skills['포이즌 리액트']) || 0)) / 100, sum = 0;
  var hit = itemTargets(t, 2, t);
  hit.forEach(function (m) {
    var d = elemDmg(DB, p.weaponElement, m, plainPhysicalDamage(skillAttack(p, s, m, DB) * ratio, m, s, m.softDef, m.def, true));
    m.currentHp -= d; sum += d;
    if (d > 0) applyMobStatus(m, 'poison', { srcLv: p.baseLv, log: log, quiet: m !== t });
  });
  return { msg: '💀 <b>[베넘 스플래셔 Lv.' + lv + ']</b> 독 폭발! ' + (hit.length > 1 ? '적 ' + hit.length + '마리에게 총 ' : '') + '<span class="hl-dmg">' + sum + '</span>!', type: 'crit' };
}
var CHARM_RACES = ['악마', '인간형', '천사'];
function mobAgi(m) { var b = mobBuff(m, 'mobIncAgi'); return Math.max(0, (m.agi || 0) - (_mobHas(m, 'decAgi') ? m._decAgi || 0 : 0) + (b ? b.v : 0)); }
function mobInt(m) { return Math.floor((m.int || 0) * (_mobHas(m, 'fullStrip') || _mobHas(m, 'stripHelm') ? 0.6 : 1)); }
// 몬스터가 스스로 거는 강화(원작 NPC_* 등). m._buffs[이름] = {v:값, until:그 몬스터 시계(m._clock, 전투가 흐른 ms)}
var MOB_BUFF_DEF = {
  mobMirror: ['매직 미러', '🪞'],
  mobSight:['사이트','👁️'], mobCounter:['오토 카운터','⚔️'],
  mobSafetyWall: ['세이프티 월','🛡️'], mobEndure: ['인듀어','💪'],
  mobPower: ['파워 업', '💢'], mobAgile: ['어질리티 업', '💨'], mobKeep: ['키핑', '🧱'], mobBarrier: ['배리어', '🔰'], mobDefender: ['디펜더', '🛡'],
  mobStoneSkin: ['스톤 스킨', '🗿'], mobGuard: ['오토 가드', '🛡️'], mobReflect: ['리플렉트 쉴드', '🔄'], mobAssumptio: ['아숨프티오', '🕊️'], mobPneuma: ['뉴마', '🌫️'],
  mobQuicken: ['투핸드 퀵큰', '⚡'], mobAdrenaline: ['아드레날린 러쉬', '⚡'], mobMaximize: ['맥시마이즈 파워', '🔥'], mobIncAgi: ['민첩성 증가', '💨'], mobElement: ['속성 변화', '🔮']
};
function mobBuff(m, key) { var b = m && m._buffs && m._buffs[key]; return b && b.until > (m._clock || 0) ? b : null; }
function mobBuffKeys(m) { return Object.keys(m && m._buffs || {}).filter(function (k) { return mobBuff(m, k); }); }
// 마법 공격력(pre-re): INT + (INT/7)² 이상 INT + (INT/5)² 이하. 원작에 짝이 없어 INT를 모르는 몬스터는 공격력으로 대신한다
function mobMatk(m, random) {
  if (m.int == null) return m.atk;
  var i = mobInt(m), lo = i + Math.pow(Math.floor(i / 7), 2), hi = i + Math.pow(Math.floor(i / 5), 2);
  return lo + Math.floor((random || Math.random)() * (hi - lo + 1));
}
// 공격력은 ±10%로 흔들리고 맥시마이즈 파워 중에는 늘 최대다
function mobRoll(m, random) { return mobBuff(m, 'mobMaximize') ? 1.1 : 0.9 + (random || Math.random)() * 0.2; }
// 몬스터의 방어 강화: 뉴마(원거리 물리 차단), 디펜더(원거리 1/8), 아숨프티오(절반), 배리어(1)
function mobWard(m, d, magic, far) {
  if (!m._buffs || !(d > 0)) return d;
  if (!magic && far) { if (mobBuff(m, 'mobPneuma')) return 0; if (mobBuff(m, 'mobDefender')) d = Math.floor(d / 8); }
  if (mobBuff(m, 'mobAssumptio')) d = Math.floor(d / 2);
  return mobBuff(m, 'mobBarrier') ? 1 : Math.max(1, d);
}
// 실제로 명중한 근접 공격에만 1회 소모. 예상 피해 계산에서는 호출하지 않는다.
function blockMobMelee(m,far,write){
  const wall=!far&&mobBuff(m,'mobSafetyWall');
  if(!wall) return false;
  if(--wall.v<=0) delete m._buffs.mobSafetyWall;
  write('🛡️ <b>['+m.name+'의 세이프티 월]</b> 근접 공격 차단 · '+(wall.v?wall.v+'회 남음':'장벽 소멸'),'combat battle-event lg-detail');
  return true;
}
function mobGuards(m, random) { var g = mobBuff(m, 'mobGuard'); return !!g && (random || Math.random)() * 100 < g.v; }
// ══ 헌터 함정(pre-re) ══ 나와 모든 적에게서 2칸 이상 떨어진 2~3칸 앞에 깔고, 적이 1칸 안으로 걸어 들어오면 터진다.
// 길이 한 줄이라 함정끼리 겹칠 수 없어 한 번에 하나만 깔린다. life: 남아 있는 초. splash: 함정(around이면 밟은 적) 둘레 칸
var TRAPS = {
  '스키드 트랩': { life: [300, 240, 180, 120, 60] },
  '랜드 마인': { life: [200, 160, 120, 80, 40], elem: '지속성', power: function (lv, s) { return lv * (s.dex + 75) * (100 + s.int) / 100; } },
  '앵클 스네어': { life: [250, 200, 150, 100, 50] },
  '쇼크웨이브 트랩': { life: [200, 160, 120, 80, 40], noMob: true },
  '샌드맨': { life: [150, 120, 90, 60, 30], splash: 2, around: true },
  '플래셔': { life: [150, 120, 90, 60, 30] },
  '프리징 트랩': { life: [150, 120, 90, 60, 30], elem: '수속성', splash: 1, around: true },
  '블래스트 마인': { life: [25, 20, 15, 10, 5], elem: '풍속성', splash: 1, power: function (lv, s) { return lv * (s.dex / 2 + 50) * (100 + s.int) / 100; } },
  '클레이모어 트랩': { life: [20, 40, 60, 80, 100], elem: '화속성', splash: 2, power: function (lv, s) { return lv * (s.dex / 2 + 75) * (100 + s.int) / 100; } },
  '토키 박스': { life: [600], noMob: true }
};
// 적 함정은 플레이어를 원점으로 한 전투 거리 위에 둔다. 적이 걸어와도 위치는 그대로다.
function expireEnemyTraps(world,now,write){
  if(!world.enemyTraps) return;
  world.enemyTraps=world.enemyTraps.filter(t=>{
    if(t.until>now) return true;
    write('🪤 ['+t.owner.name+'의 '+t.e.skill+'] 발동 없이 소멸','system battle-event');
    return false;
  });
}
function placeEnemyTrap(world,m,e,write,random=Math.random){
  const traps=world.enemyTraps||(world.enemyTraps=[]);
  const cells=e.around?Array.from({length:e.around*2+1},(_,i)=>(m.distance||1)-e.around+i):[0];
  const free=cells.filter(c=>c>=0&&!traps.some(t=>Math.abs(c-t.cell)<=1));
  const tag='🪤 ['+m.name+'의 '+e.skill+'] ';
  if(!free.length){write(tag+'설치할 자리에 이미 함정이 있음','warning battle-event');return;}
  const cell=free[Math.floor(random()*free.length)];
  traps.push({owner:m,e,cell,until:Date.now()+e.secs*1000});
  traps.sort((a,b)=>a.cell-b.cell);
  write(tag+(cell?cell+'칸 앞':'내 발밑')+'에 설치 · '+(cell<=1?'발동 범위 안':e.secs+'초간 대기 · 1칸 이내 발동'),'warning battle-event');
}
function springEnemyTrap(world,p,s,t,write,random=Math.random){
  const m=t.owner, e=t.e, name=e.skill, tag='🪤 <b>['+m.name+'의 '+name+' 발동]</b> ';
  const note=msg=>write(tag+msg,'warning battle-event');
  if(name==='스키드 트랩'){
    const push=5+e.v;
    for(const foe of G.battles) foe.distance=(foe.distance||1)+push;
    for(const other of world.enemyTraps) other.cell+=push;
    world.walkMs=0;
    note(push+'칸 밀려남 · '+m.name+'까지 '+m.distance+'칸');
    return;
  }
  if(name==='쇼크웨이브 트랩'){
    const pct=15*e.v+5, before=p.sp;
    p.sp=Math.max(0,p.sp-Math.max(1,Math.floor(s.maxSp*pct/100)));
    note('최대 SP의 '+pct+'% 소모 · SP '+before+' → '+p.sp+' (−'+(before-p.sp)+')');
    return;
  }
  const ice=name==='프리징 트랩', kind=TRAPS[name];
  let detail='';
  if(kind.elem){
    if(ice&&!playerHeldBy(p)&&random()*100>=physicalHitRate(mobHit(m),combatFlee(s,counterattackCount(G.battles)))){
      note('공격 회피 · 동빙 없음');return;
    }
    const raw=ice?Math.floor(mobAtk(m)*mobRoll(m,random)):Math.floor(kind.power(e.v,{dex:m.dex,int:mobInt(m)}));
    const trace=incomingTrace(p,s,raw);
    let d=ice?monsterBasicDamage(p,s,m,raw,trace):raw;
    const se=p.statusEffects||{};
    if(ice&&se.safetyWall){
      if(--se.safetyWall.count<=0) delete se.safetyWall;
      note('세이프티 월로 차단');return;
    }
    if(se.kyrie){
      d-=Math.min(d,se.kyrie.absorbPerHit||0);
      if(--se.kyrie.count<=0) delete se.kyrie;
    }
    if(!ice&&se.spiderWeb) d=burnWeb(p,d,write);
    d=incomingDamage(d,{trace,attackerRace:m.race,attackerName:m.name,attackerSize:m.size,boss:isBossType(m),
      ranged:(m.distance||1)>3,element:kind.elem,elementMatrix:DB.elementMatrix,kind:ice?'physical':'misc'},s);
    if(ice) d=armorChangeDamage(p,d,false);
    if(d>0&&se.assumptio) d=Math.max(1,Math.floor(d/2));
    if(d>0&&se.lexDoom){d*=2;delete se.lexDoom;}
    recordDefense(p,m,name,trace,d);
    detail=kind.elem+' '+d+' 피해';
    if(d>0){
      p.hp-=d;
      recordCombatEvent('damage_taken',{monster:m.name,amount:d,action:'skill',skill:name,magic:false});
      wakePlayer(p,DB,write);revealPlayer(p);
      playerHitMotion(world,p,s,m,write,recordCombatEvent);
      if(ice) triggerCardHurt(p,s,m,DB,write,'physical');
    }
    if(!ice||!d||p.hp<=0){note(detail);return;}
  }
  const key=ice?'freeze':name==='샌드맨'?'sleep':'blind';
  const secs=applyPlayerStatus(p,s,key,{srcLv:m.lv,srcLuk:m.luk,chance:key==='sleep'?40+10*e.v:100,secs:e.statusSecs,random},DB);
  note((detail?detail+' · ':'')+playerBad(DB,key).name+(secs?' '+secs+'초':' 미적용 (저항·면역 또는 기존 상태)'));
}
// 한 번에 여러 칸을 걸을 때도 발동 경계를 건너뛰지 않는다.
function walkEnemyTraps(world,p,s,steps,write,target){
  const traps=world.enemyTraps;
  if(!traps?.length) return steps;
  let moved=0;
  while(traps.length){
    const delta=Math.min(steps-moved,Math.max(0,traps[0].cell-1));
    for(const t of traps) t.cell-=delta;
    if(target) target.distance-=delta;
    moved+=delta;
    if(traps[0].cell>1) break;
    const trap=traps.shift();
    springEnemyTrap(world,p,s,trap,write);
    if(p.hp<=0||playerHeldBy(p)||trap.e.skill==='스키드 트랩') return moved;
    s=calcStats();
  }
  if(target) target.distance-=steps-moved;
  return steps;
}
function trapCell(mobs) {
  return [3, 2].find(function (c) { return mobs.every(function (m) { return !(m.currentHp > 0) || Math.abs((m.distance || 1) - c) > 1; }); }) || 0;
}
function trapBlock(name, mobs) {
  if (TRAPS[name].noMob) return '몬스터에게는 효과가 없는 함정입니다.';
  if (G.combatWorld && G.combatWorld.trap) return '이미 깔아 둔 함정이 있습니다.';
  return trapCell(mobs) ? '' : '적이 가까워 깔 자리가 없습니다. 적과 2칸 이상 떨어져야 합니다.';
}
function setTrap(name, lv) {
  var cell = trapCell(G.battles);
  G.combatWorld = G.combatWorld || {};
  G.combatWorld.trap = { name: name, lv: lv, cell: cell, until: Date.now() + TRAPS[name].life[lv - 1] * 1000 };
  return { msg: '🪤 <b>[' + name + ' Lv.' + lv + ']</b> ' + cell + '칸 앞에 깔았습니다.', type: 'system' };
}
// 자동 사냥: 함정까지 걸어올 적이 있고 그 적에게 통할 때만 깐다
function trapIdle(name, mobs) {
  if (trapBlock(name, mobs)) return true;
  var edge = trapCell(mobs) + 1, kind = TRAPS[name];
  var m = mobs.filter(function (x) {
    var ai = evaluateMonsterAi(x);
    return x.currentHp > 0 && (x.distance || 1) > edge && (x.range || 1) <= edge && ai.canMove && ai.canCounterattack && mobCanApproach(x) && !mobHeldBy(x) && monsterAlert(x, ai);
  }).sort(function (a, b) { return a.distance - b.distance; })[0];
  if (!m) return true;
  if (kind.elem) return !elemRate(DB.elementMatrix, kind.elem, mobElem(m), mobElemLv(m));
  return name !== '앵클 스네어' && isBossType(m) || name === '플래셔' && _mobHas(m, 'blind');
}
// 적이 밟았다. 앵클 스네어 말고는 밟은 뒤 사라진다
function springTrap(m) {
  var trap = G.combatWorld.trap, name = trap.name, lv = trap.lv, kind = TRAPS[name], p = G.player, s = calcStats();
  delete G.combatWorld.trap;
  var center = kind.around ? m.distance : trap.cell, sum = 0, tail = '';
  var hit = kind.splash ? G.battles.filter(function (x) { return x.currentHp > 0 && areaTarget(x) && Math.abs((x.distance || 1) - center) <= kind.splash; }) : [m];
  log('🪤 <b>[' + name + ']</b> ' + m.name + '이(가) 함정을 밟았습니다!', 'system battle-event lg-detail');
  if (name === '스키드 트랩') { var push = knockBack(m, 5 + lv); tail = push ? push + '칸 밀려났습니다.' : '밀려나지 않습니다.'; }
  if (name === '앵클 스네어') {
    var secs = applyMobStatus(m, 'ankle', { secs: 4 * lv, srcLv: p.baseLv, quiet: true });
    if (secs && !isBossType(m)) m.distance = trap.cell;
    tail = secs ? secs + '초 동안 발이 묶였습니다.' : '묶이지 않았습니다.';
  }
  var up = 1 + ((s.itemEffects && s.itemEffects.skill && s.itemEffects.skill.skillDmg || {})[name] || 0) / 100;
  hit.forEach(function (x) {
    var d = 0;
    if (kind.power) d = mobWard(x, elemDmg(DB, kind.elem, x, Math.floor(kind.power(lv, s) * up)), false, true); // 회피와 방어력을 보지 않는다
    if (name === '프리징 트랩') {                              // 무기 공격이라 빗나갈 수 있다. 화살과 카드 추가 피해는 없다
      if (!skillHits(name, s, x, lv)) return;
      d = elemDmg(DB, kind.elem, x, Math.floor(plainPhysicalDamage(skillAttack(p, s, x, DB, true), x, farShot(s), x.softDef, x.def, true) * up));
    }
    x.provoked = true;
    if (d > 0) { x.currentHp -= d; sum += d; recordCombatEvent('damage_dealt', { target: x.name, amount: d, action: 'skill', skill: name }); }
    if (x.currentHp <= 0) return;
    if (name === '랜드 마인' && d) applyMobStatus(x, 'stun', { chance: 0.1, srcLv: p.baseLv, log: log });
    if (name === '프리징 트랩' && d) applyMobStatus(x, 'freeze', { secs: 3 * lv, srcLv: p.baseLv, srcLuk: s.luk, log: log });
    if (name === '샌드맨') applyMobStatus(x, 'sleep', { chance: (40 + 10 * lv) / 100, srcLv: p.baseLv, log: log });
    if (name === '플래셔') applyMobStatus(x, 'blind', { srcLv: p.baseLv, log: log });
  });
  if (kind.elem) tail = hit.length + '마리에게 총 <span class="hl-dmg">' + sum + '</span> 피해!';
  if (tail) log('🪤 <b>[' + name + ']</b> ' + tail, (kind.elem ? 'crit' : 'system') + ' battle-event lg-detail');
}
// 밟히지 않은 함정은 설치용 트랩 1개로 돌아온다. 블래스트 마인은 시간이 다 되면 그냥 사라진다
function returnTrap(world, expired) {
  var trap = world && world.trap; if (!trap) return false;
  delete world.trap;
  if (expired && trap.name === '블래스트 마인') return false;
  var bag = G.player.inventory; bag['설치용 트랩'] = (bag['설치용 트랩'] || 0) + 1;
  return true;
}
// 턴 언데드 즉사 확률(pre-re): 남은 HP가 적을수록 높고 70%를 넘지 않는다
function turnUndeadChance(p, s, m, lv) {
  var luk = s.luk == null ? p.luk || 0 : s.luk;
  return Math.min(700, 20 * lv + luk + (s.int || 0) + p.baseLv + 200 - Math.floor(200 * m.currentHp / (m.maxHp || m.hp))) / 1000;
}
// 자동 사냥이 지금 써도 소용없는 약화 스킬을 고르지 않게 한다
function stealChance(s,t,lv){
  if(!t?.drops||t._stolen||isBossType(t)||t.isSlave||mobHeldBy(t)||t.statusEffects?.stoneWait>0) return 0;
  if(!Object.keys(t.drops).some(k=>t.drops[k]>0&&DB.items[k]&&DB.items[k].type!=='카드')) return 0;
  return Math.max(0,Math.trunc(((s.dex||0)-(t.dex||0))/2)+lv*6+4);
}
function debuffIsIdle(name, m, mobs) {
  if (name === '막춤') return true;   // 몬스터에게는 효과가 없다
  if (name === '자장가' || name === '울부짖는 로키') return mobs.every(isBossType);
  if (name === '썰렁한 농담') return mobs.every(function (x) { return isBossType(x) || mobElem(x) === '불사속성' || mobHeldBy(x); });
  if (name === '비명지르기') return mobs.every(function (x) { return isBossType(x) || _mobHas(x, 'stun'); });
  if (name === '나를 잊지 말아요') return mobs.every(monsterInRange);
  if (name === '렉스 디비나') return isBossType(m) || _mobHas(m,'silence');
  if (name === '스톤 커스') return !!mobHeldBy(m)||_mobHas(m,'stoneWait')||mobElem(m)==='불사속성';
  if (name === '프로보크') return isBossType(m) || m._provoked > 0 || !(m.def>0||m.softDef>0);
  if (name === '시그넘 크루시스') return mobs.every(function (x) { return x._crucis || ['암속성','불사속성'].indexOf(mobElem(x)) === -1; });
  if (name === '콰그마이어') return mobs.every(function (x) { return x.statusEffects && x.statusEffects.quagmire > 0; });
  if (name === '스틸 코인') return isBossType(m) || !!m._coinStolen;
  if (name === '팽 보이스') return isBossType(m) || (_mobHas(m, 'chaos') && _mobHas(m, 'bleeding'));
  if (['랜드 프로텍터','몬스터 감정','디텍팅','리무브 트랩','스프링 트랩'].indexOf(name) !== -1) return true; // 자동으로 써서 얻는 것이 없다
  if (TRAPS[name]) return trapIdle(name, mobs);
  if (name === '클로즈 컨파인') return (m.distance || 1) > 1 || _mobHas(m, 'confine');
  if (name === '매혹의 윙크') return CHARM_RACES.indexOf(m.race) === -1 || _mobHas(m, 'charm');
  if (name === '민첩성 감소') return _mobHas(m, 'decAgi');
  if (name === '베넘 스플래셔') return _mobHas(m, 'splasher');
  if (name === '스트립 헬름') return _mobHas(m, 'stripHelm') || _mobHas(m, 'fullStrip');
  if (name === '해머폴') return _mobHas(m, 'stun') || isBossType(m);
  if (name === '턴 언데드') return mobElem(m) !== '불사속성';
  if (name === '영원의 혼돈') return mobs.every(function (x) { return !(x.softDef > 0) || _mobHas(x, 'eternalChaos'); });
  return false;
}
MOB_STATUS_DEF.iceWall = { name: '얼음벽', emoji: '🧊', secs: 8 };
function canIceWallBlock(m) { return m.currentHp > 0 && !isBossType(m) && !monsterInRange(m) && !_mobHas(m, 'iceWall'); }
function raiseIceWall(mobs, lv) {
  var hit = mobs.filter(canIceWallBlock);
  hit.forEach(function (m) {
    if (!m.statusEffects) m.statusEffects = {};
    startMobClock(m);
    m.statusEffects.iceWall = 4 + 4 * lv;
  });
  return hit.length;
}
function startMobClock(m) {
  if (!Object.keys(MOB_STATUS_DEF).some(function (k) { return m.statusEffects[k] > 0; })) m._seAt = Date.now();
}
// 속성표(원작 attr_fix: [방어 속성 레벨 1~4][공격 속성][방어 속성])를 읽는 유일한 함수. 1 = 100%.
// 음수는 원작 기본 설정(attribute_recover: no)대로 0으로 본다. 표에 없는 속성은 100%.
function elemRate(matrix, atk, def, lv) {
  var ghost = function (e) { return e === '유령속성' ? '염속성' : e; };
  var t = matrix && matrix[Math.min(4, Math.max(1, Math.floor(lv) || 1))];
  var v = t && t[ghost(atk)] && t[ghost(atk)][ghost(def)];
  return v == null ? 1 : Math.max(0, v) / 100;
}
// 몬스터가 받는 속성 배율(평타·스킬 공용). 0이면 전혀 통하지 않는다.
var activeSkillMatchup=null;
function skillElem(DB, elem, m) {
  var v = elemRate(DB.elementMatrix, elem, mobElem(m), mobElemLv(m));
  if(activeSkillMatchup) activeSkillMatchup.set(m,{...activeSkillMatchup.get(m),element:elem,rate:v});
  if (v === 0) m._elemZero = true; // 이번 공격이 속성 때문에 막혔다는 표시(noteImmune)
  return v;
}
// 물리 스킬의 마지막 단계: 방어력까지 뺀 피해에 속성 배율을 곱한다. elem은 원작 skill_db의 Element
// (Weapon이면 p.weaponElement). 카트 레볼루션·매직 크래셔는 무기 속성 뒤 무속성, 인베넘은 독속성을 두 번 거친다.
function elemDmg(DB, elem, m, dmg) {
  var v = skillElem(DB, elem || '무속성', m);
  return v > 0 && dmg > 0 ? Math.max(1, Math.floor(dmg * v)) : 0;
}
// 자동 사냥이 통하지 않는 공격만 되풀이하지 않게 한다: 막힌 스킬은 그 적에게 다시 고르지 않고,
// 평타까지 IMMUNE_LEAVE번 막히면 true(전투에서 물러난다). 피해가 한 번이라도 들어가면 다시 센다.
var IMMUNE_LEAVE = 3;
function noteImmune(m, skill) {
  if (m._immuneHp !== m.currentHp) { m._immuneHp = m.currentHp; m._immuneHits = 0; }
  if (skill) { (m._immuneSkills = m._immuneSkills || {})[skill] = true; return false; }
  m._immuneHits++;
  return m._immuneHits >= IMMUNE_LEAVE;
}
var MOB_HOLD_KEYS = ['stun', 'sleep', 'freeze', 'stoneCurse', 'stoneWait'];
// status_get_sc_def: 대상 능력치로 확률과 지속시간이 줄어든다. 걸린 초를 돌려준다(0 = 안 걸림).
// opt: { chance:0~1(기본 1, 1.5처럼 넘기면 저항을 그만큼 더 뚫는다), secs, srcLv, srcLuk(동빙 시간), wait(석화가 굳기까지 초), quiet(실패 안내 생략), log, random }
function applyMobStatus(m, key, opt) {
  if (key === 'confusion') key = 'chaos';
  var def = MOB_STATUS_DEF[key]; if (!def || !m || m.currentHp <= 0) return 0;
  opt = opt || {};
  var log = opt.log || function () {}, random = opt.random || Math.random;
  var tag = def.emoji + ' <b>[' + def.name + ']</b> ' + (m.emoji || '') + m.name;
  var se = m.statusEffects || {};
  if (se[key] > 0 || (key === 'stoneCurse' && se.stoneWait > 0)) return 0; // 걸려 있는 동안은 다시 걸리지 않는다
  if ((key === 'freeze' || key === 'stoneCurse') && MOB_HOLD_KEYS.some(function (k) { return se[k] > 0; })) return 0; // 이미 묶인 적은 얼거나 굳지 않는다
  var full = !(opt.chance < 1);
  if (isBossType(m) && !def.boss) { if (full && !opt.quiet) log(tag + ' — 보스에게는 통하지 않습니다.', 'miss'); return 0; }   // BossResist
  var vit = m.vit || 0, int = mobInt(m), luk = m.luk || 0, str = m.str || 0;
  if (_mobHas(m, 'fullStrip')) vit = Math.floor(vit * 0.6);
  var srcLv = opt.srcLv || m.lv || 1, ms = (opt.secs || def.secs) * 1000;
  var scDef = vit * 100, scDef2 = luk * 10 + ((m.lv || 1) - srcLv) * 10, tickDef = null, tickDef2 = luk * 10;
  if (key === 'poison') { ms /= 2; tickDef = vit * 200 / 3; tickDef2 = 0; }
  else if (key === 'curse') {
    if (m.luk === 0) return 0;                                // LUK 0이면 저주 면역
    scDef = luk * 100; scDef2 = luk * 10 - srcLv * 10; tickDef = vit * 100;
  }
  else if (key === 'blind') scDef = (vit + int) * 50;
  else if (key === 'chaos') { scDef = (str + int) * 50; scDef2 = -scDef2; }
  else if (key === 'sleep') scDef = int * 100;
  else if (key === 'jointBeat') { scDef = scDef2 = tickDef = 0; tickDef2 = 1000 * Math.floor((Math.floor(luk / 2) + Math.floor(mobAgi(m) / 5)) / 2); }
  else if (key === 'fullStrip' || key === 'stripHelm' || key === 'confine' || key === 'charm' || key === 'eternalChaos') scDef = scDef2 = tickDef = tickDef2 = 0;
  else if (key === 'decAgi') { scDef = (m.mdef || 0) * 100; scDef2 = tickDef = tickDef2 = 0; }
  else if (key === 'ankle') {                                 // 보스형은 1/5, AGI 1당 0.5% 짧다. 아무리 짧아도 30ms×(시전자 레벨+100)
    scDef = scDef2 = tickDef = tickDef2 = 0;
    if (isBossType(m)) ms /= 5;
    ms = Math.max(ms - ms * mobAgi(m) / 200, 30 * (srcLv + 100));
  }
  else if (key === 'freeze' || key === 'stoneCurse') {
    if (mobElem(m) === '불사속성') { if (full && !opt.quiet) log(tag + ' — 불사속성에게는 통하지 않습니다.', 'miss'); return 0; }
    scDef = (m.mdef || 0) * 100;
    if (key === 'freeze') tickDef2 = -(opt.srcLuk || 0) * 10;  // 시전자 LUK만큼 오래 언다
    else { tickDef = 0; tickDef2 = 0; }
  }
  scDef = Math.min(scDef, 10000); scDef2 = Math.min(scDef2, 10000);
  var rate = Math.round((full ? Math.max(1, opt.chance || 1) : opt.chance) * 10000);
  rate = rate - Math.trunc(rate * scDef / 10000) - scDef2;
  if (rate < 10000 && (rate <= 0 || random() * 10000 >= rate)) { if (full && !opt.quiet) log(tag + ' — 저항했습니다.', 'miss'); return 0; }
  ms = ms - ms * (tickDef === null ? scDef : Math.min(tickDef, 10000)) / 10000 - tickDef2;
  var secs = Math.max(1, Math.round(ms / 1000));
  if (key === 'bleeding') m._bleedSec = 0;
  m.statusEffects = se;
  startMobClock(m);
  if (def.hold) {
    MOB_HOLD_KEYS.forEach(function (k) { delete se[k]; });    // 행동 불능끼리는 새 것이 앞의 것을 밀어낸다
    m._holdHp = m.currentHp;
  } else if (def.wake) {                                      // 방금 맞아 풀린 수면 등을 되살리지 않고 기준 HP만 옮긴다
    Object.keys(se).forEach(function (k) { if (MOB_STATUS_DEF[k] && MOB_STATUS_DEF[k].wake && !_mobHas(m, k)) delete se[k]; });
    m._holdHp = m.currentHp;
  }
  if (key === 'stoneCurse') m._stoneSecs = secs;
  if (key === 'stoneCurse' && opt.wait) {
    se.stoneWait = secs = opt.wait;
    log(tag + ' 서서히 굳어 갑니다! (' + secs + '초 뒤 석화)', 'system');
    return secs;
  }
  se[key] = secs;
  log(tag + ' ' + def.name + ' 상태! (' + secs + '초)', 'system');
  return secs;
}
// ══ 몬스터가 플레이어에게 거는 상태이상 ══════════════════════════════════
// 기술·확률·재사용 대기는 db-monsters.json의 inflict(tools/build_mob_skills.py가 원작 mob_skill_db에서 만든다).
// 플레이어 상태는 p.statusEffects[키] = {turns:남은 초, max:건 초}이고, 실제 시간으로 1초씩 준다.
var PLAYER_BAD_KEYS = ['poison', 'stun', 'freeze', 'stone', 'stoneWait', 'curse', 'blind', 'silence', 'sleep', 'bleeding', 'chaos', 'hallucination', 'orcish', 'changeUndead'];
var PLAYER_HOLD_KEYS = ['stun', 'sleep', 'freeze', 'stone'];   // 공격·스킬·아이템·회피 모두 불가
function playerBad(DB, k) { return (DB && DB.statusEffects && DB.statusEffects[k]) || { name: k, emoji: '⚠️' }; }
function playerHeldBy(p) {
  var se = p.statusEffects || {};
  return PLAYER_HOLD_KEYS.find(function (k) { return se[k]; }) || null;
}
// 몬스터가 거는 약화. 남은 시간은 강화와 같은 시계(procPlayerStatusTick)가 센다
var PLAYER_MARKS = { decAgi: '민첩성 감소', quagmire: '콰그마이어', provoked: '프로보크', lexDoom: '렉스 에테르나', slowCast: '슬로우 캐스트', critWound: '크리티컬 운즈' };
// 디스펠이 지우는 내 강화(원작 status.yml의 NoDispell이 아닌 것). 음식·노래·지면 마법·케미컬 프로텍션은 남는다
var DISPEL_KEYS = ['blessing', 'agility', 'angelus', 'concentration', 'gloria', 'imposMannus', 'magnificat', 'aspdBuff', 'thQuicken', 'spearQuicken', 'explosion', 'doubleCast', 'loudBang', 'maximizePower', 'weaponPerfect', 'overThrust',
  'ampMagic', 'suffragium', 'aspersio', 'flameLauncher', 'frostWeapon', 'lightningLoader', 'seismicWeapon', 'enchantPoison', 'endure', 'autoGuard', 'kyrie', 'devotion', 'defender', 'reflectShield',
  'diamondBody', 'energyCoat', 'poisonReact', 'slowPoison', 'assumptio', 'trueSight', 'windWalk', 'decAgi', 'quagmire', 'provoked', 'lexDoom'];
function clearPlayerBad(p) { var se = p.statusEffects; if (se) PLAYER_BAD_KEYS.concat('spiderWeb',STRIP_PARTS.map(part=>'strip'+part),Object.keys(PLAYER_MARKS)).forEach(function (k) { delete se[k]; }); }
function applyPlayerMark(p, s, m, e, log, random) {
  var se = p.statusEffects, c = e.chance, secs = e.secs;
  if (e.mark === 'decAgi') { c += Math.floor(((m.lv || 1) + mobInt(m)) / 5); c -= c * Math.min(100, s.hardMDef || 0) / 100; secs -= secs * Math.min(100, s.hardMDef || 0) / 100; }
  if (e.mark === 'provoked') c += (m.lv || 1) - (p.baseLv || 1);
  if (e.mark === 'lexDoom' && (se.freeze || se.stone)) return 0;
  secs = Math.round(secs);
  if (secs < 1 || random() * 100 >= c) return 0;
  if (e.mark === 'decAgi' || e.mark === 'quagmire') ['agility', 'thQuicken', 'spearQuicken'].concat(e.mark === 'quagmire' ? ['loudBang', 'concentration', 'trueSight', 'windWalk'] : []).forEach(function (k) { delete se[k]; });
  if (e.mark === 'provoked') ['freeze', 'stone', 'sleep'].forEach(function (k) { delete se[k]; });
  se[e.mark] = { turns: secs, v: e.v || 0 };
  log('🔻 <b>[' + PLAYER_MARKS[e.mark] + ']</b> 약화되었습니다! (' + secs + '초)', 'warning');
  return secs;
}
// 이번 차례에 쓸 기술. 원작처럼 위에서부터 하나씩 굴려 처음 걸린 것을 쓴다. 재사용 대기는 같은 이름의 기술 모두에 걸린다.
// chase=true는 거리가 있을 때(원작: 1초에 한 번만 검사). 시전이 필요한 기술은 m._cast에 걸어 두고 null을 돌려준다.
// ctx: { events:맞은 뒤에만 쓰는 기술의 계기 목록, mobs:동료, foes:나를 노리는 상대 수 }
function rollMobInflict(m, chase, random, ctx) {
  if (m.conceal || !m.inflict || !m.inflict.length || m._cast || !mobCanCast(m)) return null;
  random = random || Math.random; ctx = ctx || {};
  var now = m._clock || 0, cd = m._skillCd || (m._skillCd = {}), hp = m.currentHp / (m.maxHp || m.hp || 1) * 100, events = ctx.events;
  if (chase && !events && !ctx.arriving) { if (m._chaseAt != null && now - m._chaseAt < 1000) return null; m._chaseAt = now; }
  var calm = (m._emotionMode==null ? !m.provoked && hp >= 100 : !!(m._emotionMode & 0x800)) && m.inflict.some(function (e) { return e.angry; });
  for (var i = 0; i < m.inflict.length; i++) {
    var e = m.inflict[i], ally = null;
    if (e.field !== ctx.field || !!e.chase !== !!chase || cd[e.skill] > now || (!ctx.field && !!e.angry !== calm)) continue;
    if (events ? !e.when || events.indexOf(e.when) === -1 : e.when) continue;
    if (!!ctx.arriving !== !!(e.strip&&e.chase)) continue;
    if (e.reach && (e.chase||e.ground||e.strip||e.web||e.undead||e.expel||e.hellPower||(e.trap&&!e.around)) && (m.distance || 1) > e.reach) continue;
    if (e.escape && (!ctx.mobs || !mobCanApproach(m) || !evaluateMonsterAi(m).canMove)) continue;
    if (e.morph && !ctx.mobs) continue; // 단일 상대 예상전에서는 독립 몬스터를 만들지 않는다
    if (e.hp && (hp < e.hp[0] || (e.morph || e.escape ? Math.floor(hp) : hp) > e.hp[1])) continue;
    if (e.crowd && !((ctx.foes || 1) >= e.crowd)) continue;
    if (e.emote && e.left!=null && (!ctx.mobs || followersOf(m,ctx.mobs).length>e.left)) continue;
    if ((e.stop||e.relocate) && mobStopped(m)) continue;
    if (e.summon && !(ctx.mobs && (e.left == null || followersOf(m, ctx.mobs).length <= e.left))) continue; // 혼자 겨루는 계산에서는 부르지 않는다
    if (e.recall && !(ctx.mobs && followersOf(m, ctx.mobs).some(function (x) { return (x.distance || 1) !== (m.distance || 1); }))) continue;
    if ((e.buff==='mobSafetyWall'&&mobBuff(m,'mobPneuma')) || (e.buff==='mobPneuma'&&mobBuff(m,'mobSafetyWall'))) continue;
    if (e.buff && !e.ally && mobBuff(m, e.buff)) continue;
    if (e.ally && !(ally = (ctx.mobs || []).find(function (x) { return x !== m && x.currentHp > 0 && x.currentHp / (x.maxHp || x.hp || 1) * 100 <= e.ally; }))) continue;
    if (!(random() * 100 < e.rate)) continue;
    m._ally = ally;
    if (e.cast) { m._cast = { e: e, left: e.cast * 1000, hp: m.currentHp }; return null; }
    cd[e.skill] = now + e.delay * 1000;
    return e;
  }
  return null;
}
// ── 부하 소환(원작 mob_summonslave) ──
function followersOf(m, mobs) { return mobs.filter(function (x) { return x.isSlave && x.masterId === m.entityId && x.currentHp > 0; }); }
// 목록을 차례로 돌며 n마리를 부른다. 종류보다 적게 부르면 아무 자리에서나 시작한다
function summonIds(e, random) {
  var k = e.n < e.summon.length ? Math.floor((random || Math.random)() * e.summon.length) : 0, out = [];
  for (var i = 0; i < e.n; i++) out.push(e.summon[(k + i) % e.summon.length]);
  return out;
}
// 만날 때 이미 거느린 부하: 나타날 때 부른 줄을 먼저, 그 뒤 평소에 모자라면 채우는 줄
function openingFollowers(m, random) {
  var out = [], rows = (m.inflict || []).filter(function (e) { return e.summon; });
  rows.forEach(function (e) { if (e.when === 'spawn') out = out.concat(summonIds(e, random)); });
  rows.forEach(function (e) { while (e.when === 'idle' && out.length <= e.left) out = out.concat(summonIds(e, random)); });
  return out;
}
// 싸우는 동안 부하를 계속 새로 부르는 대장
function keepsSummoning(m) { return (m.inflict || []).some(function (e) { return e.summon && e.left != null && !e.when && e.delay < 300; }); }
// 보통 몬스터의 기술 알림은 전투 탭에만, 보스형은 요약에도 보인다
function mobNoteClass(m) { return isBossType(m) ? 'warning' : 'system combat lg-detail'; }
// 자폭: 내 몫의 경험치만 남는다. 원작은 스스로 입힌 피해도 나눠 때린 것으로 쳐서 몫에 25%를 얹고, 한 대도 못 때렸으면 아무것도 주지 않는다
function mobBoom(m) {
  m.expShare = Math.max(0, 1 - m.currentHp / (m.maxHp || m.hp || 1)) * 1.25;
  if (!m.expShare) { m.drops = {}; m.zeny = [0, 0]; }
  m.currentHp = 0;
}
function mobCastNotice(m, log) {
  var e = m._cast.e;
  log('🌀 <b>[' + (m.emoji || '') + m.name + ']</b> ' + e.skill + ' 시전 중! (' + e.cast + '초' + (e.cut ? ' · 때리면 끊김' : '') + ')', e.morph?'warning battle-event':mobNoteClass(m));
}
// 시전이 흐른다. 아직이면 'busy', 끝났으면 그 기술, 끊겼거나 시전 중이 아니면 null. 끊기는 기술은 피해를 받으면 멈춘다
function advanceMobCast(m, elapsed, log) {
  var c = m._cast; if (!c) return null;
  var hurt = c.e.cut && m.currentHp < c.hp, held = mobHeldBy(m) || !mobCanCast(m) || (m.statusEffects && m.statusEffects.stoneWait > 0);
  if (!hurt && !held && (c.left -= elapsed) > 0) return 'busy';
  delete m._cast;
  (m._skillCd || (m._skillCd = {}))[c.e.skill] = (m._clock || 0) + c.e.delay * 1000;
  if (!hurt && !held) return c.e;
  log('✋ <b>[' + m.name + '의 ' + c.e.skill + ']</b> 시전이 끊겼습니다.', 'system combat lg-detail');
  return null;
}
// 원작에 짝이 없는 몬스터가 쓰는 게임 자체 기술(평타의 15%)
var OWN_SKILLS = { 화속성: ['파이어 어택', 1.5], 수속성: ['워터 커터', 1.5], 풍속성: ['유피텔 썬더', 1.6], 지속성: ['어스 스트라이크', 1.5], 암속성: ['다크 크로스', 1.6], 불사속성: ['다크 크로스', 1.6], 독속성: ['베놈 더스트', 1.4] };
function rollOwnSkill(m, random) {
  if (!m.ownSkill || !mobCanCast(m) || !((random || Math.random)() < 0.15)) return null;
  var own = isBossType(m) ? [['헬 저지먼트', 2.2], ['어스 퀘이크', 2], ['맥스 페인', 1.8]][Math.floor((random || Math.random)() * 3)] : OWN_SKILLS[m.element] || ['배쉬', 1.4];
  var magic = ['화속성', '수속성', '풍속성', '지속성', '성속성', '암속성'].indexOf(m.element) !== -1;
  return magic ? { skill: own[0], kind: 'magic', mul: own[1], elem: m.element } : { skill: own[0], kind: 'hit', mul: own[1] };
}
// 기술 한 번의 피해(속성·장비 감소 전). def: {hard, soft, mhard, msoft}. raw는 방어를 빼기 전 값이다
function mobSkillHit(m, e, def, hp, random) {
  var hits = e.hits || 1, mul = e.mul || 1, raw, dealt;
  var power = function () { return Math.floor(mobAtk(m) * mobRoll(m, random)); };
  if (e.boom) return { raw: m.currentHp, dealt: m.currentHp };
  if (e.flat != null) return { raw: e.flat, dealt: e.flat };
  if (e.hpPct) { raw = Math.floor(hp * e.hpPct / 100); dealt = defendedDamage(raw, def.mhard, def.msoft); }
  else if (e.base === 'both') {
    var a = power(), b = mobMatk(m, random), cut = function (v, h, s) { return Math.floor(v * (100 - Math.min(100, h || 0)) / 100) - (s || 0); };
    raw = Math.floor((a + b) * mul); dealt = Math.floor(Math.max(1, cut(a, def.hard, def.soft) + cut(b, def.mhard, def.msoft)) * mul);
  } else if (e.kind === 'magic') { raw = Math.floor((e.base === 'atk' ? power() : mobMatk(m, random)) * mul); dealt = e.noDef ? raw : defendedDamage(raw, def.mhard, def.msoft); }
  else { raw = Math.floor(power() * mul); dealt = e.noDef ? raw : defendedDamage(raw, def.hard, def.soft); }
  var plus = (e.plus || 0) + (e.intDmg || 0) * mobInt(m);
  return { raw: (raw + plus) * hits, dealt: Math.max(1, dealt + plus) * hits };
}
var MOB_ELEMENTS = ['무속성', '수속성', '지속성', '화속성', '풍속성', '독속성', '성속성', '암속성', '염속성', '불사속성'];
function mobSkillElem(e, random) { return e.elem === '무작위' ? MOB_ELEMENTS[Math.floor((random || Math.random)() * MOB_ELEMENTS.length)] : e.elem || '무속성'; }
// 몬스터의 강화와 회복. 동료를 돕는 기술은 rollMobInflict가 찾아 둔 m._ally에게 쓴다
function hiddenInRange(mobs,range){
  return mobs.filter(m=>m.currentHp>0&&m.conceal&&(m.distance||1)<=range);
}
function revealFoes(mobs,range){
  const found=hiddenInRange(mobs,range);
  for(const m of found) delete m.conceal;
  return found.length?found.map(m=>m.name).join(', ')+' 은신 해제':'범위 안에 숨은 적 없음';
}
function mobCounterReady(p,m){
  return mobBuff(m,'mobCounter')&&!mobHeldBy(m)&&!m.statusEffects?.stoneWait&&
    (m.distance||1)<=(m.range||1)+1&&!(typeof homunFaces==='function'&&homunFaces(p,m));
}
function sightPulse(p,m){
  const sight=mobBuff(m,'mobSight');
  if(sight&&m.currentHp>0&&(m.distance||1)<=sight.v&&isHidden(p)){
    const name=p.statusEffects.hiding?'하이딩':'클로킹';
    revealPlayer(p);
    log('👁️ ['+m.name+'의 사이트] '+name+' 해제 · '+(m.distance||1)+'칸 거리에서 발각','warning battle-event');
  }
  if(p.statusEffects?.sight&&m.conceal&&(m.distance||1)<=3)
    log('👁️ [사이트] '+revealFoes([m],3),'combat battle-event lg-detail');
}
function castMobSelf(m, e, log, random) {
  if(e.morph){ morphMonster(m,e,log,random||Math.random); return 0; }
  if(e.releaseTarget){
    m.provoked=false;
    m._dropTargetHp=m.currentHp;
    m.aiState='idle';
    m.walkElapsed=0;
    log('💬 <b>['+m.name+'의 도발]</b> 추격 중단 · 내 방어력 변화 없음','combat battle-event lg-detail');
    return 0;
  }
  if(e.emote){
    let note='';
    if(e.mode){
      // mob_skill_db: EMOTION은 모드 교체와 표적 초기화, EMOTION_ON은 추가.
      m._emotionMode=e.addMode?(m._emotionMode||0)|e.mode:e.mode;
      if(!e.addMode){
        m.provoked=false;
        m._dropTargetHp=m.currentHp;
      }
      note=m._emotionMode&4?' · 선공 전환':' · 추격 중단';
      if(m._emotionMode&4) delete m._dropTargetHp;
    }
    log('💬 <b>['+m.name+']</b> '+e.emote+note,mobNoteClass(m));
    return 0;
  }
  if(e.relocate){
    const distance=m.distance||1;
    if(mobStopped(m)||distance>e.reach||distance<=1) return 0;
    m.distance=1; m.walkElapsed=0;
    log('💨 <b>['+m.name+'의 궁신탄영]</b> 순식간에 접근 · '+distance+' → 1칸',mobNoteClass(m));
    return 0;
  }
  if(e.conceal){
    m.conceal={skill:e.skill,hp:m.currentHp,until:e.secs?(m._clock||0)+1000*e.secs:Infinity};
    log(`🌫️ [${m.name}의 ${e.skill}] 모습이 사라졌습니다.`,mobNoteClass(m));
    return 0;
  }
  random = random || Math.random;
  if (e.summon) { spawnFollowers(m, summonIds(e, random), m.distance || 1, e.free); return 0; }
  if (e.recall) { recallFollowers(m); return 0; }
  var who = e.ally && m._ally && m._ally.currentHp > 0 ? m._ally : m, tag = '<b>[' + m.name + '의 ' + e.skill + ']</b> ';
  if (e.buff) {
    var b = { v: e.v, until: (who._clock || 0) + e.secs * 1000 };
    if(e.buff==='mobElement'){
      const old=mobElem(who)||'무속성', before=mobElemLv(who);
      b.v=e.v==='무작위'?MOB_ELEMENTS[Math.floor(random()*MOB_ELEMENTS.length)]:e.v;
      b.lv=e.lv===1?1+Math.floor(random()*4):Math.min(4,e.lv||1);
      (who._buffs||(who._buffs={})).mobElement=b;
      const weapon=typeof G==='object'&&G?.player?.weaponElement||'무속성';
      const rate=(elem,lv)=>Math.round(100*elemRate(DB.elementMatrix,weapon,elem,lv))+'%';
      const matchup=typeof DB==='object'?' · '+weapon+' 평타 배율 '+rate(old,before)+' → '+rate(b.v,b.lv):'';
      log('🔄 '+tag+old+' Lv.'+before+' → '+b.v+' Lv.'+b.lv+matchup,'warning battle-event');
      return 0;
    }
    (who._buffs || (who._buffs = {}))[e.buff] = b;
    if(e.buff==='mobMirror'){
      log('🪞 ['+who.name+' · 매직 미러] '+e.secs+'초간 마법을 '+e.v+'% 확률로 반사','warning battle-event');
      return 0;
    }
    if(e.buff==='mobSight'||e.buff==='mobCounter'){
      const note=e.buff==='mobSight'?e.v+'칸 안의 은신 감지':((m.range||1)+1)+'칸 안에서 평타 1회 차단 후 반격';
      log(MOB_BUFF_DEF[e.buff][1]+' '+tag+e.secs+'초간 '+note,'warning battle-event');
      return 0;
    }
    if(e.buff==='mobSafetyWall'||e.buff==='mobEndure'){
      const note=e.buff==='mobSafetyWall'?'근접 공격 '+b.v+'회 차단':'피격 경직 무시 · 마법 방어 +'+b.v;
      log(MOB_BUFF_DEF[e.buff][1]+' '+tag+note+' · '+e.secs+'초','combat battle-event lg-detail');
      return 0;
    }
    log(MOB_BUFF_DEF[e.buff][1] + ' ' + tag + (who === m ? '' : who.name + ' ') + '강화! (' + e.secs + '초)', mobNoteClass(m));
    return 0;
  }
  var max = who.maxHp || who.hp, amount = e.healPct ? max * e.healPct / 100 : e.potion ? (100 + Math.floor(random() * 400)) * (100 + 10 * e.potion) / 100
    : e.heal > 10 ? max : Math.floor(((m.lv || 1) + mobInt(m)) / 8) * (4 + 8 * e.heal);
  amount = Math.max(0, Math.min(Math.floor(amount), max - who.currentHp));
  who.currentHp += amount;
  log('💚 ' + tag + (who === m ? '' : who.name + ' ') + 'HP ' + amount + ' 회복!', mobNoteClass(m));
  return amount;
}
// 맞은 뒤나 시전을 시작할 때만 쓰는 기술의 계기. act는 이번 차례 내 행동 {name, far, hit:Map(몬스터→피해)}
function mobFieldAction(m,ai,act,write,random=Math.random){
  if(m._cast?.e.field){
    const done=advanceMobCast(m,m._clock-m._fieldCastAt,write);
    m._fieldCastAt=m._clock;
    return done;
  }
  if(m._cast||mobHeldBy(m)||m.statusEffects?.stoneWait||!m.inflict?.some(e=>e.field)) return null;
  const hit=act?.hit.get(m)>0;
  const blocked=!monsterInRange(m)&&(!ai.canMove||!mobCanApproach(m));
  if(hit&&blocked){
    if(!m._trappedHits){
      const state=m._fieldState;
      const has=k=>m.inflict.some(e=>e.when==='rude'&&e.field===k);
      m._trappedField=state&&has(state)?state:has(undefined)?null:'idle';
    }
    if(!m._trappedField) return null; // 교전 반응은 몬스터 공격 차례에서 한 번만 판정
    if(!mobTrappedHit(m,ai,act)) return null;
    return rollMobInflict(m,false,random,{field:m._trappedField,events:['rude']});
  }
  if(hit&&!blocked){m._trappedHits=0;delete m._trappedField;}
  // 전투 상대가 없는 동안에만 배회한다. 원본의 2차원 경로 대신 현재 거리 축을 쓴다.
  const waiting=!ai.canCounterattack||!monsterAlert(m,ai);
  if(hit||(!waiting&&(m.aiState!=='encounter'||m.provoked))){
    delete m._fieldState; delete m._walkAt;
    return null;
  }
  const now=m._clock||0;
  if(m._fieldCheck>now) return null;
  m._fieldCheck=now+1000;
  // 처음 발견한 순간에는 이미 걷고 있을 수 있다. 평균 4칸 이동과 대기 시간으로 구간을 고른다.
  const first=m._walkAt==null;
  if(first){
    const pause=4000+Math.floor(random()*1000);
    const travel=4*(ai.walkMs||1000);
    m._walkAt=now+(random()*(pause+travel)<travel?0:pause);
  }
  const walk=(waiting||first)&&ai.canMove&&mobCanApproach(m)&&now>=m._walkAt;
  if(walk){
    const cells=1+Math.floor(random()*7);
    if(!first) m.distance=Math.max(1,Math.min(18,(m.distance||1)+(random()<0.5?-cells:cells)));
    m._walkAt=now+cells*(ai.walkMs||1000)+4000+Math.floor(random()*1000);
  }
  m._fieldState=walk?'walk':'idle';
  const skill=rollMobInflict(m,false,random,{field:m._fieldState});
  if(m._cast){m._fieldCastAt=now;mobCastNotice(m,write);return 'busy';}
  return skill;
}
// 접근과 반격이 모두 불가능한 채 두 번 맞은 경우만 판정한다.
function mobTrappedHit(m,ai,act){
  if(!(act?.hit.get(m)>0)||!m.inflict?.some(e=>e.when==='rude')) return false;
  if(monsterInRange(m)||(ai.canMove&&mobCanApproach(m))){m._trappedHits=0;return false;}
  if(!m._trappedHits) m._trappedFromAttack=m.aiState==='engaged';
  m._trappedHits=(m._trappedHits||0)+1;
  if(m._trappedHits<2) return false;
  m._trappedHits=0;
  return true;
}
function mobEvents(m, world) {
  var act = world && world.act, cast = world && world.cast, out = [];
  if (act && act.hit.get(m) > 0) { if (act.name) out.push(act.name); if (act.far) out.push('far'); }
  if (world && world.wallHit && world.wallHit.delete(m)) out.push('화이어 월');
  if (cast && cast.id === m.entityId && !cast.noticed) { cast.noticed = true; out.push('cast'); }
  return out;
}
// 몬스터의 리플렉트 쉴드: 내 근거리 물리 피해의 일부가 돌아온다
function mobReflectBack(p, m, act, log) {
  var r = mobBuff(m, 'mobReflect'), dealt = r && act && act.physical && !act.far ? act.hit.get(m) || 0 : 0;
  if (!(dealt > 0)) return 0;
  var back = Math.max(1, Math.floor(dealt * r.v / 100));
  p.hp = Math.max(0, p.hp - back);
  log('🔄 <b>[' + m.name + '의 리플렉트 쉴드]</b> <span class="hl-dmg">' + back + '</span> 피해가 돌아왔습니다!', 'dmg-recv');
  return back;
}
// status_get_sc_def(플레이어 대상): 걸린 초를 돌려준다(0 = 안 걸림).
// opt: { chance:%(100을 넘으면 저항을 그만큼 뚫는다), secs, srcLv, srcLuk, wait, log, random }
function applyPlayerStatus(p, s, key, opt, DB) {
  var se = p.statusEffects || (p.statusEffects = {}), log = opt.log || function () {}, random = opt.random || Math.random;
  var d = playerBad(DB, key), tag = d.emoji + ' <b>[' + d.name + ']</b> ';
  if (key !== 'stone' && key !== 'chaos' && key !== 'bleeding' && se[key]) return 0;            // 걸려 있는 동안은 다시 걸리지 않는다
  if (key === 'freeze' && (se.stone || se.stoneWait || se.stun || se.sleep)) return 0;
  if (key === 'stone' && (se.freeze || se.stun || se.sleep)) return 0;
  if ((key === 'freeze' || key === 'stone') && (s.statusElement || s.buffElement || s.itemEffects?.combat?.armorElement) === '불사속성') return 0;
  if (isStatusImmune(key, s)) { log(tag + '면역!', 'system'); return 0; }
  var vit = s.vit || 0, int = s.int || 0, luk = s.luk || 0, str = s.str || 0, srcLv = opt.srcLv || 1, ms = opt.secs * 1000;
  var scDef = vit * 100, scDef2 = luk * 10 + ((p.baseLv || 1) - srcLv) * 10, tickDef = null, tickDef2 = luk * 10;
  if (key === 'poison') { tickDef = vit * 75; tickDef2 = luk * 100; }
  else if (key === 'curse') { if (luk <= 0) return 0; scDef = luk * 100; scDef2 = luk * 10 - srcLv * 10; tickDef = vit * 100; }
  else if (key === 'blind') scDef = (vit + int) * 50;
  else if (key === 'chaos') { scDef = (str + int) * 50; scDef2 = -scDef2; }
  else if (key === 'sleep') scDef = int * 100;
  else if (key === 'freeze') { scDef = (s.hardMDef || 0) * 100; tickDef2 = -(opt.srcLuk || 0) * 10; }
  else if (key === 'stone') { scDef = (s.hardMDef || 0) * 100; tickDef = 0; tickDef2 = 0; }
  scDef = Math.min(scDef, 10000); scDef2 = Math.min(scDef2, 10000);
  if (se.siegfried) scDef += Math.round((se.siegfried.statusRes || 0) * 10000);                 // 불사신 지그프리드: 레벨당 10% 저항
  if (tickDef === null) tickDef = scDef;
  var rate = Math.round(opt.chance * 100);
  rate = rate - Math.trunc(rate * scDef / 10000) - scDef2;
  rate = Math.trunc(rate * statusResistMul(key, s));                                             // 장비 내성은 확률에만
  if (rate > 0 && rate % 10) rate += 10 - rate % 10;
  if (rate < 10000 && (rate <= 0 || random() * 10000 >= rate)) return 0;
  var secs = Math.round((ms - ms * Math.min(tickDef, 10000) / 10000 - tickDef2) / 1000);
  if (secs < 1) return 0;
  if ((key === 'stone' && (se.stone || se.stoneWait)) || (key === 'chaos' && se.chaos)) {        // 원작: 석화·혼란은 다시 걸리면 풀린다
    delete se[key]; if (key === 'stone') delete se.stoneWait;
    log(tag + '다시 걸려 오히려 풀렸습니다.', 'system'); return 0;
  }
  if (key === 'bleeding' && se.bleeding && se.bleeding.turns >= secs) return 0;
  if (!PLAYER_BAD_KEYS.some(function (k) { return se[k]; })) p._badAt = Date.now();
  if (PLAYER_HOLD_KEYS.indexOf(key) !== -1) { PLAYER_HOLD_KEYS.forEach(function (k) { delete se[k]; }); delete se.stoneWait; }
  if (key === 'stone' && opt.wait) {
    se.stoneWait = { turns: opt.wait, max: opt.wait, stone: secs };
    log('🗿 <b>[석화 진행]</b> 몸이 굳어 갑니다! (' + opt.wait + '초 뒤 석화)', 'warning');
    return opt.wait;
  }
  se[key] = { turns: secs, max: secs };
  log(tag + d.name + ' 상태에 걸렸습니다! (' + secs + '초)', 'warning');
  return secs;
}
// 환각 표시는 전투 난수와 피해 집계에 관여하지 않는다.
function incomingNumber(p,d){
  const actual='<span class="hl-dmg">'+d+'</span>';
  if(!p.statusEffects?.hallucination||d<=0) return actual;
  const [digit,value]=crypto.getRandomValues(new Uint32Array(2));
  return '🌀 환각 '+(value%[10,100,1000,10000,32767][digit%5])+' · 실제 '+actual;
}
const STRIP_PARTS=['Weapon','Shield','Armor','Helm'];
function stripEquipment(p,s,m,e,write,random=Math.random){
  const se=p.statusEffects||(p.statusEffects={}), full=e.strip==='Full';
  const icon=full?'🎒':e.strip==='Weapon'?'⚔️':'🧥';
  const note=msg=>write(icon+' <b>['+m.name+'의 '+e.skill+']</b> '+msg,'warning battle-event');
  const targets=[], protectedParts=[];
  for(const part of full?STRIP_PARTS:[e.strip]){
    const cp='cp'+part, [slot,label]=CP_SLOTS[cp], key=p.equip?.[slot];
    if(!key) continue;
    if(se[cp]) protectedParts.push(full?label+' 코팅 유지':(part==='Weapon'?'케미컬 프로텍션 웨폰으로 차단':'케미컬 프로텍션 아머로 차단'));
    else if(s.itemEffects?.combat?.['unstrip'+part]) protectedParts.push(label+' 해제 면역');
    else targets.push({part,slot,label,key});
  }
  if(!targets.length){note(protectedParts.join(' · ')||'해제할 장비가 없어 효과 없음');return false;}
  // 풀 스트립은 모든 대상 부위에 한 번만 판정한다.
  const diff=(m.dex||0)-(s.dex||0), lv=e.v;
  const rate=Math.min(1000,full?50+20*lv+2*Math.max(0,diff):Math.max(0,50*(lv+1)+2*diff));
  const odds=['성공률 '+rate/10+'%',...protectedParts].join(' · ');
  if(random()*1000>=rate){note('해제 실패 · '+odds);return false;}
  const ms=e.secs*1000+Math.max(1,lv+500*diff), until=Date.now()+ms;
  for(const {part,slot,key} of targets){
    returnGearToBag(p,key);
    delete p.equip[slot];
    se['strip'+part]={until,skill:e.skill};
  }
  const names=targets.map(t=>gearName(t.key)).join(', ');
  const parts=targets.map(t=>t.label).join('·');
  note(names+' <span style="white-space:nowrap">가방으로 이동</span> · '+Math.round(ms/1000)+'초간 '+parts+' 착용 불가 · '+odds);
  return true;
}
// 거미줄은 겹마다 독립적으로 만료된다. 불에 닿으면 먼저 끝날 한 겹만 태운다.
function updateWeb(se,layers){
  if(!layers.length){delete se.spiderWeb;return;}
  layers.sort((a,b)=>a-b);
  se.spiderWeb={layers,until:layers[layers.length-1]};
}
function burnWeb(p,damage,log){
  const se=p.statusEffects;
  if(!se?.spiderWeb||damage<=0) return damage;
  const left=se.spiderWeb.layers.slice(1);
  updateWeb(se,left);
  log('🔥 [스파이더 웹] 화속성 피해 2배 · '+damage+' → '+damage*2+' · '+(left.length?left.length+'겹 남음':'이동 제한 해제'),'warning battle-event');
  return damage*2;
}
// 헬 파워는 사망·디스펠 후에도 지속한다. 부활 준비와 별도로 실제 만료 시각을 보관한다.
function expireHellPower(p,now,write){
  const se=p.statusEffects;
  if(!se?.hellPower||se.hellPower.until>now) return;
  delete se.hellPower;
  write('✨ [헬 파워] 봉인 해제 · '+(se.resurrectBuff?'준비한 리저렉션이 다시 활성화됩니다.':'리저렉션 사용 가능'),'system battle-event');
}
function hellPowerLeft(p,now=Date.now()){
  return Math.max(0,Math.ceil(((p.statusEffects?.hellPower?.until||0)-now)/1000));
}
function castMobInflict(p, s, m, e, DB, log, random) {
  if(e.hellPower){
    const tag='🔥 ['+m.name+'의 헬 파워] ';
    if((random||Math.random)()*100>=e.chance){
      log(tag+'부활 봉인 실패 · 성공률 '+e.chance+'%','warning battle-event');
      return 0;
    }
    const se=p.statusEffects||(p.statusEffects={});
    se.hellPower={until:Date.now()+e.secs*1000};
    log(tag+e.secs+'초간 리저렉션 봉인 · 사망 후에도 지속 · 성공률 '+e.chance+'%','warning battle-event');
    return e.secs;
  }
  if(e.undead){
    const tag='☠️ ['+m.name+'의 '+e.skill+'] ';
    if((random||Math.random)()*100>=e.chance){
      log(tag+'속성 전환 실패 · 성공률 '+e.chance+'%','warning battle-event');
      return 0;
    }
    const effects=p.statusEffects||(p.statusEffects={});
    if(!PLAYER_BAD_KEYS.some(k=>effects[k])) p._badAt=Date.now();
    const before=s.statusElement||s.buffElement||s.itemEffects?.combat?.armorElement||'무속성';
    effects.changeUndead={turns:e.secs,max:e.secs};
    const note=effects.holyArmor?'성속성 스크롤 우선 · 종료 후 불사 적용':before+' → 불사속성 Lv.1 · 자기 힐·생츄어리 회복 불가';
    log(tag+note+' · '+e.secs+'초 · 성공률 '+e.chance+'%','warning battle-event');
    return e.secs;
  }
  if(e.web){
    const se=p.statusEffects||(p.statusEffects={}), layers=se.spiderWeb?.layers||[];
    const tag='🕸️ <b>['+m.name+'의 스파이더 웹]</b> ';
    if(layers.length>=3){log(tag+'이미 3겹 · 추가 효과 없음','warning battle-event');return;}
    const secs=e.secs*(layers.length===1?2:1);
    updateWeb(se,[...layers,Date.now()+secs*1000]);
    log(tag+se.spiderWeb.layers.length+'겹 · '+Math.ceil((se.spiderWeb.until-Date.now())/1000)+'초간 이동 불가 · 회피 50% 감소 · 화속성 피해 2배','warning battle-event');
    return;
  }
  if(e.se==='orcish'){
    const effects=p.statusEffects||(p.statusEffects={});
    if(!PLAYER_BAD_KEYS.some(k=>effects[k])) p._badAt=Date.now();
    const refresh=!!effects.orcish;
    effects.orcish={turns:e.secs,max:e.secs};
    log('👹 <b>['+m.name+'의 리버스 오키쉬]</b> '+(refresh?'오크 얼굴 지속시간 갱신':'오크 얼굴로 변신')+' · '+e.secs/60+'분 · 능력치 변화 없음','warning battle-event');
    return e.secs;
  }
  if(e.se==='hallucination'){
    const tag='🌀 <b>['+m.name+'의 환각]</b> ';
    const se=p.statusEffects||(p.statusEffects={});
    if(se.hallucination){log(tag+'이미 환각 상태입니다.','combat battle-event lg-detail');return 0;}
    if(isStatusImmune(e.se,s)||(random||Math.random)()*100>=e.chance*statusResistMul(e.se,s)){
      log(tag+'걸리지 않았습니다.','combat battle-event lg-detail');return 0;
    }
    if(!PLAYER_BAD_KEYS.some(k=>se[k])) p._badAt=Date.now();
    se.hallucination={turns:e.secs,max:e.secs};
    log(tag+e.secs+'초간 가짜 피해 숫자가 보입니다. 실제 피해는 그대로입니다.','warning battle-event');
    return e.secs;
  }
  if(e.stop){
    m._stopUntil=(m._clock||0)+e.stop*1000;
    log('⛓️ <b>['+m.name+'의 스톱]</b> '+e.stop+'초간 서로 이동 불가 · 공격 가능','warning battle-event');
    return 0;
  }
  random = random || Math.random;
  var se = p.statusEffects || (p.statusEffects = {});
  if (e.sp) p.sp = Math.max(0, p.sp - e.sp);
  if (e.spPct) { var sp = Math.min(p.sp, Math.floor((p.maxSp || 0) * e.spPct / 100)); p.sp -= sp; if (sp) log('💧 SP ' + sp + ' 감소!', 'warning'); }
  if (e.mark) return applyPlayerMark(p, s, m, e, log, random);
  if (e.coma) { if (random() * 100 < e.chance) { p.hp = Math.min(p.hp, 1); p.sp = Math.min(p.sp, 1); log('⚰️ <b>[혼수]</b> HP와 SP가 1이 되었습니다!', 'warning'); } return 0; }
  if (e.dispel) {
    var gone = random() * 100 < e.chance ? DISPEL_KEYS.filter(function (k) { return se[k]; }) : [];
    gone.forEach(function (k) { delete se[k]; });
    log(gone.length ? '❌ 내 강화 효과 ' + gone.length + '개가 풀렸습니다!' : '❌ 풀린 강화 효과가 없습니다.', 'warning');
    return 0;
  }
  if (e.breaker) { m._weaponBreaker = { until: (m._clock || 0) + e.secs * 1000, chance: e.chance }; log('🔨 ' + m.name + '의 공격이 ' + e.secs + '초 동안 무기를 부술 수 있습니다!', 'warning'); return 0; }
  if (e.break) breakGear(p, s, e.break, e.breakChance, log, random);
  if (!e.se && !e.oneOf) return 0;
  if (e.toggle && se[e.se]) { delete se[e.se]; log('✨ ' + playerBad(DB, e.se).name + ' 상태가 풀렸습니다.', 'system'); return 0; }
  var list = e.oneOf || [e], from = e.oneOf ? Math.floor(random() * list.length) : 0;
  for (var i = 0; i < list.length; i++) {
    var x = list[(from + i) % list.length];
    var got = applyPlayerStatus(p, s, x.se, { chance: e.chance, secs: x.secs, srcLv: m.lv, srcLuk: m.luk, wait: e.wait, log: log, random: random }, DB);
    if (got) return got;
  }
  return 0;
}
// 수면·빙결·석화는 피해를 받으면 풀린다
function wakePlayer(p, DB, log) {
  var se = p.statusEffects || {};
  ['sleep', 'freeze', 'stone'].forEach(function (k) {
    if (se[k]) { delete se[k]; log(playerBad(DB, k).emoji + ' 충격으로 ' + playerBad(DB, k).name + ' 상태가 풀렸습니다.', 'system'); }
  });
}
// 실제 1초마다 지속 피해와 남은 시간을 처리한다. 출혈로 쓰러지면 true(전투 중에만).
function tickPlayerBad(p, DB, log, inBattle, random, now=Date.now(), onBleed) {
  var se = p.statusEffects || {};
  expireHellPower(p,now,log);
  if(se.spiderWeb&&se.spiderWeb.layers[0]<=now){
    const left=se.spiderWeb.layers.filter(end=>end>now);
    updateWeb(se,left);
    log('🕸️ [스파이더 웹] '+(left.length?left.length+'겹 남음':'이동·회피 회복 · 화속성 약점 종료'),'system battle-event');
  }
  const expired=new Map();
  for(const part of STRIP_PARTS){
    const k='strip'+part, effect=se[k];
    if(!effect||effect.until>now) continue;
    const name=effect.skill||'스트립 아머';
    if(!expired.has(name)) expired.set(name,[]);
    expired.get(name).push(CP_SLOTS['cp'+part][1]);
    delete se[k];
  }
  for(const [name,parts] of expired)
    log('🎒 ['+name+'] 종료 · 가방에서 다시 착용 가능 ('+parts.join('·')+')','system battle-event');
  var keys = PLAYER_BAD_KEYS.filter(function (k) { return se[k]; });
  if (!keys.length || !p._badAt || p._badAt > now) { p._badAt = now; if (!keys.length) return false; }
  var n = Math.floor((now - p._badAt) / 1000); if (n < 1) return false;
  p._badAt += n * 1000;
  var quiet = n > 10, lost = 0;                                                                  // 접속을 끊어 둔 시간은 피해 없이 흘려보낸다
  random = random || Math.random;
  for (; n > 0 && keys.length; n--) {
    keys.forEach(function (k) { var v = se[k]; if (!v.max) v.max = v.turns; });
    if (!quiet) {
      if (se.poison && !se.slowPoison) {                                                         // 초당 2 + 최대 HP 1.5%, HP 25%에서 멈춤
        var d = 2 + Math.floor(p.maxHp * 3 / 200);
        if (p.hp > Math.max(Math.floor(p.maxHp / 4), d)) { p.hp -= d; lost += d; }
      }
      if (se.stone && (se.stone.max - se.stone.turns + 1) % 5 === 0 && p.hp > p.maxHp / 4) p.hp -= Math.max(1, Math.floor(p.maxHp / 100));
      if (se.bleeding && (se.bleeding.max - se.bleeding.turns + 1) % 10 === 0) {                 // 10초마다 200~799
        var b = 200 + Math.floor(random() * 600);
        p.hp -= b; if (onBleed) onBleed(b); log('🩸 출혈 피해 ' + b + '.', 'dmg-recv');
        if (p.hp <= 0) { if (inBattle) { p.hp = 0; return true; } p.hp = 1; }
      }
    }
    keys.forEach(function (k) {
      if (--se[k].turns > 0) return;
      if (k === 'stoneWait') { se.stone = { turns: se[k].stone, max: se[k].stone }; log('🗿 <b>[석화]</b> 몸이 돌로 굳었습니다!', 'warning'); }
      else if(k==='changeUndead') log('✨ [불사 속성 전환] 종료 · 현재 장비와 강화 효과에 따라 방어 속성 적용','system battle-event');
      else if(k==='orcish') log('✨ [리버스 오키쉬] 원래 얼굴로 돌아왔습니다.','system battle-event');
      else log(playerBad(DB, k).emoji + ' <b>[' + playerBad(DB, k).name + ']</b> 상태가 풀렸습니다.', k==='hallucination'?'system battle-event':'system');
      delete se[k];
    });
    keys = PLAYER_BAD_KEYS.filter(function (k) { return se[k]; });
  }
  if (lost) log('☠️ 독 피해 ' + lost + '.', 'dmg-recv');
  return false;
}
// 실제 1초마다 지속 피해와 남은 시간을 처리한다(플레이어 쪽 procPlayerStatusTick과 같은 시계). 달린 폭탄이 터질 때가 되면 true.
function tickMobStatus(m, log, random) {
  var se = m.statusEffects; if (!se) return;
  var keys = Object.keys(MOB_STATUS_DEF).filter(function (k) { return se[k] > 0; });
  if (!keys.length) return;
  keys = keys.filter(function (k) {                           // 피해를 받아 풀린 수면·동빙·석화
    if (!MOB_STATUS_DEF[k].wake || _mobHas(m, k)) return true;
    delete se[k]; log(MOB_STATUS_DEF[k].emoji + ' ' + m.name + '의 ' + MOB_STATUS_DEF[k].name + ' 상태가 공격을 받아 풀렸습니다.', 'system');
    return false;
  });
  m._holdHp = m.currentHp;
  random = random || Math.random;
  var now = Date.now();
  if (!m._seAt || m._seAt > now) m._seAt = now;
  var n = Math.floor((now - m._seAt) / 1000); if (n < 1) return;
  if (n > 5) { n = 5; m._seAt = now; } else m._seAt += n * 1000; // 사냥을 멈춰 둔 시간은 세지 않는다
  var maxHp = m.maxHp || m.hp, pTotal = 0, boom = false;
  while (n-- > 0) {
    if (se.poison > 0) {                                      // 초당 2 + 최대 HP 0.5%, HP 25%에서 멈춤
      var d = 2 + Math.floor(maxHp / 200);
      if (m.currentHp > Math.max(Math.floor(maxHp / 4), d)) { m.currentHp -= d; pTotal += d; }
    }
    if (se.bleeding > 0 && (m._bleedSec = (m._bleedSec || 0) + 1) % 10 === 0) { // 10초마다 200~799, 죽이지는 않음
      var b = Math.min(200 + Math.floor(random() * 600), m.currentHp - 1);
      if (b > 0) { m.currentHp -= b; log('🩸 <b>[출혈]</b> ' + m.name + ' <span class="hl-dmg">' + b + '</span> 피해!', 'combat'); }
    }
    if (se.stoneCurse > 0 && (m._stoneSecs - se.stoneCurse + 1) % 5 === 0 && m.currentHp > maxHp / 4) { // 석화: 5초마다 최대 HP 1%
      m.currentHp -= Math.max(1, Math.floor(maxHp / 100));
    }
    keys.forEach(function (k) {
      if (k === 'stoneWait' && se[k] === 1) {
        delete se[k]; se.stoneCurse = m._stoneSecs; keys = keys.concat('stoneCurse');
        log('🗿 <b>[석화]</b> ' + m.name + ' 돌로 굳었습니다! (' + se.stoneCurse + '초)', 'system');
        return;
      }
      if (k === 'splasher' && se[k] === 1) { delete se[k]; boom = true; return; }
      if (k === 'iceWall' && se[k] === 1) { delete se[k]; log('🧊 ' + m.name + ' 앞의 얼음벽이 무너졌습니다.', 'system'); return; }
      if (se[k] > 0 && --se[k] <= 0) { delete se[k]; if (!MOB_STATUS_DEF[k].quiet) log(MOB_STATUS_DEF[k].emoji + ' ' + m.name + '의 ' + MOB_STATUS_DEF[k].name + ' 상태가 풀렸습니다.', 'system'); }
    });
  }
  m._holdHp = m.currentHp;                                    // 독·출혈·석화 피해로는 깨어나지 않는다
  if (pTotal > 0) log('☠️ <b>[독]</b> ' + m.name + ' <span class="hl-dmg">' + pTotal + '</span> 피해!', 'combat');
  return boom;
}
function _mobHas(m, key) {
  if (!(m && m.statusEffects && m.statusEffects[key] > 0)) return false;
  return !(MOB_STATUS_DEF[key].wake && m.currentHp < m._holdHp);
}
// 행동 불능이면 그 상태의 키, 아니면 ''. 행동 불능인 적에게는 물리 공격이 빗나가지 않는다.
function mobHeldBy(m) {
  return ['stun', 'sleep', 'freeze', 'stoneCurse'].find(function (k) { return _mobHas(m, k); }) || '';
}
// 얼면 수속성, 굳으면 지속성으로 바뀐다
function mobElem(m) { var b; return _mobHas(m, 'freeze') ? '수속성' : _mobHas(m, 'stoneCurse') ? '지속성' : (b = mobBuff(m, 'mobElement')) ? b.v : m.element; }
// 동빙·석화로 바뀐 속성은 1레벨이다
function mobElemLv(m) { var b; return _mobHas(m, 'freeze') || _mobHas(m, 'stoneCurse') ? 1 : (b = mobBuff(m, 'mobElement')) ? b.lv : m.elementLv || 1; }
function mobCut25(v) { return v - Math.trunc(v * 25 / 100); }
// 저주: 물리 공격력 -25% / 암흑: 명중·회피 -25%
function mobAtk(m) { return m.atk * (1 - 0.25 * (_mobHas(m, 'curse') + _mobHas(m, 'fullStrip') + !!(mobJoint(m) & JOINT.waist))) * (mobBuff(m, 'mobPower') ? 3 : 1); }
// 관절 부상: 손목 25%·무릎 10%만큼 공격이 느려진다
function mobDelayMul(m) { var j = mobJoint(m); var q = mobBuff(m, 'mobQuicken'), fast = Math.max(q ? q.v : 0, mobBuff(m, 'mobAdrenaline') ? 30 : 0); return (1 + (j & JOINT.wrist ? 0.25 : 0) + (j & JOINT.knee ? 0.1 : 0)) * (1 - fast / 100); }
function mobHit(m) { var v = (m.hit || 0) * (mobBuff(m, 'mobPower') ? 2 : 1); return _mobHas(m, 'blind') ? mobCut25(v) : v; }
function mobFlee(m) { var v = Math.max(0, (m.flee || 0) - (m.agi || 0) + mobAgi(m)) * (mobBuff(m, 'mobAgile') ? 2 : 1); return _mobHas(m, 'blind') ? mobCut25(v) : v; }
// 침묵·매혹: 스킬을 쓰지 못한다
function mobCanCast(m) { return !_mobHas(m, 'silence') && !_mobHas(m, 'charm') && !(playerSong('lokiWail') && !isBossType(m)); }
// 다가오기: 혼란이면 엉뚱한 곳으로 걸어 거리를 좁히지 못한다. 느려지는 것은 monsterAttackTime이 계산한다
// 시전자에게만 보관한다. 시전자가 쓰러지거나 교전이 끝나면 함께 풀린다.
function mobStopped(m){
  return m.currentHp>0 && m._stopUntil>(m._clock||0);
}
function mobCanApproach(m) {
  if(mobStopped(m)) return false;
  return !['iceWall', 'chaos', 'ankle', 'confine'].some(function (k) { return _mobHas(m, k); });
}
// 독: 물리 방어(곱·감산 둘 다) 25% 감소
// VIT 방어: 관절 부상 어깨 -50%·허리 -25%, 풀 스트립 -40%
function mobSoftDef(m, v) {
  if (_mobHas(m, 'eternalChaos')) return 0;
  var j = mobJoint(m), n = v > 0 ? v : 0;
  if (_mobHas(m, 'fullStrip')) v -= Math.ceil(n * 0.4);
  if (n && j & (JOINT.shoulder | JOINT.waist)) v -= Math.floor(v * ((j & JOINT.shoulder ? 50 : 0) + (j & JOINT.waist ? 25 : 0)) / 100);
  return mobPhysDef(m, v);
}
function mobPhysDef(m, v) { return _mobHas(m, 'poison') && v > 0 ? Math.floor(v * 75 / 100) : v; }
// 동빙·석화: 곱으로 막는 방어(DEF)만 절반
function mobHardDef(m, v) {
  if (mobBuff(m, 'mobKeep')) return 90;
  var skin = mobBuff(m, 'mobStoneSkin'); if (skin && v > 0) v = Math.min(99, Math.floor(v * (100 + skin.v) / 100));
  if (v > 0 && _mobHas(m, 'fullStrip')) v = Math.floor(v * 85 / 100);
  return mobPhysDef(m, (_mobHas(m, 'freeze') || _mobHas(m, 'stoneCurse')) && v > 0 ? Math.floor(v / 2) : v);
}
// 방어율 → 고정 방어 → 속성. 속성 무효는 최소 피해 1보다 우선한다.
function defendedDamage(raw,hard,soft){
  return Math.max(1,Math.floor(raw*(100-Math.min(100,hard||0))/100)-(soft||0));
}
// 마법 종족 피해(bMagicAddRace). 물리용 종족 카드는 마법에 걸리지 않고, 함정·매 같은 기타 공격에는 둘 다 걸리지 않는다
function magicCardMul(m,s){ return 1+((s&&s.itemEffects?.combat?.magicRaceAtk?.[m.race])||0)/100; }
function mobMagicDef(m,s){
  const cut=s.itemEffects?.combat?.mdefIgnorePct;
  const ignore=Math.min(100,cut?.[isBossType(m)?'보스':'일반']||0);
  const held=_mobHas(m,'freeze')||_mobHas(m,'stoneCurse');
  let hard=Math.floor(((m.mdef||0)+(mobBuff(m,'mobEndure')?.v||0))*(held?1.25:1));
  hard-=Math.floor(hard*ignore/100);
  const skin=mobBuff(m,'mobStoneSkin');
  if(skin) hard-=Math.floor(hard*skin.v/100);
  const vit=Math.floor((m.vit||0)*(_mobHas(m,'fullStrip')?0.6:1));
  return {hard,soft:mobInt(m)+Math.floor(vit/2)};
}
function magicDamage(raw,m,s,elementRate){
  if(elementRate<=0) return 0;
  const {hard,soft}=mobMagicDef(m,s);
  return mobWard(m,Math.max(1,Math.floor(defendedDamage(raw,hard,soft)*elementRate*magicCardMul(m,s))),true);
}
// 그랜드 크로스(pre-re): (공격력 - 물리 방어 + 제련) + (마법력 - 마법 방어)에 배율 → 성속성 → 마법 카드 → 성속성 한 번 더.
// 물리 방어를 통째로 무시하거나 방어에 비례하는 장비 효과는 이 스킬에 걸리지 않고, 종족별 부분 무시만 걸린다.
function grandCrossPower(p,s,m,lv,def,mdef,DB){
  const refine=s.refineBonus||0;
  const cut=(raw,d)=>Math.floor(raw*(100-Math.min(100,d.hard||0))/100)-(d.soft||0);
  const attack=cut(skillAttack(p,s,m,DB),def)+refine+masteryDamage(m,s);
  return Math.floor(Math.max(1,attack+cut(s.matk,mdef))*(100+40*lv)/100);
}
function grandCrossDamage(p,s,m,lv,elementRate,DB){
  if(elementRate<=0) return 0;
  const keep=1-Math.min(100,s.itemEffects?.combat?.defIgnoreRacePct?.[m.race]||0)/100;
  const def={hard:Math.floor(mobHardDef(m,m.def||0)*keep),soft:Math.floor(mobSoftDef(m,m.softDef||0)*keep)};
  const base=grandCrossPower(p,s,m,lv,def,mobMagicDef(m,s),DB);
  return Math.max(1,Math.floor(Math.floor(Math.floor(base*elementRate)*magicCardMul(m,s))*elementRate));
}
// 쓴 사람이 입는 피해: 내 방어·마법 방어 → 갑옷 속성과 받는 피해 감소 → 절반. 몬스터 마법과 같은 보호 효과를 받는다.
function grandCrossSelfDamage(p,s,lv,DB){
  if(s.cardMagicImmune) return 0;
  const self={race:'인간형',size:'중형'}, se=p.statusEffects||{};
  const base=grandCrossPower(p,s,self,lv,{hard:s.hardDef,soft:s.softDef},{hard:s.hardMDef,soft:s.softMDef},DB)*magicCardMul(self,s);
  let d=Math.floor(incomingDamage(base,{attackerRace:self.race,attackerSize:self.size,boss:false,element:'성속성',elementMatrix:DB.elementMatrix,kind:'magic'},s)/2);
  if(se.devotion) d=Math.floor(d*(1-se.devotion.dmgReduce));
  d=armorChangeDamage(p,d,true);
  return se.assumptio?Math.floor(d/2):d;
}
// 0.95초 동안 0.3초마다 한 번, 모두 세 번. 그때마다 나도 맞고, 내가 쓰러지면 거기서 끝난다.
const GRAND_CROSS_HITS=3;
function grandCross(p,s,mobs,lv,DB,log){
  const out={dealt:0,hurt:0,hits:0};
  while(out.hits<GRAND_CROSS_HITS&&p.hp>0){
    out.hits++;
    for(const m of mobs){
      if(m.currentHp<=0||!areaTarget(m)) continue;
      const d=grandCrossDamage(p,s,m,lv,skillElem(DB,'성속성',m),DB);
      if(reflectSpell(s,m,'그랜드 크로스',d)) continue;
      m.currentHp-=d; out.dealt+=d;
      if(d>0&&(mobElem(m)==='불사속성'||m.race==='악마')) applyMobStatus(m,'blind',{srcLv:p.baseLv,log});
    }
    if(p.hp<=0) break;
    const d=grandCrossSelfDamage(p,s,lv,DB);
    p.hp-=d; out.hurt+=d;
    if(d>0&&typeof recordCombatEvent==='function') recordCombatEvent('damage_taken',{skill:'그랜드 크로스',amount:d,action:'skill',magic:true});
  }
  p.hp=Math.max(0,p.hp);
  return out;
}
// 자동 사냥: 세 번 모두 가장 세게 맞고도 HP가 최대치의 20% 넘게 남을 때만 쓴다
function grandCrossRisky(p,s,lv,DB){
  const worst=grandCrossSelfDamage(p,{...s,weaponMin:s.weaponPower,baseAtk:s.baseAtk+(s.overRefine||0),overRefine:0},lv,DB)*GRAND_CROSS_HITS;
  return p.hp-Math.floor(p.hp*0.2)-worst<=p.maxHp*0.2;
}
// 평타 방어 계산. 두 단계 사이의 횟수제 보호막은 실제 전투에서만 소모한다.
function monsterBasicDamage(p,s,m,raw,trace){
  let damage=defendedDamage(raw,s.hardDef,s.softDef);
  trace?.step('물리 방어력',damage);
  const devotion=p.statusEffects?.devotion;
  if(devotion) damage=Math.max(1,Math.floor(damage*(1-devotion.dmgReduce)));
  const lv=p.skills?.['디바인 프로텍션']||0;
  if(lv>0&&['암속성','불사속성'].includes(mobElem(m)))
    damage=Math.max(1,Math.floor(damage*(1-lv*0.03)));
  return damage;
}
function finishMonsterBasicDamage(p,s,m,mdg,trace){
  trace?.step("방어 스킬",mdg);
  if(mdg>0) mdg=incomingDamage(mdg, { attackerRace:m.race, attackerName:m.name, attackerSize:m.size, boss:isBossType(m), ranged:(m.range||1)>3, element:'무속성', elementMatrix:DB.elementMatrix, kind:'physical', trace }, s);
  mdg=armorChangeDamage(p,mdg,false);
  trace?.step("스톤 스킨·안티 매직",mdg);
  if(mdg>0&&p.statusEffects&&p.statusEffects.assumptio) mdg=Math.max(1,Math.floor(mdg/2));
  return mdg;
}
function estimatedMonsterBasicDamage(p,s,m,trace){
  const damage=monsterBasicDamage(p,s,m,Math.floor(mobAtk(m)),trace);
  return finishMonsterBasicDamage(p,s,m,damage,trace);
}
function incomingDamage(raw,context,s){
  const reduced=applyIncomingItemReduction(raw,context,s);
  return reduced>0?Math.max(1,Math.floor(reduced)):0;
}
// 물리 스킬: 종족·속성·크기·보스 추가 피해(히드라 카드 등)까지 얹은 피해
// 원거리 피해 %(bLongAtkRate): 스킬은 무기가 아니라 스킬 사거리로 가른다(원작 battle_range_type: 4칸 이상이면 원거리).
// 사거리가 긴 스킬만 farShot(s)을 넘기고, 나머지 스킬은 활을 들었어도 근거리다. 평타는 화살을 쏘는지로 가른다.
function farShot(stats,far=true){ return {...stats,longRange:far}; }
function physicalCardDamage(raw,target,stats,softDef,hardDef,allowRatio){
  if(stats&&stats.longRange===undefined) stats=farShot(stats,false);
  const mul=applyOutgoingRaceElemSizeBossAtk(1,target,stats);
  return plainPhysicalDamage(raw*mul,target,stats,softDef,hardDef,allowRatio,mul);
}
// 그 추가 피해가 없는 계산: 평타(따로 얹는다)와 원작 IgnoreAtkCard 스킬(모래 뿌리기·베넘 스플래셔·베넘 나이프·발경·소울 브레이커)
function plainPhysicalDamage(raw,target,stats,softDef,hardDef,allowRatio,cardMul=1){
  const d=cutPhysicalDamage(raw,target,stats,softDef,hardDef,allowRatio,cardMul);
  const far=stats&&(stats.longRange===undefined?stats.usesArrow:stats.longRange);
  if(stats?.wallBlocks&&!far&&d>0){
    if(stats.wallBlocks.has(target)) return 0;
    if(blockMobMelee(target,false,stats.wallLog)){stats.wallBlocks.add(target);return 0;}
  }
  return mobWard(target,d,false,far);
}
function cutPhysicalDamage(raw,target,stats,softDef,hardDef,allowRatio,cardMul){
  // 방어를 뺀 값에 제련을 더해 최소 1로 맞추고, 그 뒤에 수련과 별의 조각을 더한다
  const refine=Math.floor((stats&&stats.refineBonus||0)*cardMul);
  const extra=Math.floor((masteryDamage(target,stats)+(stats&&stats.starAtk||0))*cardMul);
  softDef=mobSoftDef(target,softDef); hardDef=mobHardDef(target,hardDef||0);
  var c=stats&&stats.itemEffects&&stats.itemEffects.combat||{};
  if(ignoresDef(target,stats)) softDef=hardDef=0; // 물리 스킬도 방어 무시를 받는다
  else if(allowRatio===2 || c.defRatioAttack && allowRatio!==false && !stats.cardDefIgnore){ // 2: 침투경은 방어 비례 피해가 두 배
    // 침투(방어 비례 피해)는 종족별 부분 방어 무시와 겹치지 않는다
    return Math.max(1,Math.floor(raw*(Math.min(100,mobHardDef(target,target.def||0))+mobSoftDef(target,target.softDef||0))*(allowRatio===2?2:1)/100)+refine)+extra;
  }
  var part=c.defIgnoreRacePct&&c.defIgnoreRacePct[target.race]; // 그 종족의 방어를 일부만 무시(bIgnoreDefRaceRate)
  if(part){ part=Math.max(0,1-part/100); softDef=Math.floor(softDef*part); hardDef=Math.floor(hardDef*part); }
  return defendedDamage(raw,hardDef,(softDef||0)-refine)+extra;
}
// DB에 공격 간격이 없는 몬스터만 기존 레벨 근사식을 쓴다.
function mobSwingDelay(m){ return (m.atkDelay>0?m.atkDelay:Math.max(400,1800-m.lv*14))*mobDelayMul(m); }
function monsterSwings(m,clock,elapsed){
  const delay=mobSwingDelay(m);
  const total=(clock.attackMs||0)+elapsed;
  clock.attackMs=total%delay;
  return Math.min(5,Math.floor(total/delay));
}
const BOLT_ELEMENTS={'화이어 볼트':'화속성','콜드 볼트':'수속성','라이트닝 볼트':'풍속성'};
// 스킬은 재사용 가능 시각(ms), 도망(__flee)은 남은 행동 횟수로 관리한다.
function skillWait(name,now=Date.now()){
  const until=G.cooldowns[name];
  if(!until) return 0;
  if(until>now) return until-now;
  delete G.cooldowns[name];
  return 0;
}
function waitLabel(ms){
  return (ms>=1000?Math.ceil(ms/1000):Math.ceil(ms/100)/10)+'초';
}
// 소닉 블로우와 애로우 발칸의 대기는 브라기의 시로 줄지 않는다. 장비의 대기 감소는 받는다
function skillDelayCut(s,name){
  return name==='소닉 블로우'||name==='애로우 발칸'?s.castParts?.delayItem||0:s.bragiDelayReduce||0;
}
// DEX를 무시하는 시전(noDex). noItem이면 장비의 단축도 무시한다
function fixedCastRate(spell,name,s){
  const {item=0,bragi=0,suffragium=0}=s.castParts||{}, own=s.itemEffects?.combat?.skillCast?.[name]||0;
  return Math.max(0,1+own/100)*Math.max(0,1-(spell.noItem?0:item)-bragi)*Math.max(0,1-suffragium);
}
function startSkillWait(name,skill,s,lv=1){
  if(G.battles?.length) G.actionUntil=Date.now()+(s.aspdDelay||500); // 사냥을 멈추고 연타해도 공격 간격보다 빨리 쓰지 못한다
  const timing=skillTiming(name,lv,s);
  if(timing){ // 전투 밖에서는 바로 나가고, 시전과 대기를 합친 만큼 그 스킬만 쉰다
    const ms=Math.max(timing.cast+timing.delay,timing.wait||0);
    if(ms>0) G.cooldowns[name]=Date.now()+ms;
    return;
  }
  if(!(skill.cooldown>0)) return;
  let delay=skill.cooldown;
  if(isMagicJobCode(skill.job)) delay=Math.floor(delay*(1-Math.max(0,skillCastReduction(s,name))*0.5));
  delay=Math.floor(delay*(1-skillDelayCut(s,name)));
  if(delay>0) G.cooldowns[name]=Date.now()+delay;
}
// 사냥을 멈추면 적도 멈춘다. 그래서 전투 중에 멈춘 동안에는 전투와 무관한 스킬과 자신에게 거는 것(out · 버프)만 쓴다
const PAUSED_OK=['응급치료','죽은척하기','몬스터 정보','몬스터 감정','아이템 감정','텔레포트','워프 포탈','화살 제조','체인지 카트','안식','콜 호문클루스','파머시','해독'];
function pausedOk(name,skill){
  if(SECOND_CASTS[name]) return !!SECOND_CASTS[name].out;
  return skill.type!=='액티브'||!!skill.opensModal||/(제작|제조)$/.test(name)||PAUSED_OK.includes(name);
}
const GROUND_EFFECTS={
  fireWall:'화이어 월',magnus:'마그누스 엑소르시스무스',safetyWall:'세이프티 월',sanctuary:'생츄어리',
  pneuma:'뉴마',volcano:'볼케이노',deluge:'델쥬르',violentGale:'바이어런스 게일',quagmire:'콰그마이어'
};
const TARGET_GROUNDS=new Set(['메테오 스톰','스톰 가스트','로드 오브 버밀리온','헤븐즈 드라이브','썬더 스톰','아이스 월','콰그마이어','그라비테이션 필드','데몬스트레이션','베넘 더스트']);
function activeLand(world){
  const field=world?.land;
  return field&&field.until>Date.now()?field:null;
}
function groundBlock(name,t){
  const land=typeof G==='object'&&activeLand(G.combatWorld);
  if(!land) return '';
  const self=Object.values(GROUND_EFFECTS).includes(name)&&name!=='콰그마이어'||name==='세이프티 월 (프리스트)';
  if(!self&&(!TARGET_GROUNDS.has(name)||(t?.distance||1)>land.radius)) return '';
  return '랜드 프로텍터 범위 안 · '+Math.ceil((land.until-Date.now())/1000)+'초 남음';
}
// 플레이어 위치가 0칸. 설치 지점을 보유한 효과는 해당 중심의 거리로 판정한다.
function groundUnits(p,world,mobs,radius,dispel){
  const units=[],se=p.statusEffects||{};
  function add(obj,key,label,cell=0){
    if(obj?.[key]&&cell<=radius) units.push({obj,key,label});
  }
  for(const [key,label] of Object.entries(GROUND_EFFECTS)) add(se,key,label);
  add(world,'gravity','그라비테이션 필드',world?.gravity?.center);
  add(world,'demonstration','데몬스트레이션',world?.demonstration?.center);
  if(dispel){
    add(world,'trap',world?.trap?.name,world?.trap?.cell);
    if(activeLand(world)) add(world,'land','랜드 프로텍터');
    if(typeof DB!=='undefined'){
      const song=playingSong(p,DB);
      if(song) add(se,DB.skills[song].buffKey,song);
    }
  }
  for(const m of mobs||[]){
    if(m.currentHp<=0||(m.distance||1)>radius) continue;
    for(const key of ['mobSafetyWall','mobPneuma']){
      if(mobBuff(m,key)) add(m._buffs,key,m.name+'의 '+MOB_BUFF_DEF[key][0]);
    }
    add(m.statusEffects,'iceWall','아이스 월');
    if(m.statusEffects?.quagmire) units.push({obj:m.statusEffects,key:'quagmire',label:'콰그마이어',mob:m});
  }
  return units;
}
function resolveGround(p,world,mobs,e,random=Math.random){
  const dispel=e.ground==='clear';
  if(dispel&&random()>=0.8) return {msg:'해제 실패',type:'miss'};
  const units=groundUnits(p,world,mobs,e.radius,dispel);
  for(const {obj,key,mob} of units){
    delete obj[key];
    if(mob?._origLv!=null){mob.lv=mob._origLv;delete mob._origLv;}
  }
  const labels=[...new Set(units.map(x=>x.label))];
  const cleared=labels.length?labels.join('·')+' 해제':'';
  if(dispel) return {msg:cleared||'범위 안에 해제할 지면 효과 없음',type:'system'};
  if(activeLand(world)){
    delete world.land;
    return {msg:'기존 랜드 프로텍터와 겹쳐 상쇄',type:'system'};
  }
  world.land={radius:e.radius,until:Date.now()+e.secs*1000};
  return {msg:(cleared?cleared+' · ':'')+e.radius+'칸 이내 지면 마법 차단 · '+e.secs+'초',type:'system'};
}
function playerGround(p,lv,dispel){
  const world=ensureCombatWorld();
  const e=dispel?{ground:'clear',radius:1}:{ground:'land',radius:3+Math.floor((lv-1)/2),secs:120+45*lv};
  const result=resolveGround(p,world,G.battles,e);
  result.msg=(dispel?'🪄 [간반테인] ':'🌐 [랜드 프로텍터 Lv.'+lv+'] ')+result.msg;
  return result;
}
// 공격 마법(pre-re): pct = 1타 배율 %, hits = 모두 맞았을 때의 타수, rolls = 상태이상을 굴리는 횟수(운석·번개 줄기 수).
// 마법 방어는 타격마다 뺀다. split: 대상 수로 나눈다. area: 노린 적 둘레 칸 수. all: 전투 중인 모두. 기준표: reference의 magic-skill.json
const byLv=(list,lv)=>list[Math.min(lv,list.length)-1];
const METEORS=[2,3,3,4,4,5,5,6,6,7];
const GUST_HITS=10;
const holyPrey=m=>mobElem(m)==='불사속성'||m.race==='악마';
const SPELLS={
  '네이팜 비트':{elem:'염속성',pct:lv=>70+10*lv,hits:()=>1,area:1,split:true},
  '소울 스트라이크':{elem:'염속성',pct:(lv,m)=>100+(mobElem(m)==='불사속성'?5*lv:0),hits:lv=>Math.floor((lv+1)/2)},
  '화이어 볼트':{elem:'화속성',pct:()=>100,hits:lv=>lv},
  '콜드 볼트':{elem:'수속성',pct:()=>100,hits:lv=>lv},
  '라이트닝 볼트':{elem:'풍속성',pct:()=>100,hits:lv=>lv},
  '화이어 볼':{elem:'화속성',pct:lv=>70+10*lv,hits:()=>1,area:2,edge:75},
  '프로스트 다이버':{elem:'수속성',pct:lv=>100+10*lv,hits:()=>1},
  '썬더 스톰':{elem:'풍속성',pct:()=>80,hits:lv=>lv,all:true},
  '어스 스파이크':{elem:'지속성',pct:()=>100,hits:lv=>lv},
  '헤븐즈 드라이브':{elem:'지속성',pct:()=>100,hits:lv=>lv,all:true},
  '프로스트 노바':{elem:'수속성',pct:lv=>Math.floor((100+10*lv)*2/3),hits:()=>1,all:true,skipFrozen:true},
  '워터 볼':{elem:'수속성',pct:()=>100,hits:lv=>2*lv}, // 원작은 물 위에서만 쓴다. 물 지형이 없어 게임 값을 둔다
  '사이트래셔':{elem:'화속성',pct:lv=>100+20*lv,hits:()=>1,all:true},
  '유피텔 썬더':{elem:'풍속성',pct:()=>100,hits:lv=>2+lv},
  '메테오 스톰':{elem:'화속성',pct:()=>100,hits:lv=>byLv(METEORS,lv)*Math.floor((lv+1)/2),rolls:lv=>byLv(METEORS,lv),all:true},
  '스톰 가스트':{elem:'수속성',pct:lv=>100+40*lv,hits:(lv,m)=>isBossType(m)||mobElem(m)==='불사속성'?GUST_HITS:3,all:true,skipFrozen:true},
  '로드 오브 버밀리온':{elem:'풍속성',pct:lv=>80+20*lv,hits:()=>4,rolls:()=>4,all:true},
  '네이팜 발칸':{elem:'염속성',pct:()=>125,hits:lv=>lv,area:1,split:true},
  '마그누스 엑소르시스무스':{elem:'성속성',pct:()=>130,hits:lv=>lv,all:true,only:holyPrey}
};
// pre-re skill_db의 TargetHidden 중 등록된 기술. 클로킹은 범위 공격에 맞는다.
function reachesHidden(name){
  return ['헤븐즈 드라이브','콰그마이어','그라비테이션 필드','디스펠'].includes(name);
}
function areaTarget(m){
  return !m.conceal||m.conceal.skill==='클로킹';
}
function spellTargets(name,t){
  const spell=SPELLS[name];
  const list=spell.area?itemTargets(t,spell.area,t):spell.all?G.battles.filter(m=>m.currentHp>0):[t];
  return list.filter(m=>!groundBlock(name,m)&&(areaTarget(m)||reachesHidden(name))&&(!spell.only||spell.only(m))&&!(spell.skipFrozen&&mobHeldBy(m)==='freeze')); // 이미 언 적은 때리지 않는다
}
// 한 타의 피해. count: 피해를 나눠 받는 적의 수, t: 노린 적
function spellHit(name,lv,m,s,DB,count,t,rate){
  const spell=SPELLS[name];
  let pct=spell.pct(lv,m);
  if(spell.edge&&t&&Math.abs((m.distance||1)-(t.distance||1))===spell.area) pct=Math.floor(pct*spell.edge/100);
  return magicDamage(Math.floor(Math.floor(s.matk/(spell.split?count:1))*pct/100),m,s,rate==null?skillElem(DB,spell.elem,m):rate);
}
// 피해를 주고 맞은 적마다 after(적, 피해)를 부른다
// 반사 판정은 실제 주문에만 적용한다. 자동 사냥의 예상 피해 계산은 HP와 난수를 건드리지 않는다.
function castBolt(name,p,s,t,lv,DB){
  const one=magicDamage(s.matk,t,s,skillElem(DB,BOLT_ELEMENTS[name],t))*lv;
  if(reflectSpell(s,t,name,one)) return {hits:0,d:0};
  let hits=lv,d=one;
  if(p.statusEffects?.doubleCast&&Math.random()<p.statusEffects.doubleCast.rate&&!reflectSpell(s,t,name,one)){
    hits+=lv; d+=one;
  }
  t.currentHp-=d;
  return {hits,d};
}
function reflectFieldSpell(p,m,name,d,log){
  if(!mobBuff(m,'mobMirror')) return false;
  const mirror={p,notes:[],random:Math.random};
  if(!reflectSpell({mirror},m,name,d)) return false;
  log('🪞 <b>['+name+']</b> '+mirror.notes[0],'warning battle-event');
  return true;
}
function castWithMirror(skill,p,s,t,lv,random){
  const mobs=typeof G==='object'&&G.battles||[];
  if(!t?._buffs?.mobMirror&&!mobs.some(m=>m._buffs?.mobMirror))
    return skill.effect(p,s,t,lv);
  const mirror={p,random:random||Math.random,notes:[]};
  const before=mobs.map(m=>[m,m.currentHp]);
  const result=skill.effect(p,{...s,mirror},t,lv);
  if(!mirror.notes.length) return result;
  const dealt=before.reduce((sum,[m,hp])=>sum+Math.max(0,hp-m.currentHp),0);
  if(skill.usesMatk&&p.statusEffects) delete p.statusEffects.ampMagic;
  return {...result,reflected:true,boltHits:0,sum:dealt,type:'warning',
    msg:'🪞 <b>['+mirror.name+' Lv.'+lv+']</b> '+mirror.notes.join(' · ')+(dealt?' · 적에게 총 '+dealt+' 피해':' · 적 피해 없음')};
}
function reflectSpell(s,m,name,d){
  const mirror=s.mirror, buff=mirror&&d>0&&mobBuff(m,'mobMirror');
  if(!buff||mirror.random()*100>=buff.v) return false;
  const {p,notes}=mirror;
  const pct=s.itemEffects?.skill?.skillDmg?.[name]||0;
  const amount=d+Math.floor(d*pct/100);
  mirror.name=name;
  notes.push(m.name+' · 매직 미러('+buff.v+'%) 발동 → 내가 받은 피해 '+amount+(pct?' (장비 '+(pct>0?'+':'')+pct+'% · '+(d===amount?'피해 변동 없음':d+' → '+amount)+')':''));
  if(p.hp>0){
    p.hp=Math.max(0,p.hp-amount);
    if(typeof recordCombatEvent==='function') recordCombatEvent('damage_taken',{monster:m.name,amount,action:'skill',skill:'매직 미러 ('+name+')',magic:true});
  }
  return true;
}
function castSpell(name,s,t,lv,DB,after){
  const targets=spellTargets(name,t), out={targets,hits:SPELLS[name].hits(lv,t),sum:0};
  for(const m of targets){
    const d=spellHit(name,lv,m,s,DB,targets.length,t)*SPELLS[name].hits(lv,m);
    if(reflectSpell(s,m,name,d)) continue;
    m.currentHp-=d; out.sum+=d;
    if(d&&after) after(m,d);
  }
  return out;
}
// 운석이나 번개 줄기마다 따로 굴린다
function spellStatus(name,lv,m,key,opt){
  for(let n=SPELLS[name].rolls(lv);n>0;n--) if(applyMobStatus(m,key,opt)) return true;
  return false;
}
// 스톰 가스트: 세 번째 타격부터 150% 확률로 얼고, 얼면 더 맞지 않는다. 얼지 않는 적은 끝까지 맞는다
function stormGust(s,t,lv,DB,opt){
  let sum=0;
  for(const m of spellTargets('스톰 가스트',t)){
    const d=spellHit('스톰 가스트',lv,m,s,DB,1,t);
    for(let n=0;n<GUST_HITS&&d>0&&m.currentHp>0;n++){
      if(reflectSpell(s,m,'스톰 가스트',d)) continue;
      m.currentHp-=d; sum+=d; m._gust=(m._gust||0)+1;
      if(m._gust>=3&&applyMobStatus(m,'freeze',opt)){ m._gust=0; break; }
    }
  }
  return sum;
}
// 자동 사냥의 비교값: 시전과 대기를 합친 시간 동안 1초에 깎는 HP(남은 HP까지만)
function spellPace(name,lv,s,t,DB){
  const spell=SPELLS[name], targets=spellTargets(name,t);
  const hit=m=>spellHit(name,lv,m,s,DB,targets.length,t,elemRate(DB.elementMatrix,spell.elem,mobElem(m),mobElemLv(m)));
  if(BOLT_ELEMENTS[name]&&targets.length) lv=Math.max(1,Math.min(lv,Math.ceil(t.currentHp/Math.max(1,hit(t)))));
  const sum=targets.reduce((a,m)=>a+Math.min(m.currentHp,hit(m)*spell.hits(lv,m)),0);
  const time=skillTiming(name,lv,s);
  return sum/Math.max(s.aspdDelay||500,time.cast+time.delay);
}
// 등록한 다른 마법의 절반도 안 되는 속도면 지금은 쓰지 않는다(적 하나에 15초짜리 메테오를 외우지 않게)
function spellTooSlow(name,lv,others,s,t,DB){
  if(!SPELLS[name]) return false;
  const pace=spellPace(name,lv,s,t,DB);
  return !(pace>0)||others.some(([n,l])=>n!==name&&SPELLS[n]&&spellPace(n,l,s,t,DB)>pace*2);
}
const SECOND_CASTS={
  '스펠 브레이커':{cast:()=>700,delay:0},
  '네이팜 비트':{cast:()=>1000,delay:lv=>byLv([1000,1000,1000,900,900,800,800,700,600,500],lv)},
  '소울 스트라이크':{cast:()=>500,delay:lv=>byLv([1200,1000,1400,1200,1600,1400,1800,1600,2000,1800],lv)},
  '화이어 볼':{cast:lv=>lv<=5?1500:1000,delay:lv=>lv<=5?1500:1000},
  '화이어 월':{cast:lv=>2150-150*lv,delay:0,self:true},
  '프로스트 다이버':{cast:()=>800,delay:1500},
  '썬더 스톰':{cast:lv=>1000*lv,delay:2000,self:true},
  '어스 스파이크':{cast:lv=>700*lv,delay:lv=>800+200*lv},
  '헤븐즈 드라이브':{cast:lv=>1000*lv,delay:1000,self:true},
  '프로스트 노바':{cast:lv=>6000-500*Math.floor((lv-1)/2),delay:1000,self:true},
  '워터 볼':{cast:lv=>1000*lv,delay:0},
  '사이트래셔':{cast:()=>500,delay:2000,self:true},
  '메테오 스톰':{cast:()=>15000,delay:lv=>1000*byLv(METEORS,lv),self:true},
  '스톰 가스트':{cast:lv=>5000+1000*lv,delay:5000,self:true},
  '로드 오브 버밀리온':{cast:lv=>15500-500*lv,delay:5000,self:true},
  '마그누스 엑소르시스무스':{cast:()=>15000,delay:4000,self:true},
  '네이팜 발칸':{cast:()=>1000,delay:1000},
  '매직 크래셔':{cast:()=>300,delay:300},
  '쉴드 체인':{cast:()=>1000,delay:1000},
  '마법력 증폭':{cast:()=>700,delay:0,self:true,noDex:true,noItem:true},
  '수프라기움':{cast:()=>0,delay:2000,out:true},
  '더블 캐스팅':{cast:()=>2000,delay:0,self:true,noDex:true},
  '샤프 슈팅':{cast:()=>2000,delay:1500},
  '애로우 발칸':{cast:lv=>1800+lv*200,delay:lv=>lv<=5?2800:3000},
  '아숨프티오':{cast:lv=>500+500*lv,delay:lv=>1000+lv*100,self:true},
  '정신구 한꺼번에 모으기':{cast:()=>2000,delay:0,self:true},
  '소울 브레이커':{cast:()=>700,delay:lv=>800+200*lv},
  '애시드 데몬스트레이션':{cast:()=>1000,delay:1000},
  '간반테인':{cast:()=>3000,delay:5000},
  '그라비테이션 필드':{cast:()=>5000,delay:lv=>4000+1000*lv},
  '뮤지컬 스트라이크':{cast:()=>1500,delay:0},
  '화살 감아 던지기':{cast:()=>1500,delay:0},
  '애시드 테러':{cast:()=>1000,delay:0},
  '데몬스트레이션':{cast:()=>1000,delay:0},
  '스피어 마인':{cast:()=>2000,delay:500},
  '바이오 캐니벌라이즈':{cast:()=>2000,delay:500},
  '디스펠':{cast:()=>2000,delay:0},
  '리저렉션 호문클루스':{cast:()=>2000,delay:0,out:true},
  '유피텔 썬더':{cast:lv=>2000+500*lv,delay:0},
  '턴 언데드':{cast:()=>1000,delay:3000},
  '블리츠 비트':{cast:()=>1500,delay:1000},
  // self: 자신에게 쓰는 스킬이라 노리던 적이 쓰러져도 이어진다. defCut: 시전하는 동안 장비 방어력 감소율
  '썰렁한 농담':{cast:()=>0,delay:4000},
  '비명지르기':{cast:()=>0,delay:4000},
  '그랜드 크로스':{cast:()=>3000,delay:1500,self:true,defCut:33},
  '베넘 스플래셔':{cast:()=>1000,delay:0,wait:lv=>7000+500*lv},
  // out: 전투 밖에서도 쓴다
  '세이프티 월':{cast:lv=>byLv([4000,3500,3500,2500,2000,1500,1000,1000,1000,1000],lv),delay:0,self:true,out:true},
  '스톤 커스':{cast:()=>1000,delay:0},
  '콰그마이어':{cast:()=>0,delay:1000},
  '안젤루스':{cast:()=>500,delay:3500,self:true,out:true},
  '마니피캇':{cast:()=>4000,delay:2000,self:true,out:true},
  '볼링 배쉬':{cast:()=>700,delay:0},
  '소닉 블로우':{cast:()=>0,delay:2000},
  '아수라 패황권':{cast:lv=>byLv([4000,3500,3000,2500,2000],lv),delay:lv=>byLv([3000,2500,2000,1500,1000],lv)},
  '매그넘 브레이크':{cast:()=>0,delay:2000},
  '프로보크':{cast:()=>0,delay:0,wait:()=>1000},
  '인듀어':{cast:()=>0,delay:0,out:true,wait:()=>10000},
  '쉴드 부메랑':{cast:()=>0,delay:700},
  '헌신':{cast:()=>3000,delay:0,self:true,out:true},
  '디펜더':{cast:()=>0,delay:800,out:true},
  '오토 스펠':{cast:()=>3000,delay:0,self:true,out:true},
  '랜드 프로텍터':{cast:()=>5000,delay:0,self:true,out:true},
  '타로카드 운명의 수레바퀴':{cast:()=>1000,delay:3000},
  '힐':{cast:()=>0,delay:1000,out:true},
  '민첩성 증가':{cast:()=>1000,delay:1000,self:true,out:true},
  '기리에 엘레이손':{cast:()=>2000,delay:2000,self:true,out:true},
  '축기':{cast:()=>1000,delay:0,self:true,out:true},
  '흡기':{cast:()=>2000,delay:0,self:true,out:true},
  '스틸 코인':{cast:()=>0,delay:500},
  '백 스탭':{cast:()=>0,delay:500},
  '풀 스트립':{cast:()=>0,delay:1000},
  '창 부메랑':{cast:()=>0,delay:1000},
  '브랜디쉬 스피어':{cast:()=>700,delay:0},
  '차지 어택':{cast:()=>500,delay:0},
  '신의 뜻':{cast:()=>3000,delay:0,self:true,out:true},
  '에너지 코트':{cast:()=>5000,delay:0,self:true,out:true},
  '프레임 런쳐':{cast:()=>3000,delay:0,self:true,out:true},
  '프로스트 웨폰':{cast:()=>3000,delay:0,self:true,out:true},
  '라이트닝 로더':{cast:()=>3000,delay:0,self:true,out:true},
  '사이즈믹 웨폰':{cast:()=>3000,delay:0,self:true,out:true},
  '볼케이노':{cast:()=>5000,delay:0,self:true,out:true},
  '델쥬르':{cast:()=>5000,delay:0,self:true,out:true},
  '바이어런스 게일':{cast:()=>5000,delay:0,self:true,out:true},
  '아쿠아 베네딕타':{cast:()=>1000,delay:500,self:true,out:true},
  '큐어':{cast:()=>0,delay:1000,out:true},
  '민첩성 감소':{cast:()=>1000,delay:1000},
  '시그넘 크루시스':{cast:()=>500,delay:2000,self:true},
  '리커버리':{cast:()=>0,delay:2000,out:true},
  '임포시티오 마누스':{cast:()=>0,delay:3000,out:true},
  '아스페르시오':{cast:()=>0,delay:2000,out:true},
  '생츄어리':{cast:()=>5000,delay:0,self:true,out:true},
  '글로리아':{cast:()=>0,delay:2000,out:true},
  '렉스 디비나':{cast:()=>0,delay:3000},
  '렉스 에테르나':{cast:()=>0,delay:3000},
  '세이프티 월 (프리스트)':{cast:lv=>byLv([4000,3500,3500,2500,2000,1500,1000,1000,1000,1000],lv),delay:0,self:true,out:true},
  '침투경':{cast:()=>1000,delay:500},
  '탄지신통':{cast:()=>1000,delay:500},
  '금강불괴':{cast:()=>5000,delay:0,self:true,out:true},
  '발경':{cast:()=>0,delay:2000},
  '차지 애로우':{cast:()=>1500,delay:0},
  '팽 보이스':{cast:()=>1000,delay:2000},
  '매혹의 윙크':{cast:()=>1000,delay:2000},
  '돌 줍기':{cast:()=>500,delay:0,self:true,out:true},
  '스트립 헬름':{cast:()=>1000,delay:1000},
  '무기 수리':{cast:()=>7500,delay:0,self:true,out:true},
  '탐욕':{cast:()=>0,delay:1000,out:true},
  '포션 피쳐':{cast:()=>0,delay:500,out:true},
  '케미컬 프로텍션 헬름':{cast:()=>2000,delay:0,self:true,out:true},
  '케미컬 프로텍션 쉴드':{cast:()=>2000,delay:0,self:true,out:true},
  '케미컬 프로텍션 아머':{cast:()=>2000,delay:0,self:true,out:true},
  '케미컬 프로텍션 웨폰':{cast:()=>2000,delay:0,self:true,out:true}
};
function castingStats(s,cast){
  const cut=cast&&SECOND_CASTS[cast.name]?.defCut;
  return cut?{...s,hardDef:s.hardDef-Math.trunc(s.hardDef*cut/100)}:s;
}
// 상황에 따라 달라지는 기본 시전(pre-re unit.cpp). t: 노린 적
function baseCast(name,cast,lv,s,t){
  if(name==='탄지신통') return cast*(1+Math.min(lv,s.castParts?.spheres||0));
  if(name==='차지 어택') return cast*(1+Math.min(2,Math.trunc(((t?.distance||1)-1)/3)));
  if(name==='아수라 패황권'&&t&&monkFollowUp(G.combatWorld,t)===name) return 0; // 맹룡과강에서 이어 쓰면 시전이 없다
  return cast;
}
function skillTiming(name,lv,s,t){
  const spell=SECOND_CASTS[name];
  if(!spell&&!BOLT_ELEMENTS[name]) return null;
  const cast=baseCast(name,spell?spell.cast(lv):700*lv,lv,s,t);
  const delay=spell?(typeof spell.delay==='function'?spell.delay(lv):spell.delay):800+200*lv;
  return {
    cast:Math.round(cast*(spell?.noDex?fixedCastRate(spell,name,s):1-skillCastReduction(s,name))*(1+(s.slowCast||0)/100)),
    delay:Math.max(0,Math.round(delay*(1-skillDelayCut(s,name)))),
    ...(spell?.wait&&{wait:spell.wait(lv)})
  };
}
// 스킬 창에 보이는 지금 능력치의 시전과 대기
function skillTimingText(name,lv,s){
  const t=skillTiming(name,lv,s);
  if(!t) return '';
  const sec=ms=>Math.round(ms/100)/10+'초';
  return [t.cast&&'시전 '+sec(t.cast),t.delay&&'대기 '+sec(t.delay),t.wait&&'재사용 '+sec(t.wait)].filter(Boolean).join(' · ');
}
// 물리 공격 스킬의 평타 대비 %(skill-ratio.json과 같다). all: 적 전체, elem: 무기 속성 대신 쓰는 속성.
// 자동 사냥이 시전·대기가 있는 스킬을 쓸 만한지 비교할 때만 쓴다
const STRIKES={
  '배쉬':{pct:lv=>100+30*lv},
  '볼링 배쉬':{pct:lv=>100+40*lv,all:true},
  '매그넘 브레이크':{pct:(lv,m)=>100+((m.distance||1)>1?10:20)*lv,all:true,elem:'화속성'},
  '소닉 블로우':{pct:lv=>300+50*lv},
  '홀리 크로스':{pct:lv=>100+35*lv,elem:'성속성'},
  '쉴드 차지':{pct:lv=>100+20*lv},
  '더블 스트레이핑':{pct:lv=>180+20*lv},
  '애로우 샤워':{pct:lv=>75+5*lv,all:true},
  '매머나이트':{pct:lv=>100+50*lv},
  '카트 레볼루션':{pct:()=>150,all:true},
  '피어스':{pct:(lv,m)=>(100+10*lv)*({'소형':1,'대형':3}[m.size]||2)},
  '스피어 스텝':{pct:lv=>100+20*lv},
  '창 부메랑':{pct:lv=>100+50*lv},
  '브랜디쉬 스피어':{pct:(lv,m)=>brandishRatio(lv,m.distance),all:true},
  '차지 어택':{pct:(lv,m)=>100+100*Math.min(4,Math.max(0,Math.floor(((m.distance||1)-1)/3)))},
  '차지 애로우':{pct:()=>150},
  '팬타즈믹 애로우':{pct:()=>150},
  '뮤지컬 스트라이크':{pct:lv=>60+40*lv},
  '화살 감아 던지기':{pct:lv=>60+40*lv},
  // 기 구체를 쓰는 공격은 다시 모으는 시간까지 센다. 침투경은 적의 방어력이 높을수록 세다
  '침투경':{pct:(lv,m)=>(100+75*lv)*((m.def||0)+(m.softDef||0))/50,orbs:()=>1,elem:'무속성'},
  '탄지신통':{pct:(lv,m,n)=>(100+50*lv)*n,orbs:(lv,have)=>Math.max(1,Math.min(lv,have))}
};
// 공격 한 번에 드는 행동 수(시전·대기 포함) 동안 행동마다 깎는 HP. 대기하는 동안에는 평타를 친다
function strikePace(name,lv,hit,p,s,t,DB){
  const k=STRIKES[name], aspd=s.aspdDelay||500, time=skillTiming(name,lv,s,t)||{cast:0,delay:0};
  const orbs=k.orbs?k.orbs(lv,p.statusEffects?.spiritSphere||0):0;
  const free=Math.max(0,Math.ceil(time.delay/aspd)-1), gather=orbs*(1+Math.ceil((skillTiming('축기',1,s)?.cast||0)/aspd));
  const own=elemRate(DB.elementMatrix,p.weaponElement||'무속성',mobElem(t),mobElemLv(t))||1;
  let sum=0;
  for(const m of k.all?G.battles:[t]) if(m.currentHp>0&&areaTarget(m)){
    const rate=k.elem?elemRate(DB.elementMatrix,k.elem,mobElem(m),mobElemLv(m))/own:1;
    sum+=Math.min(m.currentHp,hit*rate*k.pct(lv,m,orbs)/100);
  }
  return (sum+Math.min(t.currentHp,hit)*free)/(1+Math.ceil(time.cast/aspd)+gather+free);
}
// 시전이나 대기가 있는 물리 스킬이 평타나 등록한 다른 공격보다 느리면 지금은 쓰지 않는다
function strikeTooSlow(name,lv,others,p,s,t,DB){
  const time=STRIKES[name]&&skillTiming(name,lv,s,t);
  if(!time||!(time.cast||time.delay)) return false;
  const zero=t._elemZero, hit=normalWeaponDamage(p,s,t,p.statusEffects||{},DB,false,()=>0.5).tot;
  t._elemZero=zero;
  if(!(hit>0)) return false;
  const pace=strikePace(name,lv,hit,p,s,t,DB);
  return pace<Math.min(t.currentHp,hit)||others.some(([n,l])=>n!==name&&STRIKES[n]&&strikePace(n,l,hit,p,s,t,DB)>pace*1.1);
}
// 불사속성에게 힐을 쓸 때보다 빠른 공격 마법이 있는가
function healTooSlow(lv,others,p,s,t,DB){
  const pace=Math.min(t.currentHp,healAmount(p,s,lv,false)/2*elemRate(DB.elementMatrix,'성속성',mobElem(t),mobElemLv(t)))/Math.max(s.aspdDelay||500,skillTiming('힐',lv,s).delay);
  return others.some(([n,l])=>SPELLS[n]&&spellPace(n,l,s,t,DB)>pace);
}
// pct: 기본 명중률에 곱하는 보너스(스킬·무기 연구). 원작처럼 상한을 적용하기 전에 얹는다
function physicalHitRate(hit,flee,...pct) {
  return Math.max(5,Math.min(100,pct.reduce((rate,v)=>rate+Math.trunc(rate*(v||0)/100),80+(hit||0)-(flee||0))));
}
// 세 번째 적부터 기본·장비 회피만 10%씩 감소. 직접 더하는 스킬은 보호한다.
// pre-re skill_db CastCancel:false 중 시전 시간이 있는 등록 스킬
const CAST_THROUGH_HIT=new Set(['볼링 배쉬','브랜디쉬 스피어','차지 애로우','그랜드 크로스','축기','침투경','탄지신통','금강불괴','스트립 헬름']);
function castGuard(s,name){
  if(CAST_THROUGH_HIT.has(name)) return '스킬 자체 보호';
  if(!s.itemEffects?.combat?.noCastCancel) return '';
  return s.itemEffects.ledger?.find(x=>x.active&&x.key==='noCastCancel')?.source||'장비';
}
function playerHitMotion(world,p,s,m,log,record){
  const c=world.cast;
  if(c){
    const guard=castGuard(s,c.name);
    if(!guard){
      world.cast=null;
      record('cast_interrupted',{skill:c.name,monster:m.name,sp:0});
      log('💥 <b>['+c.name+']</b> '+m.name+' 피격으로 시전 중단 · SP 소모 없음','system battle-event');
    }else if(!c.guardShown){
      c.guardShown=true;
      log('🛡️ ['+guard+'] 피격에도 '+c.name+' 시전 유지','combat battle-event lg-detail');
    }
  }
  if(s.itemEffects?.combat?.noWalkDelay) return;
  const endure=p.statusEffects?.endure;
  if(endure){
    endure.count=(endure.count??7)-1;
    if(!endure.count){
      delete p.statusEffects.endure;
      log('🔷 [인듀어] 7회 피격으로 경직 방지 종료','system battle-event');
    }
    return;
  }
  // 피격 경직은 이동에만 적용. 다음 피격은 남은 경직을 갱신한다.
  world.walkDelay=Math.max(400,Math.min(800,800-4*(s.agi||0)));
}
function weaponReach(p,eye=p.skills?.['독수리의 눈']||0){
  if(p.weaponType==='활') return (p.equip?.['무기']?.startsWith('리피팅 크로스 보우')?9:5)+eye;
  return p.weaponType==='창'?3:1;
}
function arrowReach(name,eye=0){
  if(name==='블리츠 비트') return 5+eye;
  if(name==='샤프 슈팅'||name==='애로우 리펠') return 9;
  return 9+eye;
}
// 한 축의 교전 거리. 고른 적에게 접근하며 실제로 걷는 동안은 공격하지 않는다.
function approachFoe(world,m,reach,ms,freeLv=0){
  const old=m.distance||1;
  if(old<=reach) return false;
  const step=freeLv?Math.floor(150*(175-5*freeLv)/100):150;
  const credit=world.walkTarget===m.entityId?world.walkMs||0:0;
  const elapsed=credit+Math.max(0,ms-(world.walkDelay||0));
  world.walkTarget=m.entityId;
  m.distance=Math.max(reach,old-Math.floor(elapsed/step));
  world.walkMs=m.distance===reach?0:elapsed%step;
  return true;
}
function freeCastAttack(c,lv,ms){
  // pre-re status.cpp의 공격 간격 보정. 시전 시계는 평타와 따로 흐른다.
  const interval=ms+Math.floor((2000-ms)*(50-5*lv)/100);
  c.attackMs=(c.attackMs||0)+ms;
  if(c.attackMs<interval) return false;
  c.attackMs-=interval;
  return true;
}
function monsterInRange(m){
  return (m.distance||1)<=Math.max(1,m.range||1);
}
// 밀쳐낸 칸 수(0 = 밀리지 않음). 보스형과 움직이지 못하는 적은 밀리지 않는다
function knockBack(m,cells){
  if(!(m.currentHp>0)||isBossType(m)||!mobCanApproach(m)||!evaluateMonsterAi(m).canMove) return 0;
  m.distance=(m.distance||1)+cells;
  m.walkElapsed=0;
  return cells;
}
// 리플렉트 쉴드: 방패를 들고 근거리 물리 피해(평타·스킬)를 받으면 10+3×레벨 %를 되돌린다. 마법과 원거리는 제외
function reflectShieldBack(p,m,damage,log,ranged){
  const rs=p.statusEffects?.reflectShield;
  if(!rs||!p.equip?.['방패']||!(damage>0)||ranged||(m.range||1)>3) return 0;
  const back=Math.max(1,Math.floor(damage*(rs.rate||0)));
  m.currentHp-=back; log('🔄 <b>[리플렉트 쉴드]</b> '+back+' 반사!','dmg-dealt');
  return back;
}
// 오토 가드 레벨별 방어 확률(%). 원작 status.cpp: 레벨마다 5·5·4·4·3·3·2·2·1·1씩 쌓인다
const AUTO_GUARD_PCT=[5,10,14,18,21,24,26,28,29,30];
// 오토 가드로 막았는가(평타와 물리 스킬. 마법은 못 막는다). 슈링크 중이면 막을 때 5×오토 가드 레벨 % 확률로 2칸 밀쳐낸다
function autoGuardBlocks(p,m,log){
  const guard=p.statusEffects?.autoGuard;
  if(!guard||!p.equip?.['방패']||Math.random()>=(guard.rate||0)) return false;
  const lv=guard.lv||AUTO_GUARD_PCT.filter(v=>v<=Math.round((guard.rate||0)*100)).length; // 에디터로 넣은 값에는 레벨이 없다
  const push=p.statusEffects.shrink&&Math.random()*100<5*lv?knockBack(m,2):0;
  log('🛡️ <b>[오토 가드]</b> 공격 차단!'+(push?' <b>[슈링크]</b> '+m.name+' '+push+'칸 밀어냄':''),'system');
  return true;
}
function monsterAlert(m,ai){
  if(m._escape||m._lostHp!=null&&!m.provoked&&m.currentHp>=m._lostHp) return false;
  if(ai.passive&&m._dropTargetHp!=null&&!m.provoked&&m.currentHp>=m._dropTargetHp) return false;
  if(m._emotionMode!=null){
    if(m._emotionMode&4) return true;
    if(m._dropTargetHp!=null&&!m.provoked&&m.currentHp>=m._dropTargetHp) return false;
  }
  return !ai.passive || m.provoked || m.isSlave || isBossType(m) || m.currentHp<(m.maxHp||m.hp||0);
}
function counterattackCount(mobs){
  return mobs.filter(m=>{
    if(!(m.currentHp>0)||!monsterInRange(m)||mobHeldBy(m)||m.statusEffects?.stoneWait>0) return false;
    const ai=evaluateMonsterAi(m);
    return ai.canCounterattack&&monsterAlert(m,ai);
  }).length;
}
// 호문쿨루스를 노리는 적은 주인을 에워싸지 않는다
function mobsOnPlayer(p,mobs){ return typeof homunLooksAt==='function'?mobs.filter(m=>!homunLooksAt(p,m)):mobs; }
// 사거리까지 이동한 시간을 빼고 남은 시간만 공격 시계에 넘긴다.
function monsterChaseTime(m,elapsed,act,write){
  if(!(act?.hit.get(m)>0)) return elapsed;
  const endure=m.inflict?.find(e=>e.buff==='mobEndure');
  if(!endure) return elapsed;
  if(!mobBuff(m,'mobEndure')) return Math.max(0,elapsed-endure.motion);
  write('💪 ['+m.name+'의 인듀어] 피격 경직 무시 · 추격 계속','combat battle-event lg-detail');
  return elapsed;
}
function monsterStepMs(m,ai){
  const joint=mobJoint(m);
  const slow=_mobHas(m,'curse')?4:1+Math.max((joint&JOINT.ankle?0.5:0)+(joint&JOINT.knee?0.3:0),_mobHas(m,'slowed')?0.5:_mobHas(m,'decAgi')?0.25:0,playerSong('dontForget')?.slow||0); // 민첩성 감소, 그림투스, 나를 잊지 말아요는 겹치지 않고 큰 것만
  return Math.round((ai.walkMs||1000)*slow*(mobBuff(m,'mobAgile')?0.5:mobBuff(m,'mobIncAgi')?0.75:1));
}
// 도주는 교전을 지우지 않는다. 추격과 같은 속도로 걷고 새로 공격받을 때까지 대상을 놓는다.
function escapeMonster(m,ai,s,world,write,skill){
  if(skill){
    m._escape={left:skill.escape,ms:0};
    m._lostHp=m.currentHp;
    m.provoked=false;
    m.attackMs=m.walkElapsed=0;
  }
  const run=m._escape, old=m.distance||1, reach=s.attackRange||1;
  const stopped=!ai.canMove||!mobCanApproach(m)||mobHeldBy(m)||m.statusEffects?.stoneWait;
  const step=monsterStepMs(m,ai);
  run.ms+=s.aspdDelay;
  const moved=stopped?0:Math.min(run.left,Math.floor(run.ms/step));
  run.left-=moved;
  run.ms-=moved*step;
  m.distance=old+moved;
  if(moved&&mobBuff(m,'mobSafetyWall')) delete m._buffs.mobSafetyWall;
  if(stopped||!run.left) delete m._escape;
  m.aiState=m._escape?'escape':'idle';
  if(world.entities[m.entityId]) world.entities[m.entityId].state=m.aiState;
  const state=stopped?'도주 중단':m._escape?'도주 중':'도주 완료';
  const note=m.distance>reach?'사거리 밖':'사거리 안';
  const distance=moved?'거리 '+old+' → '+m.distance+'칸':(stopped?'이동 제한 · ':'')+'거리 '+old+'칸 유지';
  write('💨 <b>['+m.name+' '+state+']</b> '+distance+' · 평타 '+note+' ('+reach+'칸)', 'warning battle-event');
  recordCombatEvent('monster_escape',{entityId:m.entityId,monster:m.name,from:old,to:m.distance,remaining:stopped?0:run.left,stopped:!!stopped});
}
function monsterAttackTime(m,ai,elapsed){
  if(monsterInRange(m)) return elapsed;
  if(!ai.canMove||!mobCanApproach(m)) return 0;
  const step=monsterStepMs(m,ai);
  const total=(m.walkElapsed||0)+elapsed;
  const cells=Math.min(m.distance-Math.max(1,m.range||1),Math.floor(total/step));
  const edge=typeof G==='object'&&G.combatWorld?.trap&&G.battles.includes(m)?G.combatWorld.trap.cell+1:0;
  if(edge&&m.distance>edge&&m.distance-cells<=edge){ // 함정까지 걸은 뒤 밟고, 남은 시간은 이어서 걷는다
    m.walkElapsed=total-(m.distance-edge)*step;
    m.distance=edge;
    springTrap(m);
    return m.currentHp>0&&!mobHeldBy(m)?monsterAttackTime(m,ai,0):0;
  }
  if(cells>0&&mobBuff(m,'mobSafetyWall')) delete m._buffs.mobSafetyWall;
  m.distance-=cells;
  m.walkElapsed=total-cells*step;
  if(!monsterInRange(m)) return 0;
  const remaining=m.walkElapsed;
  m.walkElapsed=0;
  return remaining;
}
function combatFlee(s,count){
  const extra=Math.max(0,count-2);
  if(!extra) return s.flee;
  if(extra>=10) return 0;
  const skill=Math.min(s.flee,s.skillFlee||0);
  return skill+Math.floor((s.flee-skill)*(10-extra)/10);
}
function weaponRates(s,t){
  const held=mobHeldBy(t);
  const crit=Math.min(100,Math.max(0,s.crit+getCardCritBonus(t,s)-Math.floor((t.luk||0)/5))*(held==='sleep'?2:1));
  const base=physicalHitRate(s.hit,mobFlee(t),s.researchHitPct);
  const perfect=Math.min(100,s.itemEffects?.combat?.perfectHitPct||0);
  const hit=held?100:base+(100-base)*perfect/100;
  const double=s.daggerDoubleLv?s.doubleAtkRate/100:0;
  const boosted=physicalHitRate(s.hit+(s.daggerDoubleLv||0),mobFlee(t),s.researchHitPct);
  const doubleHit=held?100:boosted+(100-boosted)*perfect/100;
  let hitChance=double*doubleHit+(1-double)*(crit+(100-crit)*hit/100);
  const guard=mobBuff(t,'mobGuard');
  if(guard) hitChance*=1-guard.v/100;
  return {crit,hit,double,doubleHit,hitChance,chance:Math.floor(hitChance),...(guard&&{guard:guard.v})};
}
function rollWeaponHit(rates){
  if(rates.guard&&Math.random()*100<rates.guard) return 'miss'; // 몬스터의 오토 가드
  // 단검 더블 어택은 치명타보다 먼저 굴리고 두 타에 한 번만 명중 판정한다.
  if(rates.double&&Math.random()<rates.double) return Math.random()*100<rates.doubleHit?'double':'miss';
  if(Math.random()*100<rates.crit) return 'crit';
  return Math.random()*100<rates.hit?'hit':'miss';
}

function bowSkillBlock(skill,s){
  if(!skill.bowShot) return '';
  if(!s.usesArrow) return '활을 장착하세요.';
  if(!skill.freeShot&&!s.arrowName) return '화살이 없습니다. 도구점에서 구입하세요.';
  return '';
}
function removableBuffs(t){
  // 파워 업·속성 변화는 풀리지 않는다(원작 NoDispell)
  return Object.keys(t?.statusEffects||{}).filter(key=>key!=='quagmire'&&key!=='stoneWait'&&!MOB_STATUS_DEF[key]).concat(mobBuffKeys(t).filter(k=>!['mobPower','mobElement','mobPneuma'].includes(k)));
}
function monkFollowUp(world,t){
  const chain=world?.chain;
  return chain&&chain.id===t?.entityId&&world.tick<=chain.until?chain.next:null;
}
function advanceMonkChain(world,t,name,landed){
  if(!world) return;
  const next={'육합권':'연환전신장','연환전신장':'맹룡과강','맹룡과강':'아수라 패황권'}[name];
  world.chain=next&&landed&&t?.currentHp>0?{next,id:t.entityId,until:world.tick+1}:null;
}
function acidTargetVit(t){
  return Math.max(0,Math.floor((t.vit||0)*(_mobHas(t,'fullStrip')?0.6:1)));
}
// 숨은 채 쓰는 공격. 핫바에 있고 지금 쓸 수 있는 것을 고른다(reserve: 하이딩에 먼저 들 SP)
const HIDDEN_STRIKES=['백 스탭','기습','그림투스'];
function hiddenStrike(p,s,t,reserve){
  const eff=getEffectiveSkills(p,s), bar=Object.values(p.hotbar||{});
  const order=itemTargets(t,1).length>2?['기습',...HIDDEN_STRIKES]:HIDDEN_STRIKES; // 적이 셋 이상 붙으면 광역인 기습이 낫다
  return order.find(n=>{
    const lv=eff[n], sk=DB.skills[n];
    return lv&&p.skillToggles?.[n]!==false&&bar.some(slot=>slot?.type==='skill'&&slot.name===n)&&!skillWait(n)
      &&(!sk.weaponOnly||p.weaponType===sk.weaponOnly)&&p.sp>=reserve+skillSpCost(sk,lv,s)
      &&(n==='백 스탭'?!detectsHidden(t):n==='기습'?itemTargets(t,1).length>0:(t.distance||1)<=lv+2);
  })||'';
}
function rodDuration(lv){ return 200*(1+lv); }
function incomingSpell(m){
  const c=m?._cast;
  return m?.currentHp>0&&c?.left>0&&c.e.kind==='magic'&&!(c.e.cut&&m.currentHp<c.hp)&&
    !mobHeldBy(m)&&mobCanCast(m)&&!m.statusEffects?.stoneWait?c:null;
}
function breakerTarget(mobs,preferred,ms){
  const ready=m=>incomingSpell(m)?.left>ms;
  return ready(preferred)?preferred:mobs.find(ready);
}
function absorbSpell(p,world,m,e,elapsed,log){
  const rod=world?.magicRod;
  if(!rod||!e.singleMagic||e.kind!=='magic'||elapsed>rod.left) return false;
  const gain=Math.min(Math.max(0,p.maxSp-p.sp),Math.floor((e.spellSp||0)*rod.lv/5));
  p.sp+=gain;
  rod.absorbed++;
  log(`🔵 <b>[매직 로드]</b> ${m.name}의 ${e.skill} 흡수 · 피해 0 · SP +${gain}`,'heal battle-event lg-detail');
  return true;
}
function breakSpell(p,t,lv){
  const c=incomingSpell(t);
  if(!c) return {msg:'차단할 주문이 없습니다.',type:'warning'};
  const label=`[스펠 브레이커 Lv.${lv}] ${t.name}의 ${c.e.skill}`;
  if(isBossType(t)&&Math.random()>=0.1) return {msg:label+' · 차단 실패 (보스 저항)',type:'miss'};
  delete t._cast;
  (t._skillCd??={})[c.e.skill]=(t._clock||0)+(c.e.delay||0)*1000;
  const gain=Math.min(Math.max(0,p.maxSp-p.sp),Math.floor((c.e.spellSp||0)*(lv-1)/4));
  p.sp+=gain;
  let msg=label+' 차단 · SP +'+gain;
  if(lv===5){
    const hp=t.maxHp||t.hp;
    const damage=Math.min(t.currentHp,Math.floor(hp/50));
    const heal=Math.min(Math.max(0,p.maxHp-p.hp),Math.floor(hp/100));
    t.currentHp-=damage; p.hp+=heal;
    msg+=` · ${damage} 피해 · HP +${heal}`;
  }
  return {msg,type:'combat',interrupted:true};
}
// ── 하이딩 · 클로킹(pre-re): 보스형과 곤충 · 악마형은 숨은 모습을 알아챈다. 맞거나 공격하면 드러난다 ──
function detectsHidden(m){ return isBossType(m)||['곤충','악마'].includes(m.race); }
function isHidden(p){ return !!(p.statusEffects?.hiding||p.statusEffects?.cloaking); }
function hiddenFrom(p,m){ return isHidden(p)&&!detectsHidden(m); }
function revealPlayer(p){ if(p.statusEffects){ delete p.statusEffects.hiding; delete p.statusEffects.cloaking; } }
// 숨은 채 쓸 수 있는 것은 숨은 공격과 숨기 자신뿐이다. 클로킹은 공격이 아닌 버프로는 풀리지 않는다
function revealBySkill(p,name,skill){
  if(name==='하이딩'||name==='클로킹'||HIDDEN_STRIKES.includes(name)||!isHidden(p)) return;
  if(p.statusEffects.hiding||skill.type==='액티브') revealPlayer(p);
}
// 새 적을 만나러 걸었다: 하이딩은 터널 드라이브, 클로킹은 Lv.3이 있어야 숨은 채 걷는다
function walkHidden(p){
  const se=p.statusEffects||{};
  if(se.hiding&&!p.skills?.['터널 드라이브']) delete se.hiding;
  if(se.cloaking&&se.cloaking.lv<3) delete se.cloaking;
}
const CLOAK_MS=[500,1000,2000,3000,4000,5000,6000,7000,8000,9000]; // SP 1이 드는 간격
function tickHidden(p,log){
  const se=p.statusEffects||{}, h=se.hiding, c=se.cloaking; let cost=0;
  if(h){ h.sec=(h.sec||0)+1; if(h.sec%(h.lv+3)===0) cost=1; }
  else if(c){ c.ms=(c.ms||0)+1000; const gap=byLv(CLOAK_MS,c.lv); cost=Math.floor(c.ms/gap); c.ms%=gap; }
  if(!cost) return;
  if(p.sp<cost){ p.sp=0; revealPlayer(p); log('🌑 SP가 모자라 모습이 드러났습니다.','system battle-event'); }
  else p.sp-=cost;
}
// 숨는다. 이어서 쓸 공격이 없으면 알아채지 못하는 적을 모두 따돌린다. 다시 쓰면 SP 없이 풀린다
function hide(name,p,s,t,lv){
  const se=p.statusEffects||(p.statusEffects={}), key=name==='하이딩'?'hiding':'cloaking', icon=key==='hiding'?'🌑':'👥';
  if(se[key]){
    delete se[key]; p.sp=Math.min(p.maxSp,p.sp+skillSpCost(DB.skills[name],lv,s));
    return {msg:`${icon} <b>[${name}]</b> 숨기를 풀고 모습을 드러냈습니다.`,type:'system'};
  }
  revealPlayer(p);
  se[key]=key==='hiding'?{turns:30*lv,lv}:{lv};
  const strike=t?hiddenStrike(p,s,t,0):'';
  if(strike&&(key==='hiding'||strike==='백 스탭')) return {msg:`${icon} ${name} · 다음 행동에 ${strike}${josa(strike,'을를')} 쓸 수 있습니다.`,type:'combat'};
  const before=G.battles.length;
  G.battles=G.battles.filter(detectsHidden);
  const lost=before-G.battles.length;
  return {msg:`${icon} <b>[${name} Lv.${lv}]</b> ${G.battles.length?G.battles[0].name+josa(G.battles[0].name,'이가')+' 숨은 모습을 알아챕니다.':lost?'모습을 숨겨 적을 따돌렸습니다.':'모습을 숨겼습니다.'}`,type:'system'};
}
// 백 스탭: 싸우는 적은 나를 보고 있다. 나를 못 보거나, 돌아설 수 없거나, 다른 상대를 보는 적의 뒤로만 돌아갈 수 있다
function behindFoe(p,t){
  return hiddenFrom(p,t)||!!mobHeldBy(t)||!monsterAlert(t,evaluateMonsterAi(t))||(typeof homunFaces==='function'&&homunFaces(p,t));
}
// ── 오토 카운터(pre-re): 짧은 반격 태세. at은 이번 차례가 시작된 뒤 적의 공격이 닿기까지의 ms ──
function setStance(name,lv,ms,t){ if(G.combatWorld) G.combatWorld.stance={name,lv,left:ms,id:t.entityId}; }
function tickStance(world,elapsed,log){
  if(!world.stance||(world.stance.left-=elapsed)>0) return;
  log(`[${world.stance.name}] 태세가 끝났습니다.`,'system combat lg-detail');
  delete world.stance;
}
function counterReach(p){ return (p.weaponType==='창'?3:1)+1; }
function counterReady(world,p,m,at){
  return world?.stance?.name==='오토 카운터'&&m.entityId===world.stance.id&&at<=world.stance.left&&(m.distance||1)<=counterReach(p)&&!playerHeldBy(p);
}
// 평타를 막고 방어력을 무시하는 크리티컬로 한 번 되받아친다
function counterStrike(world,p,s,m,DB,log){
  const lv=world.stance.lv, before=m.currentHp;
  delete world.stance;
  const d=normalWeaponDamage(p,s,m,p.statusEffects||{},DB,true,Math.random).tot;
  m.currentHp-=d;
  log(`⚔️ <b>[오토 카운터 Lv.${lv}]</b> ${m.name}의 공격을 막고 반격! <span class="hl-dmg">${d}</span> 피해!`,'crit');
  if(m.currentHp<before){
    if(typeof recordCombatEvent==='function') recordCombatEvent('damage_dealt',{target:m.name,amount:before-m.currentHp,action:'skill',skill:'오토 카운터'});
    triggerWeaponCardHit(p,s,m,DB,log,true,'오토 카운터');
  }
}
// 자동 사냥: 때를 맞춰야 하는 스킬은 지금 통할 때만 고른다
const STEAL_TRIES=3;
function reactIdle(name,lv,p,s,t){
  if(name==='하이딩'||name==='클로킹'){
    if(isHidden(p)||G.battles.some(m=>m.currentHp>0&&detectsHidden(m))) return true;
    if(name==='하이딩'&&hiddenStrike(p,s,t,skillSpCost(DB.skills[name],lv,s))) return false;
    return p.hp>=p.maxHp*0.3; // 이어 쓸 공격이 없으면 위급할 때 따돌리는 데에만
  }
  if(name==='스틸') return !stealChance(s,t,lv)||(t._stealTries||0)>=STEAL_TRIES;
  if(name==='오토 카운터'){
    const ai=evaluateMonsterAi(t);
    return !!G.combatWorld?.stance||!monsterInRange(t)||(t.distance||1)>counterReach(p)||!!t._cast||!!mobHeldBy(t)||t.statusEffects?.stoneWait>0
      ||!ai.canCounterattack||!monsterAlert(t,ai)||(typeof homunFaces==='function'&&homunFaces(p,t))
      ||mobSwingDelay(t)-(t.attackMs||0)>Math.min(400*lv,s.aspdDelay);
  }
  return false;
}
function combatSkillBlock(name,skill,p,s,t){
  if(name==='리저렉션'&&hellPowerLeft(p)) return '헬 파워로 부활 봉인 · '+hellPowerLeft(p)+'초 남음';
  if(s?.undeadArmor&&((name==='힐'&&(!t||mobElem(t)!=='불사속성'))||name==='생츄어리'||name==='아스페르시오'))
    return '불사속성이라 자신에게 효과가 없습니다.';
  if(['아이템 감정','체인지 카트','탐욕'].includes(name)) return skill.desc;
  if(name==='노점 개설'&&getMap(G.currentMap)?.type!=='마을') return '마을에서만 노점을 열 수 있습니다.';
  if(name==='워프 포탈'){
    if(!p.savedMap||!isSafeMap(p.savedMap)) return '먼저 귀환 지점을 저장하세요.';
    if(mapKey(G.currentMap)===mapKey(p.savedMap)) return '이미 귀환 지점에 있습니다.';
    if(G.combatWorld?.cast||G.combatWorld?.delayMs) return '시전과 대기가 끝난 뒤 사용하세요.';
  }
  if(name==='토키 박스') return '현재 사용할 수 없는 스킬입니다.';
  if(name==='사이트'&&p.statusEffects?.sight) return '사이트가 이미 켜져 있습니다.';
  if(name==='디텍팅'){
    if(!p.skills?.['팔콘 수련']) return '팔콘 수련을 먼저 배우세요.';
    const range=1+2*(p.skills[name]||1);
    if(!hiddenInRange(G.battles,range).length) return range+'칸 안에 숨은 적이 없습니다.';
  }
  if(t?.conceal&&skill.type==='액티브'&&!reachesHidden(name)&&!['워프 포탈','사이트','디텍팅','힐','응급치료','캐스트 캔슬','스키드 트랩','리무브 트랩','스프링 트랩','텔레포트','죽은척하기','해독','큐어','리커버리','클로킹','하이딩'].includes(name))
    return '적이 숨어 있습니다. 은신을 먼저 해제하세요.';
  if(name==='캐스트 캔슬'&&!G.combatWorld?.cast) return '내가 시전 중인 주문이 없습니다.';
  if(name==='매직 로드'){
    if(!t) return '전투 중에만 마법을 받을 수 있습니다.';
    if(G.combatWorld?.magicRod) return '이미 마법 흡수 대기 중입니다.';
  }
  if(name==='스펠 브레이커'&&!incomingSpell(t)) return '적이 시전 중인 마법이 없습니다.';
  if(name==='리무브 트랩'||name==='스프링 트랩'){
    if(!t||!G.combatWorld?.trap) return '대기 중인 함정이 없습니다.';
    if(name==='스프링 트랩'&&!p.skills?.['팔콘 수련']) return '팔콘 수련을 먼저 배우세요.';
  }
  const se=p.statusEffects||{}, spheres=se.spiritSphere||0;
  if(skill.shieldOnly&&!p.equip?.['방패']) return '방패를 장착하세요.';
  if((name==='앵콜'||SONGS.includes(name))&&!holdsInstrument(p)) return '악기나 채찍을 장착하세요.';
  if(name==='앵콜'){ const reason=encoreBlock(p)||combatSkillBlock(p.lastSong.name,DB.skills[p.lastSong.name],p,s,t); if(reason) return reason; }
  if(name==='니벨룽겐의 반지'&&s.weaponLevel!==4) return '4레벨 무기를 들어야 효과가 있습니다.';
  const protectedArea=groundBlock(name,t);
  if(protectedArea) return protectedArea;
  if(name==='간반테인'&&!groundUnits(p,G.combatWorld,G.battles,1,true).length) return '해제할 지면 마법이 없습니다.';
  if(name==='정신구 한꺼번에 모으기'&&spheres>=5) return '기 구체가 이미 5개입니다.';
  if(name==='오버 트러스트'&&se.maxThrust) return '맥시멈 오버 트러스트가 유지 중입니다.';
  if(name==='풀 스트립'&&t&&(isBossType(t)||_mobHas(t,'fullStrip'))) return '이미 장비가 해제됐거나 면역인 적입니다.';
  if(name==='애시드 데몬스트레이션'&&t&&(!acidTargetVit(t)||!elemRate(DB.elementMatrix,'무속성',mobElem(t),mobElemLv(t)))) return '이 적에게는 피해가 없어 병을 사용하지 않습니다.';
  if(skill.instrumentShot&&!holdsInstrument(p)) return '악기나 채찍을 장착하세요.';
  if(skill.instrumentShot&&!currentArrow(p,DB)) return '화살이 1개 필요합니다.';
  if(skill.needsTarget&&!t) return '전투 중에만 사용할 수 있습니다.';
  if(TRAPS[name]){ const reason=trapBlock(name,G.battles); if(reason) return reason; }
  if(name==='디스펠'){
    if(!removableBuffs(t).length) return '해제할 강화 효과가 없습니다.';
    if(!(p.inventory?.['옐로우 젬스톤']>0)) return '옐로우 젬스톤 1개가 필요합니다.';
  }
  if(name==='백 스탭'&&!behindFoe(p,t)) return '적의 등 뒤에서만 쓸 수 있습니다. 하이딩으로 숨거나, 나를 보지 않는 적을 노리세요.';
  if(name==='스틸'&&(t.distance||1)>1) return '적이 1칸 안으로 접근해야 합니다.';
  if(name==='오토 카운터'&&p.weaponType==='활') return '활로는 쓸 수 없습니다.';
  if(name==='기습'){
    if(!se.hiding) return '하이딩을 먼저 사용하세요.';
    if(!itemTargets(t,1).length) return '적이 1칸 안으로 접근해야 합니다.';
  }
  if(name==='그림투스'){
    if(!se.hiding||se.cloaking) return '하이딩을 먼저 사용하세요.';
    const range=(getEffectiveSkills(p,s)[name]||1)+2;
    if((t.distance||1)>range) return '적이 '+range+'칸 안으로 접근해야 합니다.';
  }
  if(name==='베넘 스플래셔'){
    if(isBossType(t)) return '보스형에게는 통하지 않습니다.';
    if(t.currentHp>t.maxHp*3/4) return '적의 HP가 3/4 이하일 때만 사용할 수 있습니다.';
  }
  if(name==='브랜디쉬 스피어'&&!s.pecoRider) return '페코페코에 타야 합니다. 페코페코 기수를 먼저 배우세요.';
  if(name==='축기'&&spheres>=Math.min(5,getEffectiveSkills(p,s)[name]||1)) return '기 구체를 더 모을 수 없습니다.';
  if(name==='연환전신장'&&monkFollowUp(G.combatWorld,t)!==name) return '육합권이 발동한 직후 같은 적에게 사용하세요.';
  if(name==='맹룡과강'&&monkFollowUp(G.combatWorld,t)!==name) return '연환전신장 직후 같은 적에게 사용하세요.';
  if(name==='아수라 패황권'&&!se.explosion) return '폭기를 먼저 사용하세요.';
  const need=name==='아수라 패황권'&&monkFollowUp(G.combatWorld,t)===name?4:skill.spheres;
  if(need&&spheres<need) return '기 구체가 '+need+'개 필요합니다. 현재 '+spheres+'개입니다.';

  const alchemy=alchemyBlock(name,skill,p,s,t);
  if(alchemy) return alchemy;
  const bow=bowSkillBlock(skill,s);
  if(bow) return bow;
  if(skill.weaponOnly&&p.weaponType!==skill.weaponOnly) return skill.weaponOnly+' 전용 스킬입니다. 무기를 바꿔 주세요.';
  if(!t&&(skill.weaponOnly||skill.bowShot||(SECOND_CASTS[name]&&!SECOND_CASTS[name].out)||name==='해머폴')) return '전투 중에만 사용할 수 있습니다.';
  if(name==='턴 언데드'&&mobElem(t)!=='불사속성') return '불사속성 적에게만 사용할 수 있습니다.';
  if(name==='블리츠 비트'&&!p.skills?.['팔콘 수련']) return '팔콘 수련을 먼저 배우세요.';
  if(name==='해머폴'&&!itemTargets(t,2,t).some(m=>!isBossType(m)&&!_mobHas(m,'stun'))) return '주변에 스턴을 걸 수 있는 적이 없습니다.';
  return '';
}
const AUTO_MAGIC_ELEMENTS={...BOLT_ELEMENTS,'네이팜 비트':'염속성','소울 스트라이크':'염속성','네이팜 발칸':'염속성','화이어 볼':'화속성','프로스트 다이버':'수속성'};
function autoMagicEffective(name,t){
  const element=AUTO_MAGIC_ELEMENTS[name]||DB.skills[name]?.castElement;
  if(!element) return !t._immuneSkills?.[name];
  const hits=m=>m.currentHp>0&&elemRate(DB.elementMatrix,element,mobElem(m),mobElemLv(m))>0;
  const area=SPELLS[name]?.area;
  if(area) return itemTargets(t,area,t).some(hits);
  return hits(t);
}
function autoSpellChoices(p,lv,target){
  const limits={'네이팜 비트':3,'화이어 볼트':lv-1,'콜드 볼트':lv-1,'라이트닝 볼트':lv-1,
    '소울 스트라이크':lv-4,'화이어 볼':Math.min(2,lv-7),'프로스트 다이버':lv-9};
  return Object.entries(limits).map(([name,cap])=>[name,Math.min(3,cap,p.skills?.[name]||0)])
    .filter(([name,level])=>level>0&&DB.skills[name]?.effect&&(!target||autoMagicEffective(name,target)));
}
function arrowOnHit(p,s,t,DB,log){
  const effect=DB.items[s.arrowName]?.hitEffect;
  if(effect&&t?.currentHp>0) applyMobStatus(t,effect.se,{chance:effect.chance||0,srcLv:p.baseLv,srcLuk:s.luk,log});
}
function weaponSize(p,s,t,DB){
  if((s.pecoRider&&p.weaponType==='창')||s.itemEffects?.combat?.noSizePenalty) return 1;
  const table=DB.sizeMatrix?.[p.weaponType]||DB.sizeMatrix?.['맨손'];
  return (table?.[t.size]??100)/100;
}
// 일반 공격의 상한은 미포함. 예상치에는 중앙값을 사용한다.
function attackRoll(min,max,random){
  if(min>=max) return max;
  return random?min+Math.floor(random()*(max-min)):(min+max-1)/2;
}
function rolledAttack(s,se,szP,isC,random,freeShot){
  const own=s.weaponAtk-afterDefAtk(s), power=s.weaponPower??own;
  const ammo=s.arrowAtk||0;
  const weapon=isC||se.maximizePower?power:attackRoll(s.weaponMin??power,power,random);
  const arrow=freeShot?0:isC?ammo:attackRoll(0,ammo,random);
  // 안전 제련을 넘긴 무기: 1~overRefine이 무작위로 붙는다(크기 보정 없음, 배율과 방어는 받음)
  const over=s.overRefine?Math.floor(random?random()*s.overRefine+1:(s.overRefine+1)/2):0;
  return s.baseAtk+over+(own-power-ammo)+Math.floor((weapon+arrow)*szP);
}
function meleeSkillHits(s,t,bonus=0){
  t.provoked=true;
  if(mobGuards(t)) return false;
  if(mobHeldBy(t)) return true;
  const rate=physicalHitRate(s.hit,mobFlee(t),bonus,s.researchHitPct);
  const perfect=s.itemEffects?.combat?.perfectHitPct||0;
  return Math.random()*100<rate+(100-rate)*perfect/100;
}
// 물리 스킬도 평타처럼 빗나간다. 침투경·아수라 패황권·백 스탭·애시드 테러·베넘 스플래셔는 원작에서 회피를 무시한다
const SKILL_HIT_PCT={'배쉬':5,'피어스':5,'매그넘 브레이크':10};
function skillHits(name,s,t,lv){ return meleeSkillHits(s,t,(SKILL_HIT_PCT[name]||0)*(lv||0)); }
function landed(name,s,mobs,lv){
  mobs=mobs.filter(areaTarget);
  const hit=mobs.filter(m=>m.currentHp>0&&skillHits(name,s,m,lv));
  hit.missed=mobs.filter(m=>m.currentHp>0).length-hit.length;
  return hit;
}
function missTail(hit){ return hit.missed?' (빗나감 '+hit.missed+'마리)':''; }
function missed(name,missCount=1){
  if(!missCount) return {msg:'['+name+'] 범위 안에 공격할 적이 없습니다.',type:'miss'};
  return {msg:'💨 <b>['+name+']</b> 빗나갔습니다.',type:'miss',missed:true,missCount};
}
function falconAttack(p,s,t,lv,passive,DB){
  const hits=passive?Math.min(lv,1+Math.floor((p.jobLv||1)/10)):lv;
  const targets=itemTargets(t,1,t);
  const power=80+6*(p.skills?.['스틸 크로우']||0)+2*Math.floor(s.int/2)+2*Math.floor(s.dex/10);
  let sum=0;
  for(const mob of targets){
    const damage=mobWard(mob,elemDmg(DB,'무속성',mob,Math.floor(power*hits/(passive?targets.length:1))),false,true);
    mob.currentHp-=damage;
    sum+=damage;
    if(passive&&damage>0) recordCombatEvent('damage_dealt',{target:mob.name,amount:damage,action:'falcon',skill:'블리츠 비트'});
  }
  return {msg:'🦅 <b>['+(passive?'자동 ':'')+'블리츠 비트]</b> '+hits+'연타 · '+targets.length+'마리 · 총 '+sum+' 피해',type:'combat'};
}
function instrumentAttack(p,s,t,DB,lv,pct=60+40*Math.min(5,lv)){
  const arrow=DB.items[currentArrow(p,DB)];
  const se=p.statusEffects||{};
  const endowed=s.itemEffects?.combat?.weaponElement||se.aspersio||se.flameLauncher||se.frostWeapon||se.lightningLoader||se.seismicWeapon||se.enchantArms;
  const elem=endowed?p.weaponElement:arrow?.element||p.weaponElement;
  const raw=skillAttack(p,s,t,DB)+(arrow?.atk||0);
  return elemDmg(DB,elem,t,physicalCardDamage(raw*pct/100,t,farShot(s),t.softDef,t.def,true));
}
// 브랜디쉬 스피어(pre-re): 앞 두 칸은 4·7·10레벨마다 1/2·1/4·1/8씩 더 얹고, 한 칸 멀어질 때마다 한 단계씩 줄어든다
function brandishRatio(lv,distance){
  const r=100+20*lv, steps=(lv>3)+(lv>6)+(lv>9)-Math.max(0,(distance||1)-2);
  return r+[2,4,8].slice(0,Math.max(0,steps)).reduce((a,d)=>a+Math.floor(r/d),0);
}
function skillAttack(p,s,t,DB,freeShot=false){
  const se=p.statusEffects||{};
  const size=se.weaponPerfect?1:weaponSize(p,s,t,DB);
  if(activeSkillMatchup) activeSkillMatchup.set(t,{...activeSkillMatchup.get(t),size});
  return rolledAttack(s,se,size,false,Math.random,freeShot)*getOutgoingAtkPctMul(s);
}
// 포이즌 리액트(pre-re): 독속성 적의 평타를 한 번 막고 다음 평타에 힘을 싣는다. 막기 전후로 물리 피해를 받으면 50%로 인베넘 5레벨을 되쏜다.
function poisonReactBlocks(p,m,log){
  const r=p.statusEffects?.poisonReact;
  if(!r||r.charged||mobElem(m)!=='독속성') return false;
  r.charged=true;
  log(`💚 <b>[포이즌 리액트]</b> ${m.emoji||''}${m.name}의 독 공격을 막았습니다! 다음 평타가 강해집니다.`,'system');
  return true;
}
function poisonReactBonus(p,se){ return se?.poisonReact?.charged?0.3*(p.skills?.['포이즌 리액트']||se.poisonReact.lv||1):0; }
// 강해진 평타가 맞으면 50%로 중독시키고 포이즌 리액트가 끝난다
function poisonReactSpend(p,s,t,log){
  const r=p.statusEffects?.poisonReact;
  if(!r?.charged) return;
  delete p.statusEffects.poisonReact;
  if(t.currentHp>0) applyMobStatus(t,'poison',{chance:0.5,srcLv:p.baseLv,srcLuk:s.luk,log});
}
function poisonReactCounter(p,s,m,DB,log,damage,random){
  const r=p.statusEffects?.poisonReact;
  if(!r||!(damage>0)||p.hp<=0||m.currentHp<=0||(random||Math.random)()>=0.5) return;
  if(!playerHeldBy(p)&&!p.statusEffects.silence){ // 움직일 수 없으면 반격은 못 하고 횟수만 준다
    const before=m.currentHp, result=DB.skills['인베넘'].effect(p,s,m,5);
    log('💚 <b>[포이즌 리액트]</b> '+result.msg,result.type);
    if(m.currentHp<before){
      if(typeof recordCombatEvent==='function') recordCombatEvent('damage_dealt',{target:m.name,amount:before-m.currentHp,action:'skill',skill:'인베넘'});
      triggerWeaponCardHit(p,s,m,DB,log,true,'인베넘');
    }
  }
  if(--r.count<=0) delete p.statusEffects.poisonReact;
}
function normalWeaponDamage(p,s,t,se,DB,isC,random){
  const size=weaponSize(p,s,t,DB);
  const wpNegated=!!p.statusEffects?.weaponPerfect&&size!==1;
  const szP=wpNegated?1:size;
  const elM=skillElem(DB,p.weaponElement||'무속성',t);
  const attack=rolledAttack(s,se,szP,isC,random);
  // 카드 종족/속성/크기/보스 배율 (P0-C5: item-effects.js로 이동, 계산 순서/반올림
  // 위치는 그대로 -- rawAtk 계산 직전, DEF 감산 이전에서만 호출)
  const raceMul = applyOutgoingRaceElemSizeBossAtk(1, t, s);
  let cardAtkMul = getOutgoingAtkPctMul(s);
  // 방어 무시 (원령무사 카드)
  let _defIgnore = getOutgoingDefIgnore(t, s);
  let effSoftDef = _defIgnore.softDef;
  let effHardDef = _defIgnore.hardDef;
  const critMul = isC ? 1 + (s.itemEffects?.combat?.critDmgPct||0)/100 : 1; // 제련·수련을 더하기 전에 곱한다
  let rawAtk = Math.floor(attack * ((se.berserk ? 2 : 1) + poisonReactBonus(p,se)) * raceMul * cardAtkMul * critMul);
  if(isC) effSoftDef=effHardDef=0;
  let tot = plainPhysicalDamage(rawAtk,t,isC?pierced(s):s,effSoftDef,effHardDef,!isC,raceMul);

  const beforeElement=tot;
  tot = elM > 0 && tot > 0 ? Math.max(1, Math.floor(tot * elM)) : 0;
  return {tot,mastery:Math.floor(masteryDamage(t,s)*raceMul),refine:Math.floor(afterDefAtk(s)*raceMul),attack,raceMul,cardAtkMul,beforeElement,rawAtk,effSoftDef:mobSoftDef(t,effSoftDef),effHardDef:mobHardDef(t,effHardDef),szP,elM,wpNegated};
}
// ── 카드 원작 대조(2026-12-31)로 연결한 소비처. 효과가 없으면 난수를 부르지 않고 값도 바꾸지 않는다 ──
// 원작 getskilllv("X")==10 : 그 스킬을 끝까지 배웠으면 높은 레벨로 나간다
// known: 익힌 레벨로 나가고, 배우지 않았으면 lv(원작 max(getskilllv("X"),1))
function cardSpellLevel(evt,p){
  if(evt.known) return Math.max(evt.lv,(p.skills&&p.skills[evt.skill])||0);
  return evt.masterLv && ((p.skills&&p.skills[evt.skill])||0)>=evt.masterLv ? evt.masterLv : evt.lv;
}
// 종족별 크리티컬(bCriticalAddRace)·원거리 크리티컬(bCriticalLong: 화살을 쏘는 평타만)
function getCardCritBonus(target,stats){
  var c=stats&&stats.itemEffects&&stats.itemEffects.combat; if(!c) return 0;
  return ((c.critRace&&target&&c.critRace[target.race])||0)+((stats.usesArrow&&c.rangedCrit)||0);
}
// 스킬 피해(bSkillAtk): 스킬이 실제로 깎은 HP를 기준으로 덧붙인다
function applyCardSkillBonus(name,skill,hpBefore,stats,log,p,target,trace){
  const se=p?.statusEffects;
  if(se&&(se.ampMagic||se.lexAeterna)){
    const hit=hpBefore.find(([m,hp])=>m===target&&hp>m.currentHp)||hpBefore.find(([m,hp])=>hp>m.currentHp);
    if(skill.usesMatk&&(hit||name==='화이어 월'||name==='마그누스 엑소르시스무스')) delete se.ampMagic;
    if(hit&&se.lexAeterna){
      const [m,hp]=hit, extra=hp-m.currentHp, held=!(m._holdHp>m.currentHp);
      m.currentHp-=extra;
      if(held) m._holdHp=m.currentHp;
      delete se.lexAeterna;
      log('📖 렉스 에테르나로 '+m.name+'에게 추가 피해 '+extra+'.','combat');
    }
  }
  const drain=p?.skills?.['소울 드레인'];
  if(drain&&target?.currentHp<=0&&hpBefore.some(([m,hp])=>m===target&&hp>0)&&
      ['화이어 볼트','콜드 볼트','라이트닝 볼트','소울 스트라이크','어스 스파이크','워터 볼','유피텔 썬더','프로스트 다이버'].includes(name)){
    const amount=Math.min(p.maxSp-p.sp,Math.floor((target.lv||1)*(95+15*drain)/100));
    if(amount>0){ p.sp+=amount; log('💎 소울 드레인 · SP +'+amount,'heal'); }
  }
  var fx=stats&&stats.itemEffects; if(!fx) return;
  var sd=(fx.skill.skillDmg&&fx.skill.skillDmg[name])||0;
  if(!sd) return;
  hpBefore.forEach(function(e){
    var m=e[0], dealt=e[1]-m.currentHp; if(dealt<=0) return;
    var extra=Math.floor(dealt*sd/100); if(!extra) return;
    var held=!(m._holdHp>m.currentHp);
    if(trace) trace.set(m,{...trace.get(m),extra});
    m.currentHp-=extra;
    if(held) m._holdHp=m.currentHp; // 같은 공격의 덧붙은 피해라 방금 건 동빙 등을 풀지 않는다
    if(!trace) log('<b>['+name+' · 장비 효과]</b> '+m.name+' 피해 '+dealt+' → <span class="hl-dmg">'+(dealt+extra)+'</span> ('+(extra>0?'+':'')+extra+')','combat');
  });
}
// 마법 면역(bNoMagicDamage)·마법 반사(bMagicDamageReturn). 남은 피해를 돌려준다
function resolveCardMagicDefense(damage,monster,stats,log,random,se){
  if(!(damage>0)||!stats) return damage;
  if(stats.cardMagicImmune){ log('🛡️ <b>[마법 면역]</b> '+monster.name+'의 마법을 막았습니다!','system'); return 0; }
  var c=stats.itemEffects&&stats.itemEffects.combat, rate=(c&&c.magicReflectPct)||0;
  var mirror=se&&se.magicMirror&&se.magicMirror.v||0; // 매직 미러(트라이앵글 룬 캡 등)는 장비 반사와 따로 굴린다
  if((rate>0&&(random||Math.random)()*100<rate)||(mirror>0&&(random||Math.random)()*100<mirror)){
    monster.currentHp-=damage;
    log('🔄 <b>[마법 반사]</b> '+monster.name+'에게 '+damage+' 피해를 되돌렸습니다!','dmg-dealt');
    return 0;
  }
  return damage;
}
// 스킬 하나만 빨라지는 캐스팅(bCastrate,스킬): 전체 캐스팅 감소에 더한다
function skillCastReduction(stats,name){
  var c=stats.itemEffects&&stats.itemEffects.combat, v=c&&c.skillCast&&c.skillCast[name]||0;
  return 1-(1-(stats.castReduction||0))*Math.max(0,1+v/100);
}
// 맞았을 때 카드가 대신 써 주는 스킬 가운데 직업 스킬 목록에 없거나 몬스터 차례에 그대로 쓸 수 없는 것
var CARD_SPELLS = {
  // 이미 걸린 공격속도 강화가 더 세거나 더 오래가면 덮지 않는다
  '아드레날린 러쉬': function(p,s,m,lv,DB){
    var b=p.statusEffects&&p.statusEffects.aspdBuff, d=b?Math.round((b.rate-0.1-lv*0.05)*1000):-1;
    if(d>0||d===0&&b.turns>30+lv*10) return null;
    return DB.skills['아드레날린 러쉬'].effect(p,s,m,lv);
  },
  // 전투를 바로 비우면 몬스터 차례가 끊기므로 표시만 해 두고, 차례가 끝난 뒤 processTurn이 이동시킨다
  '텔레포트': function(p){ p._cardWarp=true; return {msg:'<b>[텔레포트]</b> 몸이 흐려집니다!'}; },
  '뉴마': function(p){ (p.statusEffects=p.statusEffects||{}).pneuma={turns:10}; return {msg:'💨 <b>[뉴마]</b> 10초 동안 원거리 물리 공격을 막습니다!'}; },
  '아숨프티오': function(p,s,m,lv){ // pre-re: 받는 피해 절반, 레벨당 20초, 기리에를 지운다
    var se=p.statusEffects=p.statusEffects||{}; delete se.kyrie; se.assumptio={turns:20*lv};
    return {msg:'🕊️ <b>[아숨프티오]</b> '+20*lv+'초 동안 받는 피해가 절반이 됩니다!'};
  },
  // (기본 ATK + 무기 ATK) × (200 + 100×Lv + 100×(Lv/2) + Lv5부터 100)%를 맞은 적의 수로 나눠 3번. 방어 무시·무속성
  '어스퀘이크': function(p,s,m,lv,DB){
    var hit=(typeof G!=='undefined'&&G&&G.battles||[m]).filter(function(x){ return x.currentHp>0; });
    if(!hit.length) return null;
    var one=Math.floor(Math.floor((s.baseAtk+s.weaponAtk-afterDefAtk(s))*(200+100*lv+100*Math.floor(lv/2)+(lv>4?100:0))/100)/hit.length), sum=0;
    hit.forEach(function(x){ var d=elemDmg(DB,'무속성',x,one)*3; x.currentHp-=d; sum+=d; });
    return {msg:'🌋 <b>[어스퀘이크 Lv.'+lv+']</b> 땅이 갈라집니다! 적 '+hit.length+'마리에게 모두 <span class="hl-dmg">'+sum+'</span> 피해!'};
  },
  // ── 장비 원작 대조(109종)로 더한 것 ──
  '치명적인 상처': function(p,s,m,lv,DB){ return itemHitMsg('🩸','치명적인 상처',lv,itemWeaponHit(p,farShot(s),m,DB,100)); }, // 회복량 감소는 회복하는 몬스터가 없어 뜻이 없다
  // (50+10×Lv)%. 목이 부러지면 이 스킬의 피해가 2배이고 다른 부위는 더 부러지지 않는다. 확률 5×(Lv+1)% - 적 STR 100당 27%
  '조인트 비트': function(p,s,m,lv,DB,random){
    var old=mobJoint(m), part=old&JOINT.neck?JOINT.neck:1<<Math.floor((random||Math.random)()*6);
    var r=itemHitMsg('🦴','조인트 비트',lv,itemWeaponHit(p,farShot(s),m,DB,(50+10*lv)*(part===JOINT.neck?2:1)));
    if(!r.sum||old&JOINT.neck||m.currentHp<=0) return r;
    var left=old&&m.statusEffects.jointBeat, secs;
    if(old) delete m.statusEffects.jointBeat; // 부위는 겹쳐 쌓인다
    secs=applyMobStatus(m,'jointBeat',{chance:Math.max(0,50*(lv+1)-Math.floor(270*(m.str||0)/100))/1000,srcLv:p.baseLv,random:random});
    if(!secs){ if(old) m.statusEffects.jointBeat=left; return r; }
    m._joint=old|part;
    if(part===JOINT.neck) applyMobStatus(m,'bleeding',{srcLv:p.baseLv,quiet:true,random:random});
    r.msg+=' '+JOINT_KO[part]+' 부상!';
    return r;
  },
  '펄스 스트라이크': function(p,s,m,lv,DB){ return itemAreaHit('💥','펄스 스트라이크',p,s,m,lv,DB,100*lv,7,null,'무속성'); }, // 원작 기본값: 무기 속성을 따르지 않는다
  '헬 저지먼트': function(p,s,m,lv,DB,random){ // 저주 100%는 저항으로 줄어든다
    var r=itemAreaHit('🔥','헬 저지먼트',p,s,m,lv,DB,100*lv,14,null,'무속성');
    if(r) r.hit.forEach(function(x){ if(x.currentHp>0) applyMobStatus(x,'curse',{srcLv:p.baseLv,quiet:true,random:random}); });
    return r;
  },
  '와이드 커스': function(p,s,m,lv,DB,random){
    var hit=itemTargets(m,3*lv-1).filter(function(x){ return applyMobStatus(x,'curse',{srcLv:p.baseLv,quiet:true,random:random}); });
    return {msg:'💀 <b>[와이드 커스 Lv.'+lv+']</b> 적 '+hit.length+'마리가 저주에 걸립니다!'};
  },
  '스프레드 어택': function(p,s,m,lv,DB){ return itemAreaHit('🔫','스프레드 어택',p,farShot(s),m,lv,DB,80+20*lv,1+Math.floor((lv-1)/3),m); },
  '뱀파이어 기프트': function(p,s,m,lv,DB){
    var r=itemAreaHit('🧛','뱀파이어 기프트',p,s,m,lv,DB,100+100*((lv-1)%5+1),3+2*Math.min(5,lv),null,'무속성');
    if(r&&!isBerserk(p)){ var h=Math.min(r.sum,p.maxHp-p.hp); if(h>0){ p.hp+=h; r.msg+=' HP +'+h; } }
    return r;
  },
  '애로우 발칸': function(p,s,m,lv,DB){ return itemHitMsg('🏹','애로우 발칸',lv,itemWeaponHit(p,farShot(s),m,DB,200+100*lv)); }, // 9번으로 나눠 맞을 뿐 합은 같다
  '프레셔': function(p,s,m,lv){ var d=500+300*lv; m.currentHp-=d; return itemHitMsg('✝️','프레셔',lv,d); }, // 속성·방어를 따지지 않는 고정 피해
  '정신구 한꺼번에 모으기': function(p){ (p.statusEffects=p.statusEffects||{}).spiritSphere=5; return {msg:'🔵 <b>[정신구 한꺼번에 모으기]</b> 기 구체 5개!'}; },
  '와이드 블리딩': function(p,s,m,lv,DB,random){
    var hit=itemTargets(m,3*lv-1).filter(function(x){ return applyMobStatus(x,'bleeding',{srcLv:p.baseLv,quiet:true,random:random}); });
    return {msg:'🩸 <b>[와이드 블리딩 Lv.'+lv+']</b> 적 '+hit.length+'마리가 피를 흘립니다!'};
  },
  '드래곤 피어': function(p,s,m,lv,DB,random){ // 적마다 넷 중 하나. 걸리지 않으면 다음 것을 시도한다
    var se=['stun','silence','chaos','bleeding'], r=random||Math.random;
    var hit=itemTargets(m,3*lv-1).filter(function(x){
      for(var i=Math.floor(r()*4),n=0;n<4;n++) if(applyMobStatus(x,se[(i+n)%4],{srcLv:p.baseLv,quiet:true,random:random})) return true;
      return false;
    });
    return {msg:'🐲 <b>[드래곤 피어 Lv.'+lv+']</b> 적 '+hit.length+'마리가 겁에 질립니다!'};
  },
  '다크 스트라이크': function(p,s,m,lv,DB){ // 암속성 마법 100%씩 (Lv+1)/2번
    var el=skillElem(DB,'암속성',m), d=magicDamage(s.matk,m,s,el)*Math.floor((lv+1)/2);
    if(reflectSpell(s,m,'다크 스트라이크',d)) return {};
    m.currentHp-=d; return itemHitMsg('🌑','다크 스트라이크',lv,d);
  },
  // Lv6~10은 Lv1~5의 효과가 2초 동안만 간다
  '매직 미러': function(p,s,m,lv){ var v=20*((lv-1)%5+1), t=lv>5?2:30; (p.statusEffects=p.statusEffects||{}).magicMirror={turns:t,v:v}; return {msg:'🪞 <b>[매직 미러]</b> '+t+'초 동안 마법을 '+v+'% 확률로 되돌립니다!'}; },
  '스톤 스킨': function(p,s,m,lv){ return armorChange(p,lv,'🗿','스톤 스킨',1); },
  '안티 매직': function(p,s,m,lv){ return armorChange(p,lv,'🔮','안티 매직',-1); },
};
var JOINT = { ankle:1, wrist:2, knee:4, shoulder:8, waist:16, neck:32 };
var JOINT_KO = { 1:'발목', 2:'손목', 4:'무릎', 8:'어깨', 16:'허리', 32:'목' };
function mobJoint(m){ return _mobHas(m,'jointBeat')?(m._joint||0):0; }
// 장비가 부르는 무기 공격 스킬: 게임의 다른 물리 스킬과 같은 계산(방어 → 속성)
// 코마: 보스가 아닌 적의 HP를 1로
function comaMob(t,log){
  if(isBossType(t)||!(t.currentHp>1)) return;
  t.currentHp=1; log('☠️ <b>[코마]</b> '+t.name+'의 HP가 1이 되었습니다!','crit');
}
function itemWeaponHit(p,s,m,DB,pct,elem){ // elem을 주지 않으면 무기 속성. 빗나가면 0
  if(!meleeSkillHits(s,m)) return 0;
  var d=elemDmg(DB,elem||p.weaponElement,m,physicalCardDamage(skillAttack(p,s,m,DB)*pct/100,m,s,m.softDef,m.def,true));
  m.currentHp-=d; return d;
}
function itemHitMsg(emoji,name,lv,d){ return !d?{sum:0,msg:emoji+' <b>['+name+' Lv.'+lv+']</b> 피해를 주지 못했습니다.'}:{sum:d,msg:emoji+' <b>['+name+' Lv.'+lv+']</b> <span class="hl-dmg">'+d+'</span> 피해!'}; }
// 거리 area 안의 살아 있는 적. center가 없으면 플레이어 둘레, 있으면 그 적 둘레
function itemTargets(m,area,center){
  var all=(typeof G!=='undefined'&&G&&G.battles||[]).slice(); if(m&&all.indexOf(m)===-1) all.push(m);
  return all.filter(function(x){ return x.currentHp>0&&areaTarget(x)&&(center?Math.abs((x.distance||1)-(center.distance||1)):(x.distance||1))<=area; });
}
function itemAreaHit(emoji,name,p,s,m,lv,DB,pct,area,center,elem){
  var hit=itemTargets(m,area,center); if(!hit.length) return null;
  var sum=0;
  hit=hit.filter(function(x){ var d=itemWeaponHit(p,s,x,DB,pct,elem); sum+=d; return d>0; });
  var r=itemHitMsg(emoji,name,lv,sum); r.hit=hit;
  if(hit.length>1) r.msg+=' (적 '+hit.length+'마리)';
  return r;
}
// 스톤 스킨(물리 -20%×Lv, 마법 +)과 안티 매직(반대)은 같은 상태라 나중 것만 남는다
function armorChange(p,lv,emoji,name,sign){
  var v=20*((lv-1)%5+1), t=lv>5?2:30;
  (p.statusEffects=p.statusEffects||{}).armorChange={turns:t,phys:sign*v,magic:-sign*v};
  return {msg:emoji+' <b>['+name+']</b> '+t+'초 동안 '+(sign>0?'물리':'마법')+' 피해 -'+v+'%, '+(sign>0?'마법':'물리')+' 피해 +'+v+'%!'};
}
function armorChangeDamage(p,damage,isMagic){
  var a=p.statusEffects&&p.statusEffects.armorChange; if(!a||!(damage>0)) return damage;
  return Math.max(1,damage-Math.trunc(damage*(isMagic?a.magic:a.phys)/100));
}
// 장비·카드가 스스로 쓰는 스킬 한 번: 전용 스킬(CARD_SPELLS)이 먼저, 없으면 게임의 스킬
// 자동 시전된 마법도 그 마법에 걸린 다음 시전(skillSpell)을 부른다. 같은 항목은 한 연쇄에서 한 번만(원작 skill_onskillusage의 lock).
function castItemSpell(evt,p,s,t,DB,random,lock){
  var r=castOneItemSpell(evt,p,s,t,DB,random), rnd=random||Math.random; if(!r) return r;
  lock=(lock||[]).concat(evt);
  (s&&s.itemEffects&&s.itemEffects.events.onHit||[]).forEach(function(e){
    if(e.kind!=='skillSpell'||e.on!==evt.skill||lock.indexOf(e)>=0||(t&&t.currentHp<=0)||!(rnd()<e.rate)) return;
    var n=castItemSpell(e,p,s,t,DB,random,lock);
    if(n) r=Object.assign({},r,{reflected:r.reflected||n.reflected,msg:[r.msg,n.msg].filter(Boolean).join('<br>↳ ')});
  });
  return r;
}
function castOneItemSpell(evt,p,s,t,DB,random){
  var own=CARD_SPELLS[evt.skill], sk=own?{effect:function(a,b,c,lv){ return own(a,b,c,lv,DB,random); }}:DB&&DB.skills&&DB.skills[evt.skill];
  return sk&&sk.effect?castWithMirror(sk,p,s,t,cardSpellLevel(evt,p),random):null;
}
// 과자주머니: [이름, 비중] 목록에서 n번 뽑는다
function rollBoxPool(pool,n,random){
  var total=pool.reduce(function(a,x){ return a+x[1]; },0), out=[];
  while(n-->0){ var r=(random||Math.random)()*total, i=0; while(i<pool.length-1&&(r-=pool[i][1])>=0) i++; out.push(pool[i][0]); }
  return out;
}
// 뉴마: 원거리 물리 공격만 막는다
function pneumaBlocks(p,m){ return !!(p.statusEffects&&p.statusEffects.pneuma)&&(m.range||1)>3; }
// 버서크(로드나이트 카드, pre-re): 최대 HP 3배·완전 회복, SP 0, 공격 2배, 공격속도 +30%, 회피 절반, 방어 0,
// 스킬·아이템·장비 교체·회복 불가, 10초마다 최대 HP의 5% 감소. HP가 100 이하가 되거나 5분이 지나면 끝나고, 그 뒤 5분은 자연 회복이 없다.
function endBerserk(p,log){
  delete p.statusEffects.berserk;
  p.statusEffects.berserkAfter={turns:300};
  if(p.hp>100) p.hp=100;
  log('💢 <b>[버서크]</b> 광기가 가라앉았습니다. HP가 100만 남고 5분 동안 자연 회복이 멈춥니다.','warning');
}
function tickBerserk(p,log){
  var b=p.statusEffects&&p.statusEffects.berserk; if(!b||p.hp<=0) return;
  if(p.hp<=100||b.turns<=1){ endBerserk(p,log); return; }
  if((300-b.turns)%10===9){
    var d=Math.floor(p.maxHp*5/100);
    if(p.hp>d) p.hp-=d; else { endBerserk(p,log); return; }
    log('💢 <b>[버서크]</b> 광기에 HP '+d+'이 깎였습니다.','dmg-recv');
    if(p.hp<=100) endBerserk(p,log);
  }
}
function isBerserk(p){ return !!(p.statusEffects&&p.statusEffects.berserk); }
// 피격 후 효과: 근접 반사, 상태이상 부여(물리 피격), 자동 시전(by 없음=물리, magic, all)
function triggerCardHurt(p,s,m,DB,log,damage,kind,random){
  var fx=s&&s.itemEffects; if(!fx||!(damage>0)||p.hp<=0) return; // 쓰러진 뒤에는 발동하지 않는다
  random=random||Math.random;
  if(kind==='physical'&&fx.combat.meleeReflectPct&&!((m.range||1)>3)){
    var back=Math.max(1,Math.floor(damage*fx.combat.meleeReflectPct/100));
    m.currentHp-=back; log('🔄 <b>[피해 반사]</b> '+m.name+'에게 '+back+' 반사!','dmg-dealt');
  }
  rollGearBuff(p,s,log,random,function(e){ return e.hurt&&(e.by==='all'||(e.by||'physical')===kind); });
  (fx.events.onDamaged||[]).forEach(function(evt){
    if(m.currentHp<=0) return;
    if(evt.kind==='hurtStatus'&&kind==='physical'){
      applyMobStatus(m,evt.se,{chance:evt.chance,secs:evt.turns,srcLv:p.baseLv,srcLuk:s&&s.luk,log:log,random:random});
    } else if(evt.kind==='hurtSelf'&&kind==='physical'){
      applyPlayerStatus(p,s,evt.se,{chance:evt.chance*100,secs:MOB_STATUS_DEF[evt.se].secs,srcLv:p.baseLv,srcLuk:s.luk,log:log,random:random},DB);
    } else if(evt.kind==='hurtSpell'&&(evt.by==='all'||(evt.by||'physical')===kind)){
      if(random()<evt.rate){
        var r=castItemSpell(evt,p,s,m,DB,random);
        if(r) log('✨ <b>['+evt.source+']</b> '+r.msg,r.reflected?'warning battle-event':'crit');
      }
    }
  });
}
// 근접 물리 처치 회복(bSPGainRace/bSPGainValue/bHPGainValue)
// by가 없으면 근접 물리 처치, 'magic'이면 마법 처치(bMagicHPGainValue)
function applyCardKillGain(p,mon,stats,log,by){
  if(!stats||isBerserk(p)||(by!=='magic'&&stats.isRangedWeapon)) return;
  ((stats.itemEffects&&stats.itemEffects.events.onKill)||[]).forEach(function(evt){
    if(evt.kind!=='killGain'||(evt.by==='magic')!==(by==='magic')||(evt.race&&evt.race!==mon.race)) return;
    if(evt.hp) p.hp=Math.min(p.maxHp,p.hp+evt.hp);
    if(evt.sp) p.sp=Math.min(p.maxSp,p.sp+evt.sp);
    log('💜 <b>['+evt.source+']</b> 처치 회복'+(evt.hp?' HP +'+evt.hp:'')+(evt.sp?' SP +'+evt.sp:''),'heal');
  });
}
// 처치 시 무작위 드롭(bAddMonsterDropItemGroup)의 구성품과 확률(만분율, 원작 item_group_db).
// 원작은 구성품 하나를 고르게 뽑은 뒤 그 하나의 확률만 굴린다.
var CARD_DROP_GROUPS = {
  '회복': [['마스테라의 열매',5],['알로에의 잎사귀',5],['히나레의 잎사귀',10],['레드 슬림 포션',10],['레지스트 어스포션',10],['노란허브',20],['빨간포션',20],
           ['초록허브',30],['빨간허브',30],['초보자용 포션',50],['밤고구마',50],['사탕',100],['괴물의 먹이',200],['뻥튀기',600]],
  '음식': [['로얄제리',5],['물갈퀴 무침',10],['미끌미끌 국수',10],['조개탕',10],['초콜렛무스 케이크',10],['맛탕',10],['만엽의 홍차',10],['사과 쥬스',30],
           ['바나나 쥬스',30],['포도 쥬스',30],['당근 쥬스',30],['잘 구운 쿠키',30],['아이스 크림',50],['회',50],['치즈',50],['초밥',50],['만두',50],
           ['찹쌀떡',50],['호박',50],['고구마',100],['바나나',100],['사과',600]],
};
// 처치 시 제니(bGetZenyNum): 여러 장이면 가장 큰 하나만
function rollCardKillZeny(stats,random){
  var best=null;
  ((stats&&stats.itemEffects&&stats.itemEffects.events.onKill)||[]).forEach(function(e){ if(e.kind==='killZeny'&&(!best||e.max>best.max)) best=e; });
  if(!best) return 0;
  random=random||Math.random;
  return random()*100<best.rate?1+Math.floor(random()*best.max):0;
}
// 처치 시 추가 드롭(bAddMonsterDropItem): [[아이템, 확률%]]
function getCardKillDrops(mon,stats,random){
  var kills=(stats&&stats.itemEffects&&stats.itemEffects.events.onKill)||[];
  var groups=kills.filter(function(e){ return e.kind==='killGroup'; }).map(function(e){
    var g=CARD_DROP_GROUPS[e.group], x=g[Math.floor((random||Math.random)()*g.length)];
    return [x[0],x[1]/100];
  });
  return groups.concat(kills
    .filter(function(e){ return e.kind==='killDrop'&&(!e.race||e.race===mon.race)&&(!e.mob||e.mob===mon.name); })
    .map(function(e){ return [e.item,e.rate]; }));
}
// 종족별 처치 경험치(bExpAddRace)
function getCardExpMul(mon,stats){
  var c=stats&&stats.itemEffects&&stats.itemEffects.combat, m=c&&c.expRace;
  return 1+(((m&&m[mon.race])||0)+((c&&c.expPct)||0))/100;
}
// Trigger once per successful physical attack, never recursively from an auto-spell.
function rollGearBuff(p,s,log,random,match){
  (s.itemEffects&&s.itemEffects.events.onHit||[]).forEach(function(e){
    if(e.kind!=='autoBuff'||!match(e)||!(random()<e.rate)) return;
    startGearBuff(p,e.id,e.turns);
    log('💪 <b>['+e.source+']</b> '+e.turns+'초 동안 힘이 솟습니다!','level-up');
  });
}
// 플레이어 자신에게 걸리는 상태이상(무라마사의 저주 등). 면역·내성을 거치고, 저주는 LUK만큼 덜 걸린다.
function applySelfStatus(p,s,key,chance,DB,log,random){
  if(isStatusImmune(key,s)) return false;
  var rate=chance*statusResistMul(key,s)*(key==='curse'?Math.max(0,1-(s.luk||0)/100):1);
  if(key==='sleep') rate*=Math.max(0,1-(s.int||0)/100);
  if(!(random()<rate)) return false;
  if(key==='sleep') return !!applyPlayerStatus(p,s,key,{chance:1000,secs:30,srcLv:p.baseLv,srcLuk:s.luk,log:log,random:random},DB); // 맞으면 깨는 상태라 몬스터가 거는 수면과 같은 길로
  var d=DB&&DB.statusEffects&&DB.statusEffects[key];
  (p.statusEffects=p.statusEffects||{})[key]={turns:(MOB_STATUS_DEF[key]||{}).secs||(d&&d.duration)||30};
  log('⚠️ <b>[장비 부작용]</b> '+((d&&d.name)||key)+' 상태에 걸렸습니다!','warning');
  return true;
}
// 물리 공격이 아닌 스킬을 쓴 뒤: 스킬별 발동(크로체 스태프·앤젤릭 링)과 마법 공격 시 일시 강화
function triggerSkillCardUse(p,s,t,DB,log,name,skill,dealt,random){
  random=random||Math.random;
  rollGearBuff(p,s,log,random,function(e){ return e.on===name||((e.by==='magic'||e.by==='all')&&!e.hurt&&dealt&&skill&&skill.damageType!=='physical'); });
  (s.itemEffects&&s.itemEffects.events.onHit||[]).forEach(function(e){
    if(e.on!==name||(e.kind!=='skillGain'&&e.kind!=='skillSpell')) return;
    if(e.kind==='skillSpell'&&skill&&skill.damageType==='physical') return; // 물리 스킬은 triggerWeaponCardHit이 맡는다
    if(!(random()<e.rate)) return;
    if(e.kind==='skillGain'){ p.sp=Math.min(p.maxSp,p.sp+e.sp); log('💜 <b>['+e.source+']</b> SP +'+e.sp,'heal'); return; }
    var r=castItemSpell(e,p,s,t,DB,random);
    if(r) log('✨ <b>['+e.source+']</b> '+r.msg,r.reflected?'warning battle-event':'crit');
  });
}
function triggerWeaponCardHit(p,s,t,DB,log,includeAutoSpell,skillName,random){
  random=random||Math.random;
  rollGearBuff(p,s,log,random,function(e){ return (!e.by||e.by==='all')&&!e.hurt&&!e.on; });
  (s.itemEffects&&s.itemEffects.events.onHit||[]).forEach(function(e){
    if(e.kind==='selfStatus') applySelfStatus(p,s,e.se,e.chance,DB,log,random);
    else if(e.kind==='comaRace'){ if(t&&t.race===e.race&&random()<e.rate) comaMob(t,log); } // bComaRace
    else if(e.kind==='hitSp'){ if(t&&t.race===e.race) p.sp=Math.min(p.maxSp,p.sp+e.sp); }
    else if(skillName&&e.on===skillName&&t&&t.currentHp>0){
      if(e.kind==='skillStatus') applyMobStatus(t,e.se,{chance:e.chance,secs:e.turns,srcLv:p.baseLv,srcLuk:s.luk,log:log,random:random});
      else if(e.kind==='skillSpell'&&random()<e.rate){
        var r=castItemSpell(e,p,s,t,DB,random);
        if(r) log('✨ <b>['+e.source+']</b> '+r.msg,r.reflected?'warning battle-event':'crit');
      }
    }
  });
  var c=s.itemEffects&&s.itemEffects.combat||{};
  if(c.coma&&t&&!isBossType(t)&&random()<c.coma) comaMob(t,log); // bComaClass
  if(c.classChange&&t&&!isBossType(t)&&t.currentHp>0&&random()<c.classChange) transformMonster(t,DB,log,random); // bClassChange
  if(c.attackSpCost) p.sp=Math.max(0,Math.min(Math.max(p.maxSp||0,p.sp),p.sp-c.attackSpCost)); // 음수 = 공격마다 SP 회복
  if(includeAutoSpell){
    var events=(s.itemEffects&&s.itemEffects.events.onHit||[]).filter(e=>e.kind==='autoSpell' && e.onPhysicalSkill);
    triggerItemEffects('onHit',{player:p,target:t,stats:s,DB:DB,log:log},events);
  }
}
// 하이로조이스트 카드: 남은 HP 비율을 지킨 채 보스가 아닌 다른 몬스터가 된다(원작 mob_class_change)
function transformMonster(t,DB,log,random){
  var mvp=typeof allMapMvpIds==='function'?allMapMvpIds():null;
  var ids=Object.keys(DB.monsters||{}).filter(function(id){ var m=DB.monsters[id]; return !isBossType(m)&&!(mvp&&mvp.has(id))&&m.name!==t.name; });
  if(!ids.length) return false;
  var id=ids[Math.floor(random()*ids.length)], next=DB.monsters[id], left=t.currentHp/(t.maxHp||t.hp||1), old=t.name;
  Object.keys(DB.monsters).forEach(function(k){ if(DB.monsters[k].name===old) Object.keys(DB.monsters[k]).forEach(function(x){ delete t[x]; }); });
  ['_immuneSkills','_skillCd','_origLv','_cast','_buffs','_ally','_chaseAt','_weaponBreaker'].forEach(function(k){ delete t[k]; });
  Object.assign(t,next,{ maxHp:next.hp, currentHp:Math.max(1,Math.floor(next.hp*left)), isMvp:false });
  if(t.sourceId!=null) t.sourceId=id;
  log('🎭 <b>[몬스터 변환]</b> '+old+' → '+(next.emoji||'')+next.name+'!','level-up');
  return true;
}
// 10초마다 HP·SP가 줄어드는 장비·카드(bHPLossRate·bSPLossRate). 1초마다 불러 10초 동안 정확히 그만큼 줄인다.
function applySelfDrain(p,stats,sec,log){
  var c=stats&&stats.itemEffects&&stats.itemEffects.combat; if(!c) return;
  function due(n){ var k=sec%10; return Math.floor(n*(k+1)/10)-Math.floor(n*k/10); }
  var h=c.hpDrainSelf>0?due(c.hpDrainSelf):0, sp=c.spDrainSelf>0?due(c.spDrainSelf):0;
  if(h>0) p.hp=Math.max(1,p.hp-h);
  if(sp>0) p.sp=Math.max(0,p.sp-sp);
  var gh=c.hpTick>0&&p.hp>0&&!isBerserk(p)?Math.min(due(c.hpTick),p.maxHp-p.hp):0, gs=c.spTick>0?Math.min(due(c.spTick),p.maxSp-p.sp):0; // bHPRegenRate·bSPRegenRate
  if(gh>0) p.hp+=gh;
  if(gs>0) p.sp+=gs;
  if(h>0||sp>0) log('💀 <b>[장비 부작용]</b>'+(h>0?' HP -'+h:'')+(sp>0?' SP -'+sp:''),'dmg-recv');
}
// 힐·생츄어리 회복량 증가(bHealPower)
// skill: 그 스킬에만 붙는 회복량(bSkillHeal). received: 자신이 받는 회복이면 받는 힐 증가(bHealpower2)까지
function skillSpCost(skill,lv,s){
  return getSkillSpCost(typeof skill.spCost==='function'?skill.spCost(lv):skill.spCost,s);
}
function healAmount(p,s,lv,received){
  const base=Math.max(1,Math.floor(((p.baseLv||1)+(s.int||0))/8))*(4+8*lv);
  return Math.floor(base*healPowerMul(s,'힐',received));
}
function healPowerMul(stats,skill,received){
  var c=stats&&stats.itemEffects&&stats.itemEffects.combat; if(!c) return 1;
  return (received?1-(stats.healCut||0)/100:1)*(1+((c.healPower||0)+((c.skillHeal&&c.skillHeal[skill])||0))/100)*(received?1+((c.healRecvPct||0)+((c.skillHealRecv&&c.skillHealRecv[skill])||0))/100:1); // skillHealRecv: bSkillHeal2
}
// 회복 아이템의 HP 회복량(bAddItemHealRate)
function itemHealMul(stats,name){
  var m=stats&&stats.itemEffects&&stats.itemEffects.combat.itemHeal;
  return (m?1+((m['*']||0)+(m[name]||0))/100:1)*(1-(stats&&stats.healCut||0)/100); // 크리티컬 운즈
}

// ══ 장비 파괴와 수리 (원작 skill_break_equip) ══
// 부위: [착용 칸, 막아 주는 케미컬 프로텍션, 파괴 방지 장비·카드 효과]
const GEAR_BREAK={'무기':['무기','cpWeapon','unbreakWeapon'],'갑옷':['갑옷','cpArmor','unbreakArmor'],
  '방패':['방패','cpShield','unbreakShield'],'투구':['투구_상단','cpHelm','unbreakHelm']};
const HARDY_WEAPONS=['도끼','둔기','지팡이','책','풍마수리검','맨손']; // 원작에서 부서지지 않는 무기
const GEAR_REPAIR_ZENY=5000;
function gearName(key){ const it=parseItem(key); return it?getItemDisplayName(it):key; }
// 부서진 장비는 벗겨져 p.brokenGear에 남는다. 부서졌으면 그 장비를 돌려준다
function breakGear(p,s,part,chance,log,random){
  const [slot,guard,flag]=GEAR_BREAK[part], key=p.equip?.[slot];
  if(!key||s.itemEffects?.combat?.[flag]||(part==='무기'&&HARDY_WEAPONS.includes(p.weaponType))) return '';
  if((random||Math.random)()*100>=chance) return '';
  if(p.statusEffects?.[guard]){ log('🛡️ <b>[케미컬 프로텍션]</b> 부서질 뻔한 '+part+josa(part,'을를')+' 지켰습니다.','system'); return ''; }
  delete p.equip[slot];
  (p.brokenGear=p.brokenGear||[]).push({slot,key});
  log('💥 <b>['+part+' 파괴]</b> '+gearName(key)+josa(gearName(key),'이가')+' 부서져 벗겨졌습니다! 수리하기 전에는 찰 수 없습니다.','error');
  return key;
}
function repairMaterial(key){
  const it=parseItem(key)?.base;
  return it?.type==='무기'?['철광석','철','강철','오리데오콘 원석'][(it.weaponLv||1)-1]:'강철';
}
// 고친 장비는 자리가 비어 있으면 다시 차고, 아니면 가방에 넣는다
function restoreGear(p,index){
  const [{slot,key}]=p.brokenGear.splice(index,1), it=parseItem(key).base;
  const clash=slot==='방패'?p.equip['무기']&&isTwoHandedWeapon(parseItem(p.equip['무기']).base):slot==='무기'&&isTwoHandedWeapon(it)&&p.equip['방패'];
  if(!p.equip[slot]&&!clash&&!isBerserk(p)&&!resolveEquipSlot(p,it,slot).blocked){ p.equip[slot]=key; return gearName(key)+' · 다시 착용'; }
  returnGearToBag(p,key);
  return gearName(key)+' · 가방에 넣음';
}
function repairBySkill(p){
  const index=(p.brokenGear||[]).findIndex(g=>p.inventory[repairMaterial(g.key)]>0);
  if(index<0) return '';
  const mat=repairMaterial(p.brokenGear[index].key);
  consumeMats(p,{[mat]:1});
  return restoreGear(p,index)+' ('+mat+' 1개 사용)';
}
function repairByZeny(p,index){
  if(!p.brokenGear?.[index]||(p.zeny||0)<GEAR_REPAIR_ZENY) return '';
  p.zeny-=GEAR_REPAIR_ZENY;
  return restoreGear(p,index)+' (-'+GEAR_REPAIR_ZENY.toLocaleString()+'z)';
}
// 사냥은 멈추지 않는다. 다음 몬스터를 만나기 전에 무기 수리 스킬, 없으면 제니로 고쳐 다시 찬다
function autoRepairGear(p,log){
  if(!p.brokenGear?.length||isBerserk(p)) return;
  const s=calcStats(), skill=DB.skills['무기 수리'], known=getEffectiveSkills(p,s)['무기 수리'];
  while(p.brokenGear.length){
    const sp=skillSpCost(skill,1,s);
    let done=known&&p.sp>=sp?repairBySkill(p):'';
    if(done) p.sp-=sp; else done=repairByZeny(p,0);
    if(!done){
      const now=Date.now();
      if(!(now-G._repairWarnAt<60000)){ G._repairWarnAt=now; log('🔧 부서진 장비 '+p.brokenGear.length+'개를 고치지 못했습니다. 수리비는 하나에 '+GEAR_REPAIR_ZENY.toLocaleString()+'z입니다.','warning'); }
      return;
    }
    log('🔧 <b>[수리]</b> '+done,'system');
  }
}

// ══ 알케미스트 ══
// 바이오 캐니벌라이즈 식물(원작 mob_db). 레벨이 오를수록 강한 식물을 더 적게, 더 짧게 부른다
const PLANTS=[null,
  {name:'만드라고라',emoji:'🌱',atk:[26,35],delay:1768,hit:48,range:4,secs:300},
  {name:'히드라',emoji:'🦑',atk:[22,28],delay:800,hit:54,range:7,secs:240},
  {name:'플로라',emoji:'🌺',atk:[242,273],delay:1432,hit:69,range:3,secs:180},
  {name:'파라사이트',emoji:'🌿',atk:[215,430],delay:864,hit:139,range:8,secs:120},
  {name:'지오그래퍼',emoji:'🌻',atk:[467,621],delay:1308,hit:124,range:3,secs:60}];
function plantMax(lv){ return 6-lv; }
function summonPlant(p,lv){
  const se=p.statusEffects||(p.statusEffects={}), secs=PLANTS[lv].secs;
  const units=se.bioCannon?.lv===lv?se.bioCannon.units:[];
  units.push({left:secs,wait:0});
  se.bioCannon={turns:secs,lv,units,map:G.currentMap};
  return units.length;
}
// 전투 중 1초마다: 사거리 안의 적을 자기 공격 속도로 때린다
function tickPlants(p,DB,log,random=Math.random){
  const se=p.statusEffects, field=se?.bioCannon;
  if(!field) return;
  const plant=PLANTS[field.lv];
  if(!plant||field.map!==G.currentMap){ delete se.bioCannon; return; } // 식물은 심은 곳에 남는다
  let sum=0, hits=0;
  for(const unit of field.units){
    unit.wait+=1000;
    while(unit.wait>=plant.delay){
      unit.wait-=plant.delay;
      const near=G.battles.filter(m=>!m.conceal&&m.currentHp>0&&(m.distance||1)<=plant.range);
      if(!near.length) continue;
      const m=near.reduce((a,b)=>b.currentHp<a.currentHp?b:a);
      m.provoked=true;
      if(!mobHeldBy(m)&&random()*100>=physicalHitRate(plant.hit,mobFlee(m))) continue;
      const raw=plant.atk[0]+Math.floor(random()*(plant.atk[1]-plant.atk[0]+1));
      const damage=elemDmg(DB,'무속성',m,defendedDamage(raw,mobHardDef(m,m.def||0),mobSoftDef(m,m.softDef||0)));
      m.currentHp-=damage; sum+=damage; hits++;
      recordCombatEvent('damage_dealt',{target:m.name,amount:damage,action:'summon',skill:'바이오 캐니벌라이즈'});
    }
    unit.left--;
  }
  if(hits) log(plant.emoji+' <b>['+plant.name+']</b> '+hits+'회 공격 · <span class="hl-dmg">'+sum+'</span> 피해','dmg-dealt');
  field.units=field.units.filter(u=>u.left>0);
  field.turns=Math.max(0,...field.units.map(u=>u.left))+1; // 바로 뒤의 공통 처리에서 1초 줄어든다
}
// 데몬스트레이션: 3×3칸 불길. 무기 공격력의 화속성 피해이며 공격용 카드는 걸리지 않는다
function demonstrationHit(p,s,lv,center,DB){
  const hit=landed('데몬스트레이션',s,G.battles.filter(m=>!groundBlock('데몬스트레이션',m)&&Math.abs((m.distance||1)-center)<=1),lv);
  let sum=0;
  for(const m of hit){
    const damage=elemDmg(DB,'화속성',m,plainPhysicalDamage(skillAttack(p,s,m,DB)*(100+20*lv)/100,m,farShot(s),m.softDef,m.def));
    m.currentHp-=damage; sum+=damage;
  }
  hit.sum=sum;
  return hit;
}
function tickDemonstration(world,p,now,DB,log){
  const field=world?.demonstration;
  if(!field||field.next>now) return;
  const s=calcStats();
  while(field.left>0&&field.next<=now){
    const before=G.battles.map(m=>[m,m.currentHp]), hit=demonstrationHit(p,s,field.level,field.center,DB);
    before.forEach(([m,hp])=>{ if(hp>m.currentHp) recordCombatEvent('damage_dealt',{target:m.name,amount:hp-m.currentHp,action:'skill',skill:'데몬스트레이션'}); });
    if(hit.sum) log('🔥 불길 피해 · '+hit.sum,'dmg-dealt');
    field.left--; field.next+=1000;
  }
  if(field.left<=0) delete world.demonstration;
}
const MINE_REACH=6; // 한 칸 앞에 놓고 주위 5칸이 터진다
function potionPitcherHeal(p,s,lv){
  const it=DB.items[POTION_PITCHER_TIERS.find(t=>t.lv===lv).item], sk=p.skills||{}, sp=it.spMin!=null, [lo,hi]=sp?[it.spMin,it.spMax]:[it.healMin,it.healMax];
  const base=lo+Math.floor(Math.random()*(hi-lo+1));
  const skill=100+(sk['포션 피쳐']||0)*10+(sk['러닝 포션']||0)*5;
  const body=sp?100+(s.int||0)*2:100+(s.vit||0)*2, regen=100+(sk[sp?'SP 회복력 향상':'HP 회복력 향상']||0)*10;
  return {sp,amount:Math.floor(base*skill/100*body/100*regen/100*healPowerMul(s,'포션 피쳐',true))};
}
const CP_SLOTS={cpHelm:['투구_상단','상단 투구'],cpShield:['방패','방패'],cpArmor:['갑옷','갑옷'],cpWeapon:['무기','무기']};
// 쓸 수 없거나 재료만 버리게 되는 때
// 앵콜: 마지막으로 부른 노래를 SP 절반으로 다시 부른다
var SONGS = ['휘파람', '석양의 어쌔신 크로스', '브라기의 시', '이둔의 사과', '불협화음', '흥얼거림', '행운의 키스', '당신을 위한 서비스', '나를 잊지 말아요', '막춤',
  '자장가', '울부짖는 로키', '영원의 혼돈', '불사신 지그프리드', '김서방 돈벌었네', '전장의 북소리', '니벨룽겐의 반지', '심연속으로'];
function holdsInstrument(p) { return p.weaponType === '악기' || p.weaponType === '채찍'; }
function encoreCost(p) {
  var last = p && p.lastSong, song = last && DB.skills[last.name];
  return song ? Math.max(1, Math.floor((typeof song.spCost === 'function' ? song.spCost(last.lv) : song.spCost) / 2)) : 1;
}
function encoreBlock(p) {
  var last = p.lastSong;
  if (!last || !DB.skills[last.name]) return '다시 부를 노래가 없습니다.';
  return ((p.skills && p.skills[last.name]) || 0) < last.lv ? last.name + ' Lv.' + last.lv + '을 배워야 합니다.' : '';
}
function alchemyBlock(name,skill,p,s,t){
  const cp=CP_SLOTS[skill.buffKey], se=p.statusEffects||{};
  const homun=typeof homunSkillBlock==='function'&&homunSkillBlock(name,p);
  if(homun) return homun;
  if(cp) return p.equip?.[cp[0]]?'':cp[1]+josa(cp[1],'을를')+' 착용하세요.';
  if(name==='바이오 캐니벌라이즈'&&se.bioCannon){
    const {lv,units}=se.bioCannon, now=se.bioCannon.map===G.currentMap&&PLANTS[lv]?units.length:0;
    if(now&&lv!==getEffectiveSkills(p,s)[name]) return PLANTS[lv].name+josa(PLANTS[lv].name,'이가')+' 사라진 뒤에 다른 식물을 부를 수 있습니다.';
    if(now>=plantMax(lv)) return PLANTS[lv].name+josa(PLANTS[lv].name,'은는')+' '+plantMax(lv)+'마리까지 부를 수 있습니다.';
  }
  if(name==='데몬스트레이션'&&t){
    if(G.combatWorld?.demonstration) return '불길이 아직 타고 있습니다.';
    if((t.distance||1)>9) return '적이 9칸 안으로 접근해야 합니다.';
  }
  if(name==='스피어 마인'&&t&&(t.distance||1)>MINE_REACH) return '적이 '+MINE_REACH+'칸 안으로 접근해야 합니다.';
  if(name==='무기 수리'){
    if(!p.brokenGear?.length) return '부서진 장비가 없습니다.';
    if(!p.brokenGear.some(g=>p.inventory[repairMaterial(g.key)]>0)) return '수리 재료가 없습니다. (필요: '+repairMaterial(p.brokenGear[0].key)+' 1개)';
  }
  return '';
}
