// TextRAG companion v1 — 펫(1단계)·호문쿨루스(4단계)가 함께 쓰는 동반자 틀.
// 설계: 볼트 02_Dev/App/Text_Rag/데이터베이스/설계_펫·호문쿨루스_v0.1 · 계획_펫1단계_v0.1 (DEVREF-E P3-10).
// 데이터: DB.pets(source/data/db-pets.json, rAthena pre-re pet_db) · DB.petTalk(db-pet-talk.json).
// 원칙: 자동사냥을 멈추거나 귀환시키지 않는다 · 먹이가 없으면 친밀도는 멈출 뿐 떨어지지 않는다.
// 전역 함수 선언으로 둔다(var 포함) — template.html 본문과 Node vm 테스트가 같은 이름으로 부른다.

var COMPANION_STAGE_NAMES = ['어색함', '서먹함', '보통', '친함', '절친'];

function companionConstants() {
  return (typeof DB !== 'undefined' && DB.pets && DB.pets.constants) || {};
}
function companionPetData(key) {
  return (typeof DB !== 'undefined' && DB.pets && DB.pets.pets && DB.pets.pets[key]) || null;
}

// 세이브 보강 — 난수·시각 호출 금지 (normalizeSave 규칙)
function companionNormalize(p) {
  if (!p) return;
  let c = p.companions;
  if (!c || typeof c !== 'object' || Array.isArray(c)) c = p.companions = {};
  if (!('pet' in c)) c.pet = null;
  if (!('starterOffer' in c)) c.starterOffer = null;
  if (!c.advice || typeof c.advice !== 'object') c.advice = { on: true, quietUntil: 0, lastSaid: {} };
  if (!c.advice.lastSaid || typeof c.advice.lastSaid !== 'object') c.advice.lastSaid = {};
  if (!Array.isArray(c.eggs)) c.eggs = [];
  if (!c.autoTame || typeof c.autoTame !== 'object') c.autoTame = {};
  // 펫이 끼고 있는 장신구도 이름표를 따른다. 안 그러면 뺄 때 없는 아이템이 된다
  if (c.pet && typeof c.pet.equip === 'string' && typeof migrateItemKey === 'function') c.pet.equip = migrateItemKey(c.pet.equip);
  companionRenameItems(p);
  companionReclaimAccessories(p);
  companionRefundDeferredSkills(p);
  // 튜토리얼을 이미 마친 세이브: 「첫 동료」를 받을 수 있게 연다 (알 굴림은 수락할 때)
  if (p.quests && p.quests.tut_05 && p.quests.tut_05.state === 'done' && !p.quests.tut_06 && !companionHasStarter(p)
      && typeof TUTORIAL_QUESTS !== 'undefined' && TUTORIAL_QUESTS.tut_06) {
    p.quests.tut_06 = { state: 'available', count: 0 };
  }
}

// 호문쿨루스 차수 전까지 미룬 알케미스트 스킬(DB.skills[*].deferred)을 이미 배운 세이브: 쓴 포인트를 돌려주고 지운다.
// 지운 뒤엔 다시 찾을 게 없으므로 여러 번 불러도 한 번만 돌려준다. 알림은 접속 중 타이머가 한 번 띄운다(refundNotice).
function companionRefundDeferredSkills(p) {
  const skills = typeof DB !== 'undefined' && DB.skills;
  if (!skills || !p.skills || typeof p.skills !== 'object') return 0;
  let points = 0;
  const names = [];
  Object.keys(p.skills).forEach((name) => {
    const sk = skills[name];
    if (!sk || !sk.deferred) return;
    const lv = Math.max(0, Math.floor(Number(p.skills[name]) || 0));
    points += lv;
    if (lv > 0) names.push(name);
    delete p.skills[name];
    if (p.skillToggles) delete p.skillToggles[name];
  });
  Object.keys(p.hotbar || {}).forEach((k) => {
    const slot = p.hotbar[k];
    if (slot && slot.type === 'skill' && skills[slot.name] && skills[slot.name].deferred) delete p.hotbar[k];
  });
  if (p.statusEffects) delete p.statusEffects.homunculus;  // 껍데기 「콜 호문클루스」가 세우던 아이콘
  if (points > 0) {
    p.skillPoints = (Number(p.skillPoints) || 0) + points;
    const c = p.companions;
    c.refundNotice = { points: ((c.refundNotice && c.refundNotice.points) || 0) + points,
      names: ((c.refundNotice && c.refundNotice.names) || []).concat(names) };
  }
  return points;
}
function companionShowRefundNotice(p) {
  const n = p && p.companions && p.companions.refundNotice;
  if (!n) return;
  delete p.companions.refundNotice;
  if (typeof log === 'function') log(`🧬 닫아 두었던 스킬(${n.names.join('·')})에 쓴 포인트 <b>${n.points}점</b>을 돌려드렸습니다. 호문쿨루스 스킬은 지금 배울 수 있습니다.`, 'system');
  if (typeof notify === 'function') notify(`스킬 포인트 ${n.points} 환불`, 'gold');
}

// 첫 동료에게 딸려 주는 먹이 (설계자 판단 2026-12-11: 하루 5~6개 -> 이틀쯤, 그사이 먹이 구하는 곳을 익힌다)
var COMPANION_STARTER_FOOD = 10;
function companionGiveStarterFood(p, key) {
  const food = (companionPetData(key) || {}).food;
  if (!food || !(COMPANION_STARTER_FOOD > 0)) return 0;
  if (!p.inventory) p.inventory = {};
  p.inventory[food] = (p.inventory[food] || 0) + COMPANION_STARTER_FOOD;
  if (typeof log === 'function') log(`🎁 ${food} ${COMPANION_STARTER_FOOD}개를 함께 받았다.`, 'loot');
  return COMPANION_STARTER_FOOD;
}

function companionCreatePet(key, nowMs) {
  const d = companionPetData(key) || {};
  const k = companionConstants();
  const start = d.intimacy && d.intimacy.start != null ? d.intimacy.start : 250;
  return { key, intimacy: start, hunger: k.hungerStart != null ? k.hungerStart : 100, lastAt: nowMs };
}

// 친밀도 -> 0(어색함)~4(절친). rAthena pet.hpp e_pet_intimate_level 경계.
function companionStage(intimacy) {
  const s = companionConstants().stages || [1, 100, 250, 750, 910, 1000];
  if (intimacy >= s[4]) return 4;
  if (intimacy >= s[3]) return 3;
  if (intimacy >= s[2]) return 2;
  if (intimacy >= s[1]) return 1;
  return 0;
}

// lastAt부터 nowMs까지 펫 시간을 진행한다. 지난 시각(nowMs <= lastAt)이면 아무것도 하지 않는다 —
// 방치 정산의 헤드리스 표본은 시계를 과거로 돌리므로, 정산 전에 실제 시각으로 한 번만 진행한다.
// 남은 자투리 시간은 lastAt에 남겨 다음 호출로 넘긴다(쪼개 불러도 한 번에 부른 것과 같다).
function companionAdvance(p, nowMs) {
  const out = { fed: 0, stageFrom: 0, stageTo: 0 };
  const pet = p && p.companions && p.companions.pet;
  if (!pet) return out;
  out.stageFrom = out.stageTo = companionStage(pet.intimacy);
  const d = companionPetData(pet.key);
  if (!d || !(d.fullness > 0) || !(d.hungryDelaySec > 0) || !(nowMs > pet.lastAt)) return out;
  const k = companionConstants();
  const tickMs = d.hungryDelaySec * 1000 * (k.hungryDelayRate > 0 ? k.hungryDelayRate : 1);  // 방치형 속도 배율
  const ticks = Math.floor((nowMs - pet.lastAt) / tickMs);
  if (ticks <= 0) return out;
  const feedAt = k.feedAt != null ? k.feedAt : 25;
  const fullGainMax = k.fullGainMaxHunger != null ? k.fullGainMaxHunger : 75;
  const inc = d.hungerIncrease || 20;
  const fed = (d.intimacy && d.intimacy.fed) || 0;
  const inv = p.inventory || (p.inventory = {});
  for (let i = 0; i < ticks; i++) {
    pet.hunger = Math.max(0, pet.hunger - d.fullness);
    if (pet.hunger <= feedAt && d.food && (inv[d.food] || 0) > 0) {
      inv[d.food] -= 1;
      if (inv[d.food] <= 0) delete inv[d.food];
      // 자동 급식은 늘 75 이하(알맞을 때)에만 먹이므로 원작 전량 상승만 일어난다
      const gain = pet.hunger <= fullGainMax ? fed : Math.max(1, Math.floor(fed / 2));
      pet.intimacy = Math.min(1000, pet.intimacy + gain);
      pet.hunger = Math.min(100, pet.hunger + inc);
      out.fed++;
    }
  }
  pet.lastAt += ticks * tickMs;
  out.stageTo = companionStage(pet.intimacy);
  return out;
}

