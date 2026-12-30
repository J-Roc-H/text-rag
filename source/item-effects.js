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
var _ITEM_EFF_SIMPLE_COMBAT_KEYS = [
  'mdef', 'maxHp', 'maxSp', 'hit', 'flee', 'crit', 'aspd',
  'maxHpPct', 'maxSpPct', 'hpRegenPct', 'spRegenPct', 'atkPct',
  'bossAtk', 'dmgReduceAll', 'rangedDmgReduce', 'healBoost', 'castReduction', 'hpDrainSelf',
  // P2-A.5: matkPct/spCostRatePct 둘 다 rAthena additive accumulator(matk_rate/
  // dsprate)와 정확히 같은 방식으로 이 제네릭 루프에 태워 추가 코드 없이 additive
  // 누적 + ledger 기록 + mergeItemEffectsIntoBonus 병합까지 재사용한다.
  'matkPct', 'spCostRatePct', 'physicalDamagePct', 'attackSpCost',
];
var _ITEM_EFF_COUNTER_KEYS = ['raceAtk', 'elemAtk', 'sizeAtk', 'magicRaceAtk', 'raceDmgReduce', 'elemReduce'];

// P0 종료감사: _ITEM_EFF_SIMPLE_COMBAT_KEYS 중 소비처가 없는 키 -> unsupported[] 사유.
// 값 자체는 여전히 정상 집계된다(위 forEach는 그대로 실행); 여기 있는 키만 "집계는 되지만
// 게임에 아무 영향도 주지 않는다"는 사실을 ledger 옆의 unsupported[]에도 남긴다.
var _DEFERRED_SIMPLE_COMBAT_REASONS = {
  healBoost: '소비처 없음(원작검증필요 -- 주는/받는 힐 증가·포션 회복 증가·자연회복 증가 중 의미 미확정)',
  rangedDmgReduce: '소비처 없음(P0-C3 보류 -- 전투 계산에 원거리 판별 메타데이터 부재)',
};