// 방치 요약 한 줄 (awaySummaryLines가 summary.companion으로 받는다). 펫이 없으면 ''.
function companionAwaySummaryLine(p, res) {
  const pet = p && p.companions && p.companions.pet;
  if (!pet || !res) return '';
  const d = companionPetData(pet.key) || {};
  const food = d.food || '먹이';
  const left = ((p.inventory || {})[food]) || 0;
  let line = `🐾 <b>${d.name || pet.key}</b>: ${food} ${res.fed || 0}개 먹음`;
  if (res.stageTo != null && res.stageFrom != null && res.stageTo !== res.stageFrom) {
    line += ` · ${COMPANION_STAGE_NAMES[res.stageFrom]} → ${COMPANION_STAGE_NAMES[res.stageTo]}`;
  }
  line += ` (${food} ${left}개 남음)`;
  if (!left && pet.hunger <= 0) line += ' · 먹이가 떨어져 친밀도가 멈춰 있음';
  return line;
}

// ── 「첫 동료」: 첫 알 3개 (설계 §6-1, 사용자 확정 2026-11-20) ─────────────────────────────
var COMPANION_TIER_WEIGHTS = [['low', 0.40], ['mid', 0.30], ['high', 0.20], ['rare', 0.10]];
var COMPANION_TIER_LABELS = { low: '저레벨', mid: '중레벨', high: '고레벨', rare: '초희귀 ✨' };
var COMPANION_SWAP_MS = 24 * 3600 * 1000;   // 고르지 않은 알을 노인이 맡아 두는 기간 (실제 시간, 방치 포함)
var COMPANION_ELDER = '친절한 노인';

function companionElderSay(text) { if (typeof log === 'function') log(`🧓 ${COMPANION_ELDER}: "${text}"`, 'npc'); }

// 알마다 레벨대를 독립으로 굴리고, 그 레벨대에서 아직 안 뽑힌 펫 중 하나 (3개 사이 중복 없음)
function companionRollStarter(rng) {
  rng = rng || Math.random;
  const pool = {};
  Object.keys((DB.pets && DB.pets.pets) || {}).forEach((k) => {
    const t = DB.pets.pets[k].tier;
    if (t) (pool[t] = pool[t] || []).push(k);
  });
  const picked = [];
  for (let i = 0; i < 3; i++) {
    let r = rng(), tier = COMPANION_TIER_WEIGHTS[COMPANION_TIER_WEIGHTS.length - 1][0];
    for (const [t, w] of COMPANION_TIER_WEIGHTS) { if (r < w) { tier = t; break; } r -= w; }
    let cand = (pool[tier] || []).filter((k) => !picked.includes(k));
    if (!cand.length) cand = Object.values(pool).flat().filter((k) => !picked.includes(k));
    picked.push(cand[Math.floor(rng() * cand.length)]);
  }
  return picked;
}

// 「첫 동료」 시작: 퀘스트를 진행 중으로 두고 굴림을 저장(다시 열어도 같은 알 셋), 화면이 있으면 고르기 창
function companionBeginStarter(p, rng) {
  if (!p) return;
  companionNormalize(p);
  if (companionHasStarter(p)) return;
  if (!p.quests) p.quests = {};
  if (!p.quests.tut_06 || p.quests.tut_06.state !== 'done') p.quests.tut_06 = { state: 'active', count: 0 };
  if (!Array.isArray(p.companions.starterRoll) || p.companions.starterRoll.length !== 3) {
    p.companions.starterRoll = companionRollStarter(rng);
  }
  if (typeof window !== 'undefined') companionWhenModalFree(() => companionOpenStarterModal(p));
}

function companionChooseStarter(p, key, nowMs) {
  const c = p && p.companions;
  if (!c || companionHasStarter(p) || !Array.isArray(c.starterRoll) || !c.starterRoll.includes(key)) return false;
  companionReturnToEgg(p, nowMs);   // 첫 동료를 받기 전에 길들인 펫을 데리고 있었다면 알로 넣는다
  c.pet = companionCreatePet(key, nowMs);
  c.starterOffer = { eggs: c.starterRoll.filter((k) => k !== key), expiresAt: nowMs + COMPANION_SWAP_MS, swapped: false };
  delete c.starterRoll;
  if (p.quests && p.quests.tut_06) p.quests.tut_06.state = 'done';
  const d = companionPetData(key) || {};
  const nm = d.name || key;
  if (typeof log === 'function') log(`🥚 알이 흔들리더니… <b>${nm}</b>${companionJosa(nm, '이', '가')} 껍데기를 깨고 나왔다!`, 'level-up');
  companionElderSay('고르지 않은 알 둘은 내가 맡아 두지. 다음에 빨리 다시 오면 바꿔 주겠네. 다만 언제 누가 가져갈지는 모르겠군.');
  companionElderSay(`이건 그 녀석이 좋아하는 ${d.food || '먹이'}일세. 배고파하면 알아서 먹을 걸세.`);
  companionGiveStarterFood(p, key);
  if (typeof notify === 'function') notify(`첫 동료: ${d.name || key}`, 'gold');
  return true;
}

// 노인을 찾아갔을 때: 'offer'(바꿀 수 있음) · 'expired'(다른 모험가가 골라 감, 맡긴 알 지움) · 'none'
function companionVisitElder(p, nowMs) {
  const c = p && p.companions, o = c && c.starterOffer;
  if (!o) return 'none';
  if (nowMs > o.expiresAt) {
    c.starterOffer = null;
    if (o.swapped) return 'none';
    companionElderSay('미안하네. 맡아 둔 알은 다른 모험가가 골라 갔다네. 지금 그 녀석과 잘 지내 보게.');
    return 'expired';
  }
  return o.swapped || !companionHasStarter(p) ? 'none' : 'offer';
}

function companionSwapStarter(p, key, nowMs) {
  const c = p && p.companions, o = c && c.starterOffer;
  if (!o || o.swapped || nowMs > o.expiresAt || !o.eggs.includes(key) || !companionHasStarter(p)) return false;
  // 거둬 가는 것은 첫 펫뿐이다 — 지금 다른 펫을 데리고 있으면 알 보관함의 첫 펫을 바꾼다
  const active = companionIsStarter(c.pet), at = active ? -1 : c.eggs.findIndex((e) => e.starter === true);
  const old = active ? c.pet : c.eggs[at];
  const oldFood = (companionPetData(old.key) || {}).food;
  if (old.equip) companionGiveItem(p, old.equip);
  o.eggs = o.eggs.filter((k) => k !== key).concat(old.key);
  if (active) c.pet = companionCreatePet(key, nowMs);
  else { c.eggs.splice(at, 1); companionAddEgg(p, key).starter = true; }
  o.swapped = true;
  const d = companionPetData(key) || {};
  companionElderSay(`그래, ${d.name || key} 쪽이 마음에 들었나 보군. 바꿔 주겠네. 이번이 마지막일세.`);
  const nm = d.name || key;
  if (typeof log === 'function') log(`🥚 <b>${nm}</b>${companionJosa(nm, '이', '가')} 새 동료가 되었다!`, 'level-up');
  if (d.food && d.food !== oldFood) companionGiveStarterFood(p, key);  // 먹이가 같으면 앞서 받은 걸 그대로 먹는다
  return true;
}