function collectItemEffects(p, DB, parseItem) {
  var fx = makeEmptyItemEffects();
  if (!p || !p.equip || typeof parseItem !== 'function' || !DB || !DB.items) return fx;

  function ledger(entry) { fx.ledger.push(entry); }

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
      fx.combat.defIgnore = true;
      ledger({ source: source, sourceType: sourceType, type: 'combat', key: 'defIgnore', value: true, active: true });
    }
    if (it.noSizePenalty) { // 드레이크 카드 (rAthena bNoSizeFix)
      fx.combat.noSizePenalty = true;
      ledger({ source: source, sourceType: sourceType, type: 'combat', key: 'noSizePenalty', value: true, active: true });
    }
    if (it.magicImmune) {
      fx.combat.magicImmune = true;
      ledger({ source: source, sourceType: sourceType, type: 'combat', key: 'magicImmune', value: true, active: true });
      // P0 종료감사: 소비처 없음 -- 의미 범위(마법피해 0/마법스킬 자체 무효/상태효과까지
      // 무효/버프·힐 마법도 무효?)가 원작 검증 없이 확정 불가(P0-C3 §15에서 이미 보류).
      fx.unsupported.push({ source: source, sourceType: sourceType, label: 'magicImmune: 소비처 없음(원작검증필요 -- 의미 범위 미확정)' });
    }
    if (it.spCostMul) {
      var mulN = Number(it.spCostMul);
      fx.combat.spCostMul *= mulN;
      ledger({ source: source, sourceType: sourceType, type: 'combat', key: 'spCostMul', value: mulN, active: true });
    }
    if (it.armorElement) {
      fx.combat.armorElement = it.armorElement;
      ledger({ source: source, sourceType: sourceType, type: 'combat', key: 'armorElement', value: it.armorElement, active: true });
      // P0 종료감사: 소비처 없음 -- 방어 속성 자체는 집계되지만 calcStats() 반환 객체에도
      // 노출되지 않는다(cardArmorElement 필드가 없음). "방어속성 × 공격속성 상성표"라는
      // elemReduce와는 다른 메커닉이 필요해 P0-C3에서 이미 보류(§16).
      fx.unsupported.push({ source: source, sourceType: sourceType, label: 'armorElement: 소비처 없음(P0-C3 보류 -- elemReduce와 다른 상성표 메커닉 필요)' });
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
      // P0-C5: magicRaceAtk는 값은 정상 집계하지만 소비처가 없다 -- 마법 피해는 30여 개
      // 스킬 각자의 effect() 함수 안에 개별 공식으로 하드코딩돼 있고 공통 마법 피해 계산
      // 지점이 존재하지 않는다. 그 함수들 각각에 종족 배율을 심는 것은 이번 단계가 명시적
      // 으로 금지한 범위(개별 스킬 30~40개를 전부 손대는 것)라 보류했다.
      if (key === 'magicRaceAtk') {
        fx.unsupported.push({ source: source, sourceType: sourceType, label: 'magicRaceAtk: 소비처 없음(P0-C5 보류 -- 공통 마법 피해 계산 지점 부재)' });
      }
    });
    if (it.skillDmg) {
      if (!fx.skill.skillDmg) fx.skill.skillDmg = {};
      Object.entries(it.skillDmg).forEach(function (pair) {
        fx.skill.skillDmg[pair[0]] = (fx.skill.skillDmg[pair[0]] || 0) + Number(pair[1]);
      });
      ledger({ source: source, sourceType: sourceType, type: 'skill', key: 'skillDmg', value: it.skillDmg, active: true });
      // P0-C5: 값은 정상 집계하지만 소비처가 없다 -- 각 스킬은 effect() 안에서 데미지를
      // 계산과 동시에 t.currentHp에 바로 반영하므로, useSkill()/processTurn()이 돌려받는
      // 시점엔 이미 적용이 끝나 있다. 스킬별로 30~40개 함수를 전부 고치거나 damage
      // 계산/적용을 분리하는 엔진을 새로 만들어야 하는데 둘 다 이번 단계가 금지한 범위다.
      fx.unsupported.push({ source: source, sourceType: sourceType, label: 'skillDmg: 소비처 없음(P0-C5 보류 -- 스킬 effect()가 계산과 적용을 함께 하는 구조)' });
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
      // 카드 원작 근거는 있으나(P0-A 교정에서 카드DB로 확인) 엔진에 무기파괴 메커닉 자체가
      // 없어 소비처가 전혀 없다 -- 엔진미지원.
      fx.unsupported.push({ source: source, sourceType: 'card', label: '무기 파괴 방지' });
      ledger({ source: source, sourceType: 'card', type: 'unsupported', label: '무기 파괴 방지', active: false });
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

  Object.keys(p.equip).forEach(function (eqKey) {
    var itemName = p.equip[eqKey];
    if (!itemName) return;
    var parsed = parseItem(itemName);
    if (!parsed || !parsed.base) return;
    var base = parsed.base;

    if (_itemEffIsPending(base)) {
      fx.pending.push({ source: itemName, reason: '_pendingVerification' });
      ledger({ source: itemName, sourceType: 'equipment', type: 'pending', reason: '_pendingVerification', active: false });
    } else {
      collectSimpleFields(base, itemName, 'equipment');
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
        collectSimpleFields(card, cardKey, 'card');
        collectCardEffectObject(card, cardKey);
        // 꽂힌 장비의 제련도 1당 능력치 (세이렌 윈저 카드: rAthena bStr,getrefine()-6)
        Object.entries(card.refineStat || {}).forEach(function (pair) {
          var n = Number(pair[1]) * (parsed.refine || 0);
          if (!n) return;
          fx.stat[pair[0]] += n;
          ledger({ source: cardKey, sourceType: 'card', type: 'stat', key: pair[0], value: n, active: true });
        });
        collectLegacyDirectFields(card, cardKey);
      });
    }
  });

  // 레거시 경로 전체 → proc 경로 전체 순서로 합친다(원본 processTurn의 두 별도 루프 순서와
  // 동일 -- 위 onHitEvent 주석 참조). 각 버퍼 내부는 이미 장비→카드 순서 그대로다.
  fx.events.onHit = onHitLegacyBuffer.concat(onHitProcBuffer);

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
  if (fx.combat.defIgnore) bonus.defIgnore = true;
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
  var all = stats.cardDmgReduceAll;
  if (all) result *= (1 - all / 100);
  var raceMap = stats.cardRaceDmgReduce;
  if (raceMap && ctx.attackerRace != null && raceMap[ctx.attackerRace]) {
    result *= (1 - raceMap[ctx.attackerRace] / 100);
  }
  var elemMap = stats.cardElemReduce;
  if (elemMap && ctx.element != null && elemMap[ctx.element]) {
    result *= (1 - elemMap[ctx.element] / 100);
  }
  return result;
}

// isStatusImmune(status, stats)는 collectItemEffects가 이미 정규화해 둔
// stats.cardImmune(문자열 배열, DB.statusEffects 정본 키 -- poison/stun/freeze/stone/
// curse/blind/silence/sleep/bleeding/chaos)만 본다. DB.items를 다시 읽지 않는다.
// _pendingVerification 표시 면역 효과는 collectItemEffects 단계에서 애초에
// stats.cardImmune에 들어가지 않으므로(파이프라인 구조상 도달 불가), 여기서 별도로
// pending을 걸러낼 필요가 없다.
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
// 단위/결합 방식은 db-items.json에 dropBonus를 쓰는 항목이 0건이라 실제 데이터로 확정할 수
// 없다 -- 대신 이 엔진에 이미 존재하는 유일한 "dropBonus"라는 이름의 소비처인 부자킴
// (richManKim) 버프를 그대로 따른다: `p.statusEffects.richManKim={..., dropBonus:slv*0.05}`로
// 만들어지고, rollDrops()에서 `(isCard?set.cardRate:set.dropRate) + rich` 형태로 카드/일반
// 드롭 구분 없이 그 rate 항에 직접 더해진다. 즉 이 필드는 이미 "0.05 = +5%p" 같은 소수
// 가산값이고, 카드 여부와 무관하게 같은 항에 합류하는 것이 기존 유일한 선례다 -- 이것은
// TextRAG canonical rule이 아니라 이미 코드에 있는 사실이며, item dropBonus는 이름이 같은
// 값이므로 그 사실을 그대로 물려받는다. 여러 소스가 있으면 richManKim 자신의 스타일(단일
// 가산항)대로 합산한다 -- 곱연산으로 새로 설계하지 않는다.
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

// 카드 종족/속성/크기/보스 배율 -- 기존 평타 raceMul에 이미 더해지던 4줄 그대로.
// target(t)에 없는 정보(예: race 미지정 몬스터)는 자동으로 미적용된다(추정하지 않음).
function applyOutgoingRaceElemSizeBossAtk(mul, target, stats) {
  if (!stats || !target) return mul;
  if (stats.cardRaceAtk && target.race && stats.cardRaceAtk[target.race]) mul += stats.cardRaceAtk[target.race] / 100;
  if (stats.cardElemAtk && stats.cardElemAtk[target.element]) mul += stats.cardElemAtk[target.element] / 100;
  if (stats.cardSizeAtk && stats.cardSizeAtk[target.size]) mul += stats.cardSizeAtk[target.size] / 100;
  if (stats.cardBossAtk && target.isMvp) mul += stats.cardBossAtk / 100;
  return mul;
}

// ATK% -- 기존 cardAtkMul 그대로. 10=10%(퍼센트 값, 형제 필드 atkPct와 같은 관례).
function getOutgoingAtkPctMul(stats) {
  return 1 + ((stats && stats.cardAtkPct) || 0) / 100;
}