// ── 화면 (브라우저 전용) ────────────────────────────────────────────────────────────────
function companionWhenModalFree(fn) {
  let tries = 0;
  const go = () => {
    const ov = document.getElementById('modal-overlay');
    if (ov && ov.classList.contains('open') && tries++ < 240) { setTimeout(go, 500); return; }
    fn();
  };
  setTimeout(go, 300);
}
function companionEggCard(key) {
  const d = companionPetData(key) || {};
  const talk = (typeof DB !== 'undefined' && DB.petTalk && DB.petTalk.pets && DB.petTalk.pets[key]) || {};
  return `<div style="border:1px solid var(--border);border-radius:6px;padding:8px 10px;margin:6px 0">
    <b>🥚 ${d.name || key}</b> <span style="font-size:11px;color:var(--text-dim)">${COMPANION_TIER_LABELS[d.tier] || ''} · Lv ${d.lv || '?'}</span>
    <div style="font-size:11px;margin-top:3px">${talk.persona || ''}</div>
    <div style="font-size:11px;color:var(--text-dim);margin-top:2px">먹이: ${d.food || '—'}</div></div>`;
}
function companionOpenStarterModal(p) {
  const roll = p && p.companions && p.companions.starterRoll;
  if (!roll || companionHasStarter(p) || typeof openModal !== 'function') return;
  const body = `<div style="font-size:12px;line-height:1.6">「혼자 다니는 모험은 쓸쓸한 법이지. 알 셋 중 하나를 데려가게.」<br>
    <span style="font-size:11px;color:var(--text-dim)">고르지 않은 알은 ${COMPANION_ELDER}이 맡아 둡니다. 24시간 안에 노인을 찾아가면 한 번 바꿀 수 있습니다.</span></div>`
    + roll.map(companionEggCard).join('');
  openModal('🥚 첫 동료', body, roll.map((k) => ({
    label: `🥚 ${(companionPetData(k) || {}).name || k}`,
    action: () => { companionChooseStarter(p, k, Date.now()); if (typeof saveLocal === 'function') saveLocal(); if (typeof updateUI === 'function') updateUI(); },
  })));
}
function companionOpenSwapModal(p) {
  const o = p && p.companions && p.companions.starterOffer;
  if (!o || typeof openModal !== 'function') return;
  const left = Math.max(0, Math.ceil((o.expiresAt - Date.now()) / 3600000));
  openModal('🥚 맡겨 둔 알', `<div style="font-size:12px">「어느 쪽으로 바꾸겠나? 한 번뿐일세.」 <span style="font-size:11px;color:var(--text-dim)">(남은 시간 약 ${left}시간)</span></div>`
    + o.eggs.map(companionEggCard).join(''),
    o.eggs.map((k) => ({ label: `🥚 ${(companionPetData(k) || {}).name || k}`, action: () => {
      companionSwapStarter(p, k, Date.now()); if (typeof saveLocal === 'function') saveLocal(); if (typeof updateUI === 'function') updateUI();
    } })).concat([{ label: '지금 펫과 지낼게요', action: () => {} }]));
}
// 노인 대화(actor-interaction.js aiRenderActor)에 붙는 행동
function companionElderActions(name, p, addAction) {
  if (!p || !name || name.indexOf(COMPANION_ELDER) !== 0) return;
  companionNormalize(p);
  const c = p.companions;
  if (!companionHasStarter(p) && Array.isArray(c.starterRoll) && p.quests && p.quests.tut_06 && p.quests.tut_06.state === 'active') {
    addAction('🥚 데워 둔 알 셋 중 하나를 고른다', 'primary', () => companionOpenStarterModal(p));
  }
  if (companionVisitElder(p, Date.now()) === 'offer') {
    const left = Math.max(0, Math.ceil((c.starterOffer.expiresAt - Date.now()) / 3600000));
    addAction(`🥚 맡겨 둔 알로 바꾼다 (약 ${left}시간 남음)`, 'service', () => companionOpenSwapModal(p));
  }
}

// ── 말하기 통로 (조언·일상 대사 공용, 호문쿨루스도 이 통로를 쓴다) ─────────────────────────────
var COMPANION_REAL_NOW = Date.now;          // 방치 정산 헤드리스는 Date.now를 바꿔 끼운다 -> 그동안 침묵
var COMPANION_QUIET_MS = 4 * 60 * 1000;     // 급하지 않은 조언 뒤 공용 쉼 (설계자 판단, 파이 수호령 3~5분의 가운데)
var COMPANION_SAME_KEY_MS = 5 * 60 * 1000;  // 같은 조언 최소 간격
var COMPANION_TALK_MS = 10 * 60 * 1000;     // 같은 일상 대사 사건 최소 간격
var COMPANION_HIT_MIN = 80;                 // 내 명중률이 이보다 낮으면 "부족" (설계자 판단)
var COMPANION_MOB_HIT_MAX = 60;             // 몬스터가 나를 맞히는 확률이 이보다 높으면 "부족" (설계자 판단)
var COMPANION_HUNT_OK_SHARE = 0.7;          // 사냥터로 권하려면 출현의 이 비율 이상이 "부족 없음" (설계자 판단)
var COMPANION_HEAVY_HIT = 0.08;             // …단, 한 대가 최대 체력의 8% 이상일 때만 (포링에게 자주 맞는 건 문제가 아니다)

function companionIsReplay() { return typeof window !== 'undefined' && Date.now !== COMPANION_REAL_NOW; }
function companionPetName(p) {
  const pet = p && p.companions && p.companions.pet;
  return pet ? ((companionPetData(pet.key) || {}).name || pet.key) : '';
}
// 친밀도 단계 -> 조언 정보량: hint(어색함·서먹함) · kind(보통) · direct(친함·절친)
function companionAdviceLevel(p) {
  const st = companionStage(p.companions.pet.intimacy);
  return st >= 3 ? 'direct' : st === 2 ? 'kind' : 'hint';
}

function companionSay(p, key, text, opt) {
  opt = opt || {};
  const c = p && p.companions;
  if (!c || !c.advice || !c.advice.on || companionIsReplay()) return false;
  const now = opt.now != null ? opt.now : Date.now();
  const last = c.advice.lastSaid[key];
  if (last != null && now - last < (opt.everyMs != null ? opt.everyMs : COMPANION_SAME_KEY_MS)) return false;
  if (!opt.urgent && now < (c.advice.quietUntil || 0)) return false;
  c.advice.lastSaid[key] = now;
  if (!opt.urgent) c.advice.quietUntil = now + COMPANION_QUIET_MS;
  c.advice.lastAdviceAt = now;
  if (typeof log === 'function') log(text, 'npc');
  return true;
}

// 일상 대사: 원작 pettalktable처럼 배고픔 구간 × 사건. 조언과 같은 순간이면 조언이 먼저(대사 생략).
function companionHungerBand(h) { return h <= 25 ? 'hungry' : h > 75 ? 'full' : 'normal'; }
function companionPetTalk(p, event, nowMs, opt) {
  opt = opt || {};
  const c = p && p.companions, pet = c && c.pet;
  if (!pet || !c.advice || !c.advice.on || companionIsReplay()) return false;
  const now = nowMs != null ? nowMs : Date.now();
  if (c.advice.lastAdviceAt === now) return false;
  if (!opt.urgent && now < (c.advice.talkQuietUntil || 0)) return false;
  const set = (typeof DB !== 'undefined' && DB.petTalk && DB.petTalk.pets && DB.petTalk.pets[pet.key]) || null;
  const lines = set && set.lines && set.lines[event] && set.lines[event][companionHungerBand(pet.hunger)];
  if (!lines || !lines.length) return false;
  const key = 'talk:' + event, last = c.advice.lastSaid[key];
  if (last != null && now - last < COMPANION_TALK_MS) return false;
  c.advice.lastSaid[key] = now;
  c.advice.talkQuietUntil = now + COMPANION_QUIET_MS;
  if (typeof log === 'function') log(`🐾 ${companionPetName(p)}: "${lines[Math.floor(Math.random() * lines.length)]}"`, 'npc');
  return true;
}

// ── 펫의 조언 (싸우기 전: 장소·위험·준비물). 판정은 원작 명중 공식 그대로 ─────────────────
function companionJudge(s, m) {
  const hr = physicalHitRate(s.hit,m.flee,s.researchHitPct);
  const mhr = physicalHitRate(m.hit,s.flee);
  const heavy = (m.atk || 0) >= (s.maxHp || Infinity) * COMPANION_HEAVY_HIT;
  return { m, hr, mhr, hitShort: hr < COMPANION_HIT_MIN, fleeShort: mhr > COMPANION_MOB_HIT_MAX && heavy,
    needHit: Math.max(0, (m.flee || 0) + 20 - (s.hit || 0)), needFlee: Math.max(0, (m.hit || 0) + 75 - (s.flee || 0)) };
}
// 말에 넣는 지역 이름: 원작 맵 ID(moc_fild01 등)가 아니라 화면 표시 이름
function companionMapName(ref) {
  return typeof mapLabel === 'function' ? mapLabel(ref) : String(ref);
}
function companionMapMonsters(name) {
  // 옛 지명 별칭(P9)도 따르도록 getMap 우선
  const md = (typeof getMap === 'function' ? getMap(name) : (typeof DB !== 'undefined' && DB.maps && DB.maps[name])) || null;
  if (!md || md.safe || md.bossRoom) return []; // 보스 방은 사냥터로 권하지 않는다
  return (md.monsters || []).map((id) => DB.monsters && DB.monsters[id]).filter(Boolean);
}
// 지금 있는 곳에서 걸어서 갈 수 있는 지역 → 칸 수. 던전 잠금·열쇠 조건은 실제 이동(tryMove)과 같은 함수로 본다.
// 비공정 객실처럼 걸어 나갈 길이 없는 곳에서는 귀환 지점부터 센다. 지도 함수가 없으면 null(거르지 않음).
function companionReachable(p, parents) {
  if (typeof mapConnections !== 'function' || typeof G === 'undefined' || !G.currentMap) return null;
  const walk = (start) => {
    const dist = { [start]: 0 }, q = [start];
    if(parents)parents[start]=null;
    for (let i = 0; i < q.length; i++) {
      mapConnections(q[i]).forEach((n) => {
        if (dist[n] != null || !getMap(n)) return;
        if (mapEntryLock(q[i], n, p) || unmetMapMoveRequirement(q[i], n, p)) return;
        if(parents)parents[n]=q[i];
        dist[n] = dist[q[i]] + 1; q.push(n);
      });
    }
    return dist;
  };
  const here = walk(mapKey(G.currentMap));
  if (Object.keys(here).some((m) => companionMapMonsters(m).length)) return here;
  return walk(mapKey((p && p.savedMap) || '프론테라'));
}
// 지역 하나를 출현 비율로 평가: ok = 부족 없이 잡을 수 있는 비율, lv = 평균 레벨
function companionJudgeMap(s, map) {
  const list = companionMapMonsters(map);
  if (!list.length) return null;
  const md = (typeof getMap === 'function' ? getMap(map) : DB.maps[map]) || {}, w = md.spawnWeights;
  const js = (md.monsters || []).filter((id) => DB.monsters[id])
    .map((id) => Object.assign({ map, sourceId:id, w: w ? Number(w[id]) || 0 : 1 }, companionJudge(s, DB.monsters[id])));
  const sum = js.reduce((a, j) => a + j.w, 0);
  if (!sum) return null;
  const good = js.filter((j) => !j.hitShort && !j.fleeShort);
  return { map, js, good, ok: good.reduce((a, j) => a + j.w, 0) / sum, lv: js.reduce((a, j) => a + j.w * (j.m.lv || 0), 0) / sum };
}
// 이동 화면과 같은 평타 평가를 사용한다. 독립 모듈에서는 명중·회피로만 판정한다.
// 한 종(알 등)만 잡을 만한 곳은 권하지 않는다. next = 다음 목표, best가 없으면 가장 만만한 곳.
function companionBestHunt(s, p) {
  const parents=Object.create(null), dist = companionReachable(p,parents), far = (m) => (dist ? dist[m] : 0);
  const maps = Object.keys((typeof DB !== 'undefined' && DB.maps) || {})
    .filter((m) => !dist || dist[m] != null).map((m) => companionJudgeMap(s, m)).filter(Boolean);
  if(typeof huntPicks==='function'){
    const picks=huntPicks(maps,s,p,dist);
    for(const pick of Object.values(picks)){
      if(!pick)continue;
      pick.route=[];
      for(let key=pick.map;key;key=parents[key])pick.route.unshift(key);
    }
    const best=picks.stable?.report.js.filter(j=>j.w>0).sort((a,b)=>b.w-a.w)[0]||null;
    return {...picks,best,next:null};
  }
  const top = maps.filter((a) => a.ok >= COMPANION_HUNT_OK_SHARE).sort((a, b) => b.lv - a.lv || far(a.map) - far(b.map))[0];
  if (!top) {
    const easy = maps.sort((a, b) => a.lv - b.lv || far(a.map) - far(b.map))[0];
    const main = easy && easy.js.filter((j) => j.hitShort || j.fleeShort).sort((a, b) => b.w - a.w)[0];
    return { best: null, next: main || null };
  }
  const best = top.good.slice().sort((a, b) => (b.m.lv || 0) - (a.m.lv || 0))[0];
  const next = [].concat(...maps.map((a) => a.js)).filter((j) => j.w > 0 && (j.hitShort || j.fleeShort) && (j.m.lv || 0) > (best.m.lv || 0))
    .sort((a, b) => (a.m.lv || 0) - (b.m.lv || 0) || far(a.map) - far(b.map))[0] || null;
  return { best, next };
}
function companionPotionCount(p) {
  const list = typeof autoHpItems==='function'?autoHpItems(p):['하얀포션','주홍포션','노란포션','빨간포션'];
  return list.reduce((a, n) => a + ((p.inventory || {})[n] || 0), 0);
}

function companionPetAdvice(p, s, event, opt) {
  opt = opt || {};
  if (!p || !p.companions || !p.companions.pet || !s) return;
  const now = opt.now != null ? opt.now : Date.now();
  const lv = companionAdviceLevel(p), pn = `🐾 ${companionPetName(p)}`;
  const say = (key, text, o) => companionSay(p, key, `${pn}: ${text}`, Object.assign({ now }, o || {}));
  const shortText = (j) => j.hitShort ? `명중 100%까지 HIT가 ${j.needHit} 모자라(지금 ${j.hr}%)` : `회피 95%까지 FLEE가 ${j.needFlee} 모자라(맞을 확률 ${j.mhr}%)`;

  if (event === 'enter') {
    const worst = companionMapMonsters(opt.map).map((m) => companionJudge(s, m)).filter((j) => j.hitShort || j.fleeShort)
      .sort((a, b) => (a.hr - a.mhr) - (b.hr - b.mhr))[0];
    if (!worst) return;
    let text;
    if (lv === 'hint') text = '저기… 왠지 싫어.';
    else if (lv === 'kind') text = worst.hitShort ? `저 ${worst.m.name}, 잘 안 맞을 것 같아.` : `저 ${worst.m.name}한테 많이 맞을 것 같아.`;
    else {
      const b = companionBestHunt(s, p).best;
      const bn = b ? companionMapName(b.map) : '';
      text = `${worst.m.name}한테 ${shortText(worst)}.${b ? ` 지금은 ${bn}${companionJosa(bn, '으로', '로')} 가.` : ''}`;
    }
    say('enter:' + opt.map, text, { urgent: true });
    return;
  }
  if (event === 'tick') {
    const pct = s.maxWeight ? Math.floor((s.carriedWeight || 0) * 100 / s.maxWeight) : 0;
    if (pct >= 90) {
      say('w90', lv === 'hint' ? '가방이 너무 무거워 보여…' : lv === 'kind' ? '짐 때문에 싸울 수가 없어!' : `무게 ${pct}% — 90%를 넘어서 공격을 못 해. 좀 팔자.`);
      return;
    }
    if (pct >= 50 && say('w50', lv === 'hint' ? '가방이… 묵직해.' : lv === 'kind' ? '짐이 많아서 몸이 안 낫는 것 같아.' : `무게 ${pct}% — 50%를 넘어서 자연 회복이 멈췄어.`)) return;
    const pots = companionPotionCount(p);
    if (pots <= 3 && say('pot', lv === 'hint' ? '주머니가 가벼운 것 같아…' : lv === 'kind' ? '물약이 얼마 없어.' : `물약 ${pots}개 남았어. 보충하자.`)) return;
    const food = (companionPetData(p.companions.pet.key) || {}).food;
    const fl = food ? ((p.inventory || {})[food] || 0) : null;
    if (food && fl <= 3) say('food', lv === 'hint' ? '배고파질 것 같아…' : lv === 'kind' ? `${food}${companionJosa(food, '이', '가')} 얼마 없어.` : `${food} ${fl}개 남았어. 떨어지면 나랑 더 못 친해져.`);
    return;
  }
  if (event === 'ask') {
    const { best, next } = companionBestHunt(s, p);
    let text;
    // 부족 없는 곳이 없으면(막 시작한 캐릭터 등) 가장 만만한 곳을 권한다 — "어디든 버겁다"는 쓸모없는 말이다
    const bn = best ? companionMapName(best.map) : '', nn = next ? companionMapName(next.map) : '';
    if (!best && next) text = lv === 'hint' ? '음… 저쪽이 그나마 나을 것 같은데…'
      : lv === 'kind' ? `${nn} 쪽이 그나마 만만할 것 같아.`
      : `지금은 ${nn}의 ${next.m.name}(Lv ${next.m.lv})${companionJosa(next.m.name, '이', '가')} 제일 만만해. 그래도 ${shortText(next)}.`;
    else if (!best) text = '음… 아직은 마을 근처가 좋겠어.';
    else if (lv === 'hint') text = '음… 저쪽이 좋을 것 같은데…';
    else if (lv === 'kind') text = `${bn} 쪽이 괜찮을 것 같아.`;
    else text = `${bn}의 ${best.m.name}(Lv ${best.m.lv}) 상대로 연습해 보자.${next ? ` 다음은 ${nn}의 ${next.m.name} — ${shortText(next)}.` : ''}`;
    say('ask', text, { urgent: true, everyMs: 0 });
  }
}