// DEF 무시 -- 기존 effSoftDef/effHardDef 그대로. soft/hard DEF를 완전히 0으로 만드는 전부
// 아니면 전무(all-or-nothing) 방식이며(부분 무시 아님), 이 기존 동작을 그대로 옮긴다.
function getOutgoingDefIgnore(target, stats) {
  var ignore = !!(stats && stats.cardDefIgnore);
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
var ITEM_EFFECT_STATUS_EMOJI = {
  stun: '💫', poison: '☠️', sleep: '💤', freeze: '🧊',
  blind: '🌑', silence: '🤐', curse: '👻', bleed: '🩸',
};

function triggerItemEffects(eventName, context, events) {
  if (!events || !events.length) return;
  var log = context.log || function () {};
  var random = context.random || Math.random;
  events.forEach(function (evt) {
    if (eventName === 'onHit') _triggerOnHitEvent(context, evt, log, random);
    else if (eventName === 'onKill') _triggerOnKillEvent(context, evt, log);
    // onDamaged/onTick: 현재 실행 데이터/소비처가 없다 -- P0-C 후속 단계.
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
      if (random() < evt.chance) {
        if (!t.statusEffects) t.statusEffects = {};
        t.statusEffects[evt.se] = evt.turns;
        var emoji = ITEM_EFFECT_STATUS_EMOJI[evt.se] || '⚡';
        log('🃏 <b>[' + evt.source + ']</b> ' + emoji + ' ' + evt.se + ' 부여! (' + evt.turns + '턴)', 'system');
      }
      break;
    case 'lifesteal':
      // 원본 가드(chance&&spRate)는 이미 collectCardEffectObject가 이벤트를 만들 때
      // 확인했으므로, 이벤트가 존재하면 항상 random() 1회 호출.
      if (random() < evt.chance) {
        var spGain = Math.floor(context.damage * evt.spRate);
        p.sp = Math.min(p.maxSp, p.sp + spGain);
        log('🃏 <b>[' + evt.source + ']</b> SP 흡수 <span class="hl-dmg">+' + spGain + '</span>', 'system');
      }
      break;
    case 'hpDrain':
      // 원본: c.hpDrain이 존재하면(=이벤트 존재) 항상 random() 1회 호출.
      if (random() < evt.rate) {
        var h = Math.floor(context.damage * evt.pct);
        p.hp = Math.min(p.maxHp, p.hp + h);
        if (h > 0) log('🩸 <b>[흡혈]</b> HP <span style="color:#27ae60">+' + h + '</span>', 'heal');
      }
      break;
    case 'spDrain':
      if (random() < evt.rate) {
        var sp2 = Math.floor(context.damage * evt.pct);
        p.sp = Math.min(p.maxSp, p.sp + sp2);
        if (sp2 > 0) log('💜 <b>[SP흡수]</b> SP <span style="color:#3498db">+' + sp2 + '</span>', 'system');
      }
      break;
    case 'inflict':
      // 원본은 stun/confusion/random_debuff 각각 자기 하위 필드가 있을 때만 random()을
      // 부른다(세 필드가 모두 있으면 최대 3~4회 호출) -- 하위 필드 존재 여부로 개별 가드.
      if (evt.stun && random() < evt.stun) {
        if (!t.statusEffects) t.statusEffects = {};
        t.statusEffects.stun = 3;
        log('⚡ <b>[스턴]</b> ' + t.name + ' 스턴!', 'system');
      }
      if (evt.confusion && random() < evt.confusion) {
        if (!t.statusEffects) t.statusEffects = {};
        t.statusEffects.confusion = 5;
        log('😵 <b>[혼란]</b> ' + t.name + ' 혼란!', 'system');
      }
      if (evt.random_debuff && random() < evt.random_debuff) {
        var dbs = ['stun', 'silence', 'sleep', 'blind', 'confusion'];
        var d = dbs[Math.floor(random() * dbs.length)];
        if (!t.statusEffects) t.statusEffects = {};
        t.statusEffects[d] = 3;
        log('💀 <b>[로드오브데스]</b> ' + t.name + ' [' + d + ']!', 'system');
      }
      break;
    case 'autoSpell':
      // 원본: c.autoSpell이 존재하면 항상 random() 1회 호출(rate는 ||0 폴백).
      if (random() < (evt.rate || 0)) {
        var sk = context.DB && context.DB.skills && context.DB.skills[evt.skill];
        if (sk && sk.effect) {
          var r = sk.effect(p, context.stats, t, evt.lv);
          if (r) log('✨ <b>[오토스펠]</b> ' + r.msg, 'crit');
        }
      }
      break;
    default:
      break;
  }
}


// rAthena pre-RE e985006: bAddClass applies to weapon damage; penetration replaces
// ordinary DEF reduction with (hard DEF + soft DEF)/100. Critical hits do not pierce.
function physicalCardDamage(raw,target,stats,softDef,hardDef,allowRatio){
  var c=stats&&stats.itemEffects&&stats.itemEffects.combat||{};
  var boosted=raw*(1+(c.physicalDamagePct||0)/100);
  if(c.defRatioAttack && allowRatio!==false && !stats.cardDefIgnore){
    return Math.max(1,Math.floor(boosted*(Math.min(100,target.def||0)+(target.softDef||0))/100));
  }
  return Math.max(1,Math.floor((boosted-softDef)*(1-(hardDef||0)/100)));
}
function normalWeaponDamage(p,s,t,se,DB,isC){
  let wElem = p.weaponElement || '무속성';
  // 크기 페널티: 무기 종류 × 몬스터 크기
  // 페코페코 기수: 창 크기패널티 무시
  let effWeaponType = (s.pecoRider && p.weaponType==='창') ? '창(페코)' : (p.weaponType||'맨손');
  let szTable = DB.sizeMatrix[p.weaponType||'맨손'] || DB.sizeMatrix['맨손'];
  // 페코페코 기수이면 크기페널티 100%로 고정
  if(s.pecoRider && p.weaponType==='창') szTable = {'소형':100,'중형':100,'대형':100};
  let szP = ((szTable[t.size] ?? 100)) / 100;
  // 웨폰 퍼펙션: 크기 패널티 무시
  let wpNegated = false;
  if(p.statusEffects?.weaponPerfect && szP !== 1){ szP = 1; wpNegated = true; }
  if(s.itemEffects?.combat?.noSizePenalty) szP = 1; // 드레이크 카드
  let elRow = DB.elementMatrix[wElem] || DB.elementMatrix['무속성'];
  let elM = ((elRow[t.element] ?? 100)) / 100;
  // 원작 피해 공식
  // 앞뎀(STR 기반) + 뒷뎀(무기ATK) → 크기패널티 → 속성배율 → 저주디버프
  // → softDef 감산 → (1 - hardDef/100) 곱산 → 크리 1.4배
  let curseMul = se.curse ? 0.75 : 1;
  // C. 종족 특화 데미지: 데몬 베인(암/불사), 비스트 베인(지속/화속)
  let raceMul=1;
  { let dbLv=(p.skills&&p.skills["데몬 베인"])||0;
    let bbLv=(p.skills&&p.skills["비스트 베인"])||0;
    if(dbLv>0&&(t.element==='암속성'||t.element==='불사속성')) raceMul+=dbLv*0.05;
    if(bbLv>0&&(t.element==='지속성'||t.element==='화속성'||t.element==='풍속성')) raceMul+=bbLv*0.04;
  }
  // 드래고놀로지: 용속성 몬스터 추가 피해
  { let dgLv=(p.skills&&p.skills["드래고놀로지"])||0;
    if(dgLv>0&&t.element==='용속성') raceMul+=dgLv*0.1;
  }
  // 카드 종족/속성/크기/보스 배율 (P0-C5: item-effects.js로 이동, 계산 순서/반올림
  // 위치는 그대로 -- rawAtk 계산 직전, DEF 감산 이전에서만 호출)
  raceMul = applyOutgoingRaceElemSizeBossAtk(raceMul, t, s);
  let cardAtkMul = getOutgoingAtkPctMul(s);
  // 방어 무시 (원령무사 카드)
  let _defIgnore = getOutgoingDefIgnore(t, s);
  let effSoftDef = _defIgnore.softDef;
  let effHardDef = _defIgnore.hardDef;
  let rawAtk = Math.floor((s.baseAtk + s.weaponAtk) * szP * elM * curseMul * raceMul * cardAtkMul);
  let tot = physicalCardDamage(rawAtk,t,s,effSoftDef,effHardDef,!isC);
  if(isC) tot = Math.floor(tot * 1.4);

  return {tot,rawAtk,effSoftDef,effHardDef,szP,elM,wpNegated};
}
// Trigger once per successful physical attack, never recursively from an auto-spell.
function triggerWeaponCardHit(p,s,t,DB,log,includeAutoSpell){
  var c=s.itemEffects&&s.itemEffects.combat||{};
  if(c.attackSpCost) p.sp=Math.max(0,p.sp-c.attackSpCost);
  if(includeAutoSpell){
    var events=(s.itemEffects&&s.itemEffects.events.onHit||[]).filter(e=>e.kind==='autoSpell' && e.onPhysicalSkill);
    triggerItemEffects('onHit',{player:p,target:t,stats:s,DB:DB,log:log},events);
  }
}