// ── 쓰러진 원인 한 줄 (P2-15 ①). 펫이 없으면 시스템 문구, 있으면 친밀도에 맞는 펫 말투 ────────
function companionDeathNote(p, rec, s) {
  const death=rec?.incidents?.findLast(e=>e.type==='death');
  if(death?.action==='bleeding') return '출혈 중에는 10초마다 HP가 줄어듭니다. 다음 피해 전에 HP를 회복하세요.';
  const hits=(rec?.rawEvents||[]).filter(e=>e.type==='damage_taken'&&e.monster&&e.amount>0);
  const last=hits[hits.length-1];
  if(!last||!s) return '';
  const top=last.monster;
  const m=Object.values((typeof DB!=='undefined'&&DB.monsters)||{}).find(x=>x&&x.name===top);
  const j=m?companionJudge(s,m):null;
  const blow=top+(last.skill?' · '+last.skill:'')+' '+last.amount+' 피해';
  let tip='';
  if(last.amount>=p?.maxHp) tip='한 번에 최대 HP 이상을 잃었습니다. 더 약한 사냥터로 옮기세요.';
  else if(last.magic) tip='마법 방어(MDEF)를 높여 보세요.';
  else if(p?.options?.hpPotPct===0) tip='전투 설정에서 HP 포션 자동 사용이 꺼져 있습니다.';
  else if(typeof autoHpItems==='function'&&!autoHpItems(p).some(n=>p?.inventory?.[n]>0)) tip='자동으로 쓸 HP 포션이 없습니다. 마을에서 보충하세요.';
  else if(j?.hitShort) tip='DEX를 올리면 평타가 더 잘 맞습니다.';
  else tip='방어구를 강화하거나 더 약한 사냥터로 옮기세요.';
  if(death?.cause&&!p?.companions?.pet) return tip;
  if(!p?.companions?.pet){
    const rates=j&&!last.magic?' · 평타 기준 명중 '+j.hr+'% / 피격 '+j.mhr+'%':'';
    return '마지막 피격 · '+blow+rates+'<br>'+tip;
  }
  const pn = `🐾 ${companionPetName(p)}`, lv = companionAdviceLevel(p);
  if (lv === 'hint') return `${pn}: …무서웠어.`;
  if(death?.cause) return pn+' '+tip;
  if(lv==='kind') return pn+' '+top+'한테 마지막으로 맞았어. '+tip;
  return pn+' 마지막 피격 · '+blow+'<br>'+tip;
}

// 주인이 쓰러졌을 때: 펫 대사 -> 원인 한 줄. 원작 IntimacyOwnerDie(접속 중만 — 방치 표본 사망은 무시)
function companionOnOwnerDeath(p, rec, s, nowMs) {
  if (!p || companionIsReplay()) return;
  const now = nowMs != null ? nowMs : Date.now();
  const note = companionDeathNote(p, rec, s);
  const pet = p.companions && p.companions.pet;
  if (!pet) { if (note && typeof log === 'function') log(note, 'system'); return; }
  const d = companionPetData(pet.key) || {};
  const dec = d.intimacy && d.intimacy.ownerDie != null ? d.intimacy.ownerDie : 0;
  pet.intimacy = Math.max(0, Math.min(1000, pet.intimacy + dec));
  companionPetTalk(p, 'ownerDie', now, { urgent: true });
  if (note) companionSay(p, 'death', note, { now, urgent: true, everyMs: 0 });
}

// ── 접속 중 진행 (processTurn·타이머). 방치 정산은 companionAdvance만 쓴다(말 없음) ───────────
function companionTickOnline(p, nowMs, inBattle) {
  if (!p || !p.companions || !p.companions.pet || companionIsReplay()) return;
  const r = companionAdvance(p, nowMs);
  if (r.fed > 0) companionPetTalk(p, 'feed', nowMs);
  if (r.stageTo > r.stageFrom) {
    const pn = companionPetName(p);
    if (typeof log === 'function') log(`💞 ${pn}${companionJosa(pn, '과', '와')}의 친밀도: <b>${COMPANION_STAGE_NAMES[r.stageTo]}</b>`, 'level-up');
    if (typeof notify === 'function') notify(`친밀도 ${COMPANION_STAGE_NAMES[r.stageTo]}`, 'gold');
  }
  if (inBattle) {
    if (p.maxHp && p.hp / p.maxHp < 0.3) companionPetTalk(p, 'danger', nowMs, { urgent: true });
    else if (Math.random() < 0.02) companionPetTalk(p, 'hunt', nowMs);
  }
}

// ── 펫의 채집 (P3-11, 설계 §6-5) ────────────────────────────────────────────────────────
// 원작 풀·버섯은 몬스터가 아니라 채집 요소다. 데이터: DB.gathering(tools/build_gathering.py).
// 처치 한 번마다 「그 맵의 원작 풀·버섯 마릿수 ÷ 몬스터 마릿수」로 채집 기회가 온다. 원작은 유저가 캐기 나름이라
// 원작 기준 빈도는 없다 — 그 맵에 풀·버섯이 얼마나 흔했는지를 빈도로 옮긴 설계자 판단이다. 풀·버섯이 없던 맵에서는 채집이 없다.
// 펫이 있으면 펫이 캐 오고(결과는 원작 드롭률 그대로), 없으면 캐지 못하고 가끔 아쉬워만 한다(사용자 결정 2026-11-23).
// 친밀도는 기회의 빈도에만 곱한다(보통 = 1배). 드롭률은 건드리지 않는다.
var COMPANION_GATHER_STAGE_MULT = [0.5, 0.75, 1, 1.1, 1.25];   // 어색함·서먹함·보통·친함·절친 (설계자 판단)
var COMPANION_GATHER_WISH_MS = 10 * 60 * 1000;                 // 펫이 없을 때 아쉬움 문구 최소 간격
// {N}은 풀·버섯 이름, {이}/{가}는 받침에 맞춘 조사로 바뀐다
var COMPANION_GATHER_WISH = {
  '풀': [
    '수풀 사이로 {N}{이} 보인다. 하지만 몬스터가 계속 다가와 허리를 숙일 틈이 없다… 대신 캐 줄 동료가 있으면 좋을 텐데.',
    '발치에 {N}{이} 무성하다. 손을 뻗으려다 등 뒤의 기척에 그만둔다. 망을 봐 주거나 캐 줄 동료가 있었다면.',
  ],
  '버섯': [
    '바위틈에 {N}{이} 돋아 있다. 지금 등을 보였다간 당한다… 곁에 동료라도 있었으면.',
    '눅눅한 바닥에 {N}{이} 보이지만, 주변이 너무 위험해 손을 뗄 수 없다. 함께 다닐 동료가 아쉽다.',
  ],
};
var companionGatherWishAt = -Infinity;  // 세이브에 남기지 않는다(접속 중 쉼 간격일 뿐)

function companionJosa(word, withFinal, withoutFinal) {
  const w = String(word || ''), c = w.charCodeAt(w.length - 1);
  if (!(c >= 0xAC00 && c <= 0xD7A3)) return withFinal + '(' + withoutFinal + ')';
  const jong = (c - 0xAC00) % 28;
  if (withFinal === '으로' && jong === 8) return withoutFinal;  // ㄹ 받침은 '로'
  return jong ? withFinal : withoutFinal;
}
function companionGatherTable(mapRef) {
  const g = typeof DB !== 'undefined' && DB.gathering;
  if (!g || !g.maps) return null;
  const key = typeof mapKey === 'function' ? mapKey(mapRef) : mapRef;
  return (key && g.maps[key]) || null;
}
// 지역 정보·세계지도용: 이 맵에서 캘 수 있는 풀·버섯 이름(흔한 순)과 흔한 정도. 채집 없는 맵은 null.
function companionGatherInfo(mapRef) {
  const t = companionGatherTable(mapRef);
  if (!t || !t.gather || !t.gather.length || !(t.spot || t.monsters > 0)) return null;
  const src = (DB.gathering && DB.gathering.sources) || {};
  const total = t.gather.reduce((a, x) => a + x[1], 0), rate = t.spot ? 1 : total / t.monsters;
  return {
    names: t.gather.map(([id]) => (src[String(id)] || {}).name).filter(Boolean),
    kinds: t.gather.map(([id]) => (src[String(id)] || {}).kind).filter(Boolean),
    level: rate >= 0.15 ? '많음' : rate >= 0.05 ? '보통' : '드묾',
  };
}
// 지역 정보 칸의 「채집」 줄. 안전 지역·몬스터 없는 맵은 빈 문자열(채집 개념 자체가 없음).
function companionGatherHtml(p, mapRef) {
  const md = typeof getMap === 'function' ? (getMap(mapRef) || {}) : {};
  const spot = companionGatherSpot(mapRef);
  if (md.safe || !(spot || (md.monsters && md.monsters.length))) return '';
  const g = companionGatherInfo(mapRef);
  if (!g) return '<div class="sit-lbl">채집</div><div class="sit-sub">캘 만한 풀·버섯이 없는 곳</div>';
  const icon = (k) => (k === '버섯' ? '🍄' : '🌿');
  const list = g.names.map((n, i) => `${icon(g.kinds[i])} ${n}`).join(' · ');
  const pet = p && p.companions && p.companions.pet;
  const how = spot ? (pet ? `🐾 ${companionPetName(p)}${companionJosa(companionPetName(p), '과', '와')} 함께 캡니다` : '펫이 있어야 캘 수 있습니다')
    : pet ? `🐾 ${companionPetName(p)}${companionJosa(companionPetName(p), '이', '가')} 사냥 틈틈이 캐 옵니다`
    : '펫이 있어야 캘 수 있습니다';
  return `<div class="sit-lbl">채집 <span style="font-weight:normal">· ${g.level}</span></div>`
    + `<div class="sit-sub">${list}</div><div class="sit-sub">${how}</div>`;
}
// 처치 한 번 뒤의 채집. rng는 시험용(기본 Math.random). 돌려주는 값: null(기회 없음) 또는 { kind, items, wished }
function companionGatherOnKill(p, opts, rng) {
  if (!p) return null;
  opts = opts || {};
  rng = rng || Math.random;
  const mapRef = opts.map != null ? opts.map : (typeof G !== 'undefined' ? G.currentMap : null);
  const t = companionGatherTable(mapRef);
  if (!t || !t.gather || !t.gather.length || !(t.monsters > 0)) return null;
  const total = t.gather.reduce((a, x) => a + x[1], 0);
  const pet = p.companions && p.companions.pet;
  const mult = pet ? COMPANION_GATHER_STAGE_MULT[companionStage(pet.intimacy)] : 1;
  if (rng() >= Math.min(1, total / t.monsters) * mult) return null;
  const s = companionGatherPick(t, total, rng);
  const silent = !!opts.silent || companionIsReplay();
  if (!pet) {
    if (silent) return { kind: s.kind, items: [], wished: false };
    const now = Date.now();
    if (now - companionGatherWishAt < COMPANION_GATHER_WISH_MS) return { kind: s.kind, items: [], wished: false };
    companionGatherWishAt = now;
    const lines = COMPANION_GATHER_WISH[s.kind] || COMPANION_GATHER_WISH['풀'];
    const nm = s.name || s.kind;
    const text = lines[Math.floor(rng() * lines.length)].replace('{N}', nm).replace('{이}', companionJosa(nm, '이', '가'));
    if (typeof log === 'function') log(`${s.kind === '버섯' ? '🍄' : '🌿'} ${text}`, 'system');
    return { kind: s.kind, items: [], wished: true };
  }
  return companionGatherTake(p, s, opts, rng, silent);
}
function companionGatherPick(t, total, rng) {
  let r = rng() * total, src = t.gather[0][0];
  for (const [id, n] of t.gather) { r -= n; if (r < 0) { src = id; break; } }
  return (DB.gathering.sources || {})[String(src)] || { kind: '풀', drops: {} };
}
// 캔 풀·버섯 한 포기의 결과를 가방에 넣는다.
function companionGatherTake(p, s, opts, rng, silent) {
  const set = typeof ensureSettings === 'function' ? ensureSettings(p) : (p.settings || {});
  const rate = (set.dropRate || 1) * (typeof returnerMult === 'function' ? returnerMult(p) : 1);
  if (!p.inventory) p.inventory = {};
  const got = [];
  Object.keys(s.drops).forEach((k) => {
    const it = DB.items ? DB.items[k] : null;
    if (DB.items && !it) return;  // 데이터에 없는 이름은 굴리지 않는다(rollDrops와 같음)
    if (rng() * 100 >= s.drops[k] * rate) return;
    const name = it && it.slots > 0 ? `${k} [${it.slots}]` : k;
    p.inventory[name] = (p.inventory[name] || 0) + 1;
    got.push(name);
    if (opts.summary) {
      opts.summary.items[name] = (opts.summary.items[name] || 0) + 1;
      if (s.drops[k] <= (typeof AWAY_RARE_DROP_PCT !== 'undefined' ? AWAY_RARE_DROP_PCT : 1)) {
        if (!opts.summary.events) opts.summary.events = [];
        opts.summary.events.push({ kind: 'rare', item: name, monster: s.name || s.kind, phase: opts.summary.phase || 'sample' });
      }
    }
  });
  if (got.length && !silent && typeof log === 'function') {
    const pn = companionPetName(p), nm = s.name || s.kind;
    const act = `${nm}${companionJosa(nm, '을', '를')} ${s.kind === '버섯' ? '캐' : '뜯어'}`;
    log(`🐾 ${pn}${companionJosa(pn, '이', '가')} ${act} <b>${got.join('</b>, <b>')}</b>${companionJosa(got[got.length - 1], '을', '를')} 가져왔다!`, 'loot');
  }
  return { kind: s.kind, items: got, wished: false };
}
// ── 채집 길 (2026-12-31, 이그드라실 줄기): 원작에 몬스터 없이 풀만 있는 맵 ──
// 처치 대신 시간으로 기회가 온다(한 포기 10초 — 설계자 판단). 채집은 여기서도 펫 전용이다(사용자 결정 2026-11-23).
var COMPANION_SPOT_MS = 10000;
var COMPANION_SPOT_CHANCE = 0.8;   // 보통 단계의 성공률. 절친(1.25배)이면 매번
function companionGatherSpot(mapRef) {
  const t = companionGatherTable(mapRef);
  return !!(t && t.spot && t.gather && t.gather.length);
}
function companionGatherAtSpot(p, opts, rng) {
  opts = opts || {};
  rng = rng || Math.random;
  const mapRef = opts.map != null ? opts.map : (typeof G !== 'undefined' ? G.currentMap : null);
  const pet = p && p.companions && p.companions.pet;
  if (!pet || !companionGatherSpot(mapRef)) return null;
  const t = companionGatherTable(mapRef);
  if (rng() >= COMPANION_SPOT_CHANCE * COMPANION_GATHER_STAGE_MULT[companionStage(pet.intimacy)]) return null;
  const s = companionGatherPick(t, t.gather.reduce((a, x) => a + x[1], 0), rng);
  return companionGatherTake(p, s, opts, rng, !!opts.silent || companionIsReplay());
}

// ── 2단계: 알 보관·부화 · 원작 테이밍 · 절친 보너스 · 장신구 (계획_펫2단계_v0.1) ─────────────────────
// 알은 가방이 아니라 p.companions.eggs에 둔다 — 알마다 친밀도·배고픔·장신구가 다르다(원작도 알에 펫 정보를 붙인다).
// 알 속에서는 시간이 흐르지 않는다. 부화할 때마다 인큐베이터를 하나 쓴다(원작 Pet_Incubator).
var COMPANION_INCUBATOR = '휴대용 알 부화기';

function companionIsStarter(x) { return !!x && x.starter !== false; }   // 1단계 세이브의 펫은 표시가 없고 모두 첫 펫이다
function companionHasStarter(p) {
  const c = p && p.companions;
  return !!c && (companionIsStarter(c.pet) || (c.eggs || []).some((e) => e.starter === true));
}
function companionAddEgg(p, key) {
  companionNormalize(p);
  const born = companionCreatePet(key, 0);
  const egg = { key, intimacy: born.intimacy, hunger: born.hunger, equip: null, starter: false };
  p.companions.eggs.push(egg);
  return egg;
}
function companionReturnToEgg(p, nowMs) {
  const c = p && p.companions;
  if (!c || !c.pet) return false;
  companionAdvance(p, nowMs);
  const pet = c.pet;
  c.eggs.push({ key: pet.key, intimacy: pet.intimacy, hunger: pet.hunger, equip: pet.equip || null, starter: companionIsStarter(pet) });
  c.pet = null;
  return true;
}
function companionHatch(p, index, nowMs) {
  const c = p && p.companions, egg = c && c.eggs && c.eggs[index];
  if (!egg || !companionTakeItem(p, COMPANION_INCUBATOR)) return false;
  c.eggs.splice(index, 1);
  companionReturnToEgg(p, nowMs);
  c.pet = { key: egg.key, intimacy: egg.intimacy, hunger: egg.hunger, lastAt: nowMs, equip: egg.equip || null, starter: egg.starter === true };
  return true;
}
function companionTakeItem(p, name) {
  const inv = p.inventory || {};
  if (!(inv[name] > 0)) return false;
  inv[name] -= 1;
  if (inv[name] <= 0) delete inv[name];
  return true;
}
function companionGiveItem(p, name) {
  if (!p.inventory) p.inventory = {};
  p.inventory[name] = (p.inventory[name] || 0) + 1;
}

// 테이밍 재료 -> 펫 키. 재료 하나에 펫 하나(build.py audit_pets가 지킨다)
function companionPetByTameItem(item) {
  const it = (typeof DB !== 'undefined' && DB.items && DB.items[item]) || null;
  if (!it || it.effect !== 'tame') return null;
  const pets = (DB.pets && DB.pets.pets) || {};
  return Object.keys(pets).find((k) => pets[k].tameItem === item) || null;
}
function companionHpPercent(mob) {
  const max = mob.maxHp || mob.hp || 1;
  return Math.max(0, Math.min(100, Math.floor(mob.currentHp * 100 / max)));
}
// rAthena pet_catch_process_end (pet_legacy_formula: no): 포획률 + 잃은 HP 비율만큼 포획률을 더한다. 레벨·LUK는 쓰지 않는다.
function companionTameRate(d, mob) {
  const cap = d.captureRate || 0;
  return Math.max(1, cap + Math.floor((100 - companionHpPercent(mob)) * cap / 100)) / 10000;
}
function companionTameTarget(item, battles) {
  const key = companionPetByTameItem(item), d = key && companionPetData(key);
  if (!d) return null;
  return (battles || []).filter((m) => m.name === d.name && m.currentHp > 0)
    .sort((a, b) => companionHpPercent(a) - companionHpPercent(b))[0] || null;
}
// 맞는 대상이 없으면 재료를 쓰지 않는다(설계자 판단 — 원작은 실패로 소모). 성공한 몬스터는 경험치·드롭 없이 사라진다.
function companionTryTame(p, item, battles, rng) {
  const mob = companionTameTarget(item, battles);
  if (!mob || !companionTakeItem(p, item)) return { used: false, success: false, key: null };
  const key = companionPetByTameItem(item);
  const success = (rng || Math.random)() < companionTameRate(companionPetData(key), mob);
  if (success) { battles.splice(battles.indexOf(mob), 1); companionAddEgg(p, key); }
  return { used: true, success, key };
}
// 가방·단축창·「만나면 던지기」가 모두 이 함수로 들어온다. 돌려주는 값은 useItem과 같다(썼으면 true).
function companionUseTameItem(p, item) {
  const key = companionPetByTameItem(item), nm = (companionPetData(key) || {}).name || '맞는 몬스터';
  const r = companionTryTame(p, item, G.battles);
  if (!r.used) { log(`🥚 ${item}: 지금 싸우는 ${nm}${companionJosa(nm, '이', '가')} 없다. 펫 창에서 「만나면 던지기」를 켜 두면 사냥 중에 알아서 던진다.`, 'warning'); return false; }
  if (r.success) {
    log(`🥚 <b>${nm}</b>${companionJosa(nm, '이', '가')} ${item}에 마음을 열었다! <b>${nm}의 알</b>을 얻었다. 펫 창에서 부화시킬 수 있다.`, 'level-up');
    if (typeof notify === 'function') notify(`${nm}의 알 획득`, 'gold');
    if (!G.battles.length && !G._processingManualItem && typeof finishCombatRecord === 'function') finishCombatRecord('tamed');
  } else log(`💨 ${nm}${companionJosa(nm, '은', '는')} ${item}만 낚아채고 고개를 돌렸다. (남은 재료 ${(p.inventory || {})[item] || 0}개)`, 'warning');
  if (typeof renderMonsters === 'function') renderMonsters();
  if (typeof updateUI === 'function' && !G._processingManualItem) updateUI();
  return true;
}
// 접속 중 사냥에서 이번 턴에 던질 재료. 방치 정산에서는 던지지 않는다(사용자 확정 2026-12-30).
function companionAutoTameItem(p, battles) {
  const on = p && p.companions && p.companions.autoTame;
  if (!on || companionIsReplay()) return null;
  return Object.keys(on).find((item) => on[item] && ((p.inventory || {})[item] || 0) > 0 && companionTameTarget(item, battles)) || null;
}

// 원작 보너스는 모두 절친(910 이상)에서만 적용된다. 장신구는 관계없다(rAthena status.cpp Pet Bonus).
// 아이템 효과와 같은 장부(fx)에 더해 계산 경로를 하나로 둔다 — calcStats가 합산 직전에 부른다.
function companionApplyBonus(p, fx) {
  const pet = p && p.companions && p.companions.pet;
  if (!pet || !fx || companionStage(pet.intimacy) < 4) return fx;
  const d = companionPetData(pet.key) || {}, b = d.bonus || {}, source = `펫 ${d.name || pet.key}`;
  const note = (type, key, value) => fx.ledger.push({ source, sourceType: 'pet', type, key, value, active: true });
  Object.keys(b).forEach((k) => {
    const v = b[k];
    if (k in fx.stat) { fx.stat[k] += v; note('stat', k, v); }
    else if (k === 'hpDrain') { fx.events.onHit.push(Object.assign({ source, sourceType: 'pet', kind: k }, v)); note('event', k, v); }
    else if (k === 'immune') {
      fx.combat.immune = (fx.combat.immune || []).concat(v.filter((x) => !(fx.combat.immune || []).includes(x)));
      note('combat', k, v);
    } else if (typeof v === 'object') {
      const m = fx.combat[k] = fx.combat[k] || {};
      Object.keys(v).forEach((x) => { m[x] = (m[x] || 0) + v[x]; });
      note('combat', k, v);
    } else {
      const key = k === 'perfectFlee' ? 'pd' : k;
      fx.combat[key] = (fx.combat[key] || 0) + v; note('combat', key, v);
    }
  });
  (d.bonusUnsupported || []).forEach((raw) => fx.unsupported.push({ source, sourceType: 'pet', label: companionUnsupportedLabel(raw) }));
  return fx;
}
var COMPANION_BONUS_LABELS = { str: 'STR', agi: 'AGI', vit: 'VIT', int: 'INT', dex: 'DEX', luk: 'LUK', atk: 'ATK', def: 'DEF', mdef: 'MDEF',
  hit: 'HIT', flee: 'FLEE', crit: '크리티컬', perfectFlee: '완전회피', maxHp: '최대 HP', maxSp: '최대 SP', maxHpPct: '최대 HP%', maxSpPct: '최대 SP%',
  hpRegenPct: 'HP 자연회복%', spRegenPct: 'SP 자연회복%', atkPct: '물리 공격%', matkPct: '마법 공격%', aspdRatePct: '공격 속도%' };
var COMPANION_UNSUPPORTED_LABELS = [[/bResEff,Eff_Stun/, '기절 저항'], [/bResEff,Eff_Stone/, '석화 저항'],
  [/bMagicAddRace/, '종족 마법 피해'], [/bCritAtkRate/, '크리티컬 피해'], [/bAutoSpell/, '피격 시 자동 시전']];
function companionUnsupportedLabel(raw) { const f = COMPANION_UNSUPPORTED_LABELS.find((x) => x[0].test(raw)); return f ? f[1] : raw; }
function companionBonusText(d) {
  const b = (d && d.bonus) || {}, sign = (v) => (v > 0 ? '+' : '') + v;
  const out = Object.keys(b).map((k) => {
    const v = b[k];
    if (k === 'hpDrain') return `공격 시 ${v.rate * 100}% 확률로 피해의 ${v.pct * 100}% HP 흡수`;
    if (k === 'immune') return '수면 면역';
    if (typeof v === 'object') {
      const tail = { elemReduce: '피해 감소', raceDmgReduce: '피해 감소', elemAtk: '공격 피해', raceAtk: '공격 피해' }[k];
      return Object.keys(v).map((x) => `${x} ${tail} ${sign(v[x])}%`).join(', ');
    }
    const label = COMPANION_BONUS_LABELS[k] || k;
    return label.endsWith('%') ? `${label.slice(0, -1)} ${sign(v)}%` : `${label} ${sign(v)}`;
  });
  (d && d.bonusUnsupported || []).forEach((raw) => out.push(`${companionUnsupportedLabel(raw)}(미적용)`));
  return out.join(', ') || '없음';
}

// 장신구: 원작대로 겉모습만. 펫 창에서 끼우고 뺀다.
function companionEquipAccessory(p) {
  const pet = p && p.companions && p.companions.pet, item = pet && (companionPetData(pet.key) || {}).equipItem;
  if (!item || pet.equip || !companionTakeItem(p, item)) return false;
  pet.equip = item;
  return true;
}
function companionUnequipAccessory(p) {
  const pet = p && p.companions && p.companions.pet;
  if (!pet || !pet.equip) return false;
  companionGiveItem(p, pet.equip);
  pet.equip = null;
  return true;
}
// 예전에는 펫 장신구가 플레이어 갑옷이었다. 입고 있던 것·제련한 것을 장신구로 되돌린다.
function companionReclaimAccessories(p) {
  const items = (typeof DB !== 'undefined' && DB.items) || {};
  const plain = (name) => { const n = String(name || '').replace(/^\+\d+\s*/, ''); return items[n] && items[n].type === '펫장신구' ? n : null; };
  Object.keys(p.equip || {}).forEach((slot) => {
    const n = plain(p.equip[slot]);
    if (n) { companionGiveItem(p, n); p.equip[slot] = null; }
  });
  Object.keys(p.inventory || {}).forEach((name) => {
    const n = plain(name);
    if (n && n !== name) { p.inventory[n] = (p.inventory[n] || 0) + p.inventory[name]; delete p.inventory[name]; }
  });
}
// 「Tropical Banana」는 「열대의 바나나」와 같은 원작 아이템의 이름 없는 사본이었다
function companionRenameItems(p) {
  const inv = p.inventory;
  if (inv && inv['Tropical Banana'] > 0) inv['열대의 바나나'] = (inv['열대의 바나나'] || 0) + inv['Tropical Banana'];
  if (inv) delete inv['Tropical Banana'];
  Object.values(p.hotbar || {}).forEach((s) => { if (s && s.type === 'item' && s.name === 'Tropical Banana') s.name = '열대의 바나나'; });
}

function companionSyncButton() {
  if (typeof document === 'undefined') return;
  const b = document.getElementById('ctx-pet');
  const p = typeof G !== 'undefined' && G.player, c = p && p.companions;
  const has = c && (c.pet || (c.eggs || []).length || companionTameItemsHeld(p).length);
  if (b) b.style.display = has ? '' : 'none';
}

function companionTameItemsHeld(p) {
  return Object.keys((p && p.inventory) || {}).filter((n) => p.inventory[n] > 0 && companionPetByTameItem(n));
}
// 펫 창의 단추가 부르는 통로 — 한 뒤에는 저장하고 창을 다시 그린다
function companionUi(act, arg) {
  const p = typeof G !== 'undefined' && G.player, now = Date.now();
  if (!p || !p.companions) return;
  const c = p.companions;
  if (act === 'hatch') {
    if (companionHatch(p, Number(arg), now)) {
      const nm = companionPetName(p);
      log(`🥚 알이 흔들리더니… <b>${nm}</b>${companionJosa(nm, '이', '가')} 나왔다!`, 'level-up');
    } else log(`⚠ ${COMPANION_INCUBATOR}가 필요하다. 펫 그루머가 판다.`, 'warning');
  } else if (act === 'return') {
    const nm = companionPetName(p);
    if (companionReturnToEgg(p, now)) log(`🥚 ${nm}${companionJosa(nm, '이', '가')} 알로 돌아갔다. 친밀도는 그대로 남는다.`, 'system');
  } else if (act === 'autoTame') {
    const item = companionTameItemsHeld(p).concat(Object.keys(c.autoTame)).find((n) => companionPetByTameItem(n) === arg);
    if (item) { if (c.autoTame[item]) delete c.autoTame[item]; else c.autoTame[item] = true; }
  } else if (act === 'equip') companionEquipAccessory(p);
  else if (act === 'unequip') companionUnequipAccessory(p);
  if (typeof saveLocal === 'function') saveLocal();
  if (typeof updateUI === 'function') updateUI();
  showCompanionModal();
}
function companionPetSectionHtml(p) {
  const pet = p.companions.pet;
  if (!pet) return '<div class="cmp-sub">지금 데리고 다니는 펫이 없습니다.</div>';
  const d = companionPetData(pet.key) || {}, inv = p.inventory || {};
  const talk = (DB.petTalk && DB.petTalk.pets && DB.petTalk.pets[pet.key]) || {};
  const st = companionStage(pet.intimacy), band = companionHungerBand(pet.hunger);
  const bandText = { hungry: '배고픔', normal: '보통', full: '배부름' }[band];
  const food = d.food || '—', fl = d.food ? (inv[d.food] || 0) : 0;
  const acc = !d.equipItem ? '' : `<div class="cmp-row"><span>장신구: ${pet.equip ? `<b>${pet.equip}</b>` : `없음 <span class="cmp-sub">(${d.equipItem} ${inv[d.equipItem] || 0}개)</span>`} <span class="cmp-sub">— 겉모습만 바뀝니다</span></span>`
    + (pet.equip ? `<button class="m-btn" onclick="companionUi('unequip')">빼기</button>` : inv[d.equipItem] > 0 ? `<button class="m-btn ok" onclick="companionUi('equip')">끼우기</button>` : '') + '</div>';
  return `<div class="cmp-row"><span><b style="font-size:14px">🐾 ${d.name || pet.key}</b> <span class="cmp-sub">Lv ${d.lv || '?'}</span></span>
      <button class="m-btn" onclick="companionUi('return')">알로 되돌리기</button></div>
    <div class="cmp-sub">${talk.persona || ''}</div>
    <div>친밀도: <b>${COMPANION_STAGE_NAMES[st]}</b> <span class="cmp-sub">(${pet.intimacy}/1000)</span></div>
    <div>배: ${bandText} <span class="cmp-sub">(${pet.hunger}/100)</span></div>
    <div>먹이: ${food} <b>${fl}</b>개 <span class="cmp-sub">— 알맞게 배고플 때 알아서 먹습니다. 떨어지면 친밀도가 멈춥니다.</span></div>
    <div>보너스: ${st >= 4 ? `<b>${companionBonusText(d)}</b> <span class="cmp-sub">적용 중</span>` : `${companionBonusText(d)} <span class="cmp-sub">— 절친이 되면 적용</span>`}</div>${acc}
    <div class="cmp-sub" style="margin-top:4px">친해질수록 조언이 또렷해집니다 (어색함·서먹함: 암시 · 보통: 이유 · 친함·절친: 수치와 권유).</div>`;
}
function companionEggSectionHtml(p) {
  const eggs = p.companions.eggs, n = (p.inventory || {})[COMPANION_INCUBATOR] || 0;
  if (!eggs.length) return '';
  return `<div class="cmp-head">🥚 알 보관함 <span class="cmp-sub">${COMPANION_INCUBATOR} ${n}개 — 부화할 때마다 하나씩 씁니다${n ? '' : ' (펫 그루머 판매)'}</span></div>`
    + eggs.map((e, i) => {
      const d = companionPetData(e.key) || {};
      return `<div class="cmp-row"><span>${d.name || e.key} <span class="cmp-sub">${COMPANION_STAGE_NAMES[companionStage(e.intimacy)]} · ${companionBonusText(d)}</span></span>
        <button class="m-btn ok" ${n ? '' : 'disabled'} onclick="companionUi('hatch',${i})">부화</button></div>`;
    }).join('');
}
function companionTameSectionHtml(p) {
  const on = p.companions.autoTame, held = companionTameItemsHeld(p);
  const list = held.concat(Object.keys(on).filter((n) => on[n] && !held.includes(n) && companionPetByTameItem(n)));
  if (!list.length) return '';
  return `<div class="cmp-head">🎯 길들이기 <span class="cmp-sub">켜 두면 접속 중 사냥에서 만났을 때 던집니다. 방치 중에는 던지지 않습니다.</span></div>`
    + list.map((n) => {
      const key = companionPetByTameItem(n), d = companionPetData(key);
      return `<div class="cmp-row"><span>${n} <b>${(p.inventory || {})[n] || 0}</b>개 → ${d.name} <span class="cmp-sub">성공률 ${d.captureRate / 100}% (HP를 깎을수록 최대 두 배)</span></span>
        <button class="m-btn${on[n] ? ' ok' : ''}" onclick="companionUi('autoTame','${key}')">만나면 던지기 ${on[n] ? '켬' : '끔'}</button></div>`;
    }).join('');
}
var COMPANION_CSS = '<style>.cmp-sub{font-size:11px;color:var(--text-dim)}.cmp-row{display:flex;gap:8px;align-items:center;justify-content:space-between;margin:3px 0}.cmp-row>span{min-width:0}.cmp-row .m-btn{flex:none;white-space:nowrap}.cmp-head{font-weight:600;margin-top:10px;padding-top:8px;border-top:1px dashed var(--border)}</style>';
function showCompanionModal() {
  const p = typeof G !== 'undefined' && G.player;
  if (!p || typeof openModal !== 'function') return;
  companionNormalize(p);
  companionTickOnline(p, Date.now(), false);
  const pet = p.companions.pet, on = p.companions.advice.on;
  const body = `${COMPANION_CSS}<div style="font-size:12px;line-height:1.7;text-align:left">${companionPetSectionHtml(p)}${companionEggSectionHtml(p)}${companionTameSectionHtml(p)}</div>`;
  openModal('🐾 펫', body, (pet ? [
    { label: '🐾 어디서 사냥할까?', action: () => { if (typeof showHuntPicks==='function') showHuntPicks(); else if (typeof calcStats === 'function') companionPetAdvice(p, calcStats(), 'ask'); } },
    { label: on ? '🔕 조언 끄기' : '🔔 조언 켜기', action: () => { p.companions.advice.on = !on; if (typeof saveLocal === 'function') saveLocal(); } },
  ] : []).concat([{ label: '닫기', action: () => {} }]));
}

// 사냥 밖(마을 등)에서도 펫 시간이 흐르도록 1분마다 진행 + 준비물 조언 + 가끔 혼잣말.
// 접속 인사는 게임 화면에 처음 들어왔을 때 한 번. 헤드리스·테스트(vm)에는 타이머가 없다.
if (typeof setInterval === 'function' && typeof window !== 'undefined') {
  let lastMinute = 0, lastHomun = Date.now(), greetedFor = null;   // 들어온 직후에는 펫이 먼저 말한다
  setInterval(function () {
    if (typeof G === 'undefined' || !G.player || companionIsReplay()) { companionSyncButton(); return; }
    const p = G.player, now = Date.now();
    companionSyncButton();
    companionShowRefundNotice(p);
    homunSyncButton();
    if (now - lastHomun >= 60000) {
      lastHomun = now;
      homunTickOnline(p, now);
      if (typeof calcStats === 'function') homunAdvice(p, calcStats());
    }
    if (!p.companions || !p.companions.pet) return;
    if (greetedFor !== p) { greetedFor = p; companionPetTalk(p, 'connect', now, { urgent: true }); }
    if (now - lastMinute < 60000) return;
    lastMinute = now;
    companionTickOnline(p, now, false);
    if (typeof calcStats === 'function') companionPetAdvice(p, calcStats(), 'tick');
    if (Math.random() < 0.3) companionPetTalk(p, 'idle', now);
  }, 5000);
}
