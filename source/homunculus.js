// TextRAG homunculus v1 — 알케미스트 계열의 두 번째 전투원 (설계: 볼트 데이터베이스/설계_펫·호문쿨루스_v0.1 · DEVREF-E P3-10).
// 숫자: DB.homunculus(tools/build_homunculus_db.py, rAthena pre-re) · 계산식: rAthena src/map homunculus.cpp · status.cpp · battle.cpp · skills/homunculus
// 저장: p.companions.homun. 능력치는 원작처럼 10배 값, 친밀도는 100배 값(0~100000)으로 둔다.
// 원칙: 자동사냥을 멈추지 않는다 · 가출하지 않는다 · 먹이가 없으면 친밀도는 멈출 뿐 떨어지지 않는다.

var HOMUN_ITEM = '엠브리오', HOMUN_STONE = '현자의 돌';
var HOMUN_LOYAL = 91000, HOMUN_EVO_INTIMACY = 91100, HOMUN_EVO_RESET = 1000, HOMUN_HATE = 100;
var HOMUN_MAX_LV = 99, HOMUN_FEED_AT = 25, HOMUN_WALK_MS = 150;
var HOMUN_ATTACKER_BONUS = 1.25;      // exp_bonus_attacker(pre-re) 25: 함께 때린 쪽이 둘이면 경험치 25% 가산
var HOMUN_LEARN_INT = [0, 1, 2, 2, 4, 5], HOMUN_LEARN_STR = [0, 1, 1, 3, 4, 4];
var HOMUN_STATS = ['str', 'agi', 'vit', 'int', 'dex', 'luk'];
var HOMUN_MANUAL = ['HFLI_SBR44', 'HVAN_EXPLOSION'];   // 친밀도를 모두 쓰므로 직접 쓸 때만
var HOMUN_PASSIVE = { HLIF_BRAIN: '최대 SP +1%·SP 회복 +3%·치유량 +2% (레벨당)', HAMI_SKIN: '최대 HP +2%·HP 회복 +5%·방어력 +4 (레벨당)', HVAN_INSTRUCT: 'INT와 STR 상승' };
var HOMUN_SKILL_DESC = {
  HLIF_HEAL: '주인의 HP를 회복합니다. 레드 슬림 포션 1개를 씁니다.', HLIF_AVOID: '주인과 호문쿨루스의 걸음이 빨라집니다. 다음 몬스터를 더 빨리 찾습니다.',
  HLIF_CHANGE: 'HP·SP를 모두 채우고 VIT·INT가 크게 오르며 평타가 마법 공격력을 씁니다. 끝나면 HP·SP가 10만 남습니다.',
  HAMI_CASTLE: '주인을 노리는 적 하나를 대신 맡습니다.', HAMI_DEFENCE: '주인의 VIT와 호문쿨루스의 방어력이 오릅니다.',
  HAMI_BLOODLUST: '공격력이 오르고 때릴 때 HP를 흡수합니다.', HFLI_MOON: '적 하나를 강하게 쪼아 댑니다.',
  HFLI_FLEET: '공격 속도와 공격력이 오릅니다.', HFLI_SPEED: '회피가 오릅니다.',
  HFLI_SBR44: '친밀도를 모두 쏟아 큰 피해를 줍니다. 친밀도가 1이 됩니다.', HVAN_CAPRICE: '불·물·바람·땅 가운데 하나의 마법을 무작위로 씁니다.',
  HVAN_CHAOTIC: '주인·호문쿨루스·적 가운데 하나를 무작위로 회복합니다.', HVAN_EXPLOSION: '스스로 터져 5칸 안의 적에게 피해를 줍니다. 쓰러지고 친밀도가 1이 됩니다.',
};

function homunDb() { return (typeof DB !== 'undefined' && DB.homunculus) || null; }
function homunKind(h) { const d = homunDb(); return (d && h && d.kinds[h.kind]) || null; }
function homunOf(p) { return (p && p.companions && p.companions.homun) || null; }
function homunName(h) { const k = homunKind(h); return k ? (h.evolved ? '진화한 ' : '') + k.name : '호문쿨루스'; }
function homunUsable(p) { return !!(p && p.skills && p.skills['콜 호문클루스'] > 0); }   // 전승·스킬 초기화 동안에는 쉰다
function homunActive(p) { const h = homunOf(p); return h && h.state === 'active' && homunKind(h) && homunUsable(p) ? h : null; }
function homunLv(h, id) { return (h.skills && h.skills[id]) || 0; }
function homunBuff(h, id, now) { const b = h.buffs && h.buffs[id]; return b && b.until > (now != null ? now : Date.now()) ? b.lv : 0; }
function homunLog(text, type) { if (typeof log === 'function') log(text, type || 'system'); }
function homunRoll(lo, hi, random) { return lo + Math.floor(random() * (hi - lo + 1)); }

// 저장본 보강 — 난수·시각 호출 금지
function homunNormalize(p) {
  const c = p.companions;
  if (!('homun' in c)) c.homun = null;
  const h = c.homun;
  if (!h) return;
  if (!homunDb()) return;
  if (typeof h !== 'object' || !homunKind(h) || !h.stat) { c.homun = null; return; }
  ['skills', 'auto', 'buffs', 'cd'].forEach((k) => { if (!h[k] || typeof h[k] !== 'object') h[k] = {}; });
  if (!['active', 'rest', 'dead'].includes(h.state)) h.state = 'rest';
}

function homunCreate(kind, now) {
  const b = homunDb().kinds[kind].base, stat = {};
  HOMUN_STATS.forEach((k) => { stat[k] = b[k] * 10; });
  return { kind, evolved: false, lv: 1, exp: 0, points: 0, maxHp: b.hp, maxSp: b.sp, hp: b.hp, sp: b.sp, stat,
    intimacy: 2100, hunger: 32, state: 'active', skills: {}, auto: {}, buffs: {}, cd: {}, hungerAt: now, tickAt: now, regHp: 0, regSp: 0 };
}

// 원작 status_calc_homunculus · status_calc_misc · status_calc_regen (리뉴얼 이전)
function homunStats(h, now) {
  const s = {}, skin = homunLv(h, 'HAMI_SKIN'), brain = homunLv(h, 'HLIF_BRAIN'), learn = homunLv(h, 'HVAN_INSTRUCT');
  HOMUN_STATS.forEach((k) => { s[k] = Math.floor(h.stat[k] / 10); });
  s.str += HOMUN_LEARN_STR[learn]; s.int += HOMUN_LEARN_INT[learn];
  const change = homunBuff(h, 'HLIF_CHANGE', now), fleet = homunBuff(h, 'HFLI_FLEET', now), lust = homunBuff(h, 'HAMI_BLOODLUST', now), speed = homunBuff(h, 'HFLI_SPEED', now);
  s.vit += 30 * change; s.int += 20 * change;
  s.maxHp = Math.floor(h.maxHp * (100 + 2 * skin) / 100);
  s.maxSp = Math.floor(h.maxSp * (100 + brain) / 100);
  s.batk = s.str + Math.floor(s.str / 10) ** 2;
  s.atkMax = s.str + h.lv; s.atkMin = Math.min(s.dex, s.atkMax);
  s.matk = s.int + Math.floor(s.int / 5) ** 2;
  s.def = Math.min(99, Math.floor(h.lv / 10) + Math.floor(s.vit / 5) + 4 * skin + 2 * homunBuff(h, 'HAMI_DEFENCE', now));
  s.mdef = Math.min(99, Math.floor(h.lv / 10) + Math.floor(s.int / 5));
  s.softDef = s.vit; s.softMdef = s.int + Math.floor(s.vit / 2);
  s.hit = h.lv + s.dex;
  s.skillFlee = speed ? 10 + 10 * speed : 0;
  s.flee = h.lv + s.agi + s.skillFlee;
  s.delay = Math.max(100, Math.floor(homunKind(h).aspdBase * (1000 - 4 * s.agi - s.dex) / 1000 * (1000 - 30 * fleet) / 1000));
  s.atkPct = 100 + (fleet ? 5 + 5 * fleet : 0) + (lust ? 20 + 10 * lust : 0);
  s.range = h.evolved ? 2 : 1;
  s.stepMs = HOMUN_WALK_MS * Math.max(40, 100 - 40 * homunBuff(h, 'HLIF_AVOID', now)) / 100;
  s.hpRegen = Math.floor((Math.floor(s.vit / 5) + Math.max(1, Math.floor(s.maxHp / 200))) * (100 + 5 * skin) / 100);
  s.spRegen = Math.floor((1 + Math.floor(s.int / 6) + Math.floor(s.maxSp / 100) + (s.int >= 120 ? Math.floor((s.int - 120) / 2) + 4 : 0)) * (100 + 3 * brain) / 100);
  s.change = change; s.lust = lust;
  return s;
}

// ── 시간: 자연 회복(HP 2초·SP 4초)과 강화 효과. 시계는 전투와 같은 Date.now(방치 계산 중에는 그 시계) ──
function homunPass(p, now) {
  const h = homunActive(p);
  if (!h) return;
  if (!(now > h.tickAt)) { h.tickAt = now; return; }
  const first = Math.min(...Object.values(h.buffs).map((b) => b.until));
  if (first > h.tickAt && first < now) homunPass(p, first);   // 효과가 끝난 때까지 먼저 흘린다
  const s = homunStats(h, h.tickAt), gone = now - h.tickAt;
  h.tickAt = now;
  const rec = (key, clock, period, max, amount) => {
    if (h[key] >= max) { h[key] = max; h[clock] = 0; return; }
    const t = (h[clock] || 0) + gone;
    h[key] = Math.min(max, h[key] + Math.floor(t / period) * amount);
    h[clock] = t % period;
  };
  rec('hp', 'regHp', 2000, s.maxHp, s.hpRegen);
  rec('sp', 'regSp', 4000, s.maxSp, s.spRegen);
  Object.keys(h.buffs).forEach((id) => {
    if (h.buffs[id].until > now) return;
    delete h.buffs[id];
    if (id === 'HLIF_CHANGE') { h.hp = Math.min(h.hp, 10); h.sp = Math.min(h.sp, 10); }
    homunLog(`🧬 ${homunName(h)}의 [${homunDb().skills[id].name}] 효과가 끝났습니다.`, 'system combat lg-detail');
  });
}

// 배고픔 1분에 1. 25 이하로 내려가면 먹이 하나(친밀도 +1, 배고픔 +10). 실제 시각으로만 흐른다(방치 계산의 시계와 무관)
function homunAdvance(p, now) {
  const out = { fed: 0, from: 0, to: 0 }, h = homunOf(p), k = homunKind(h);
  if (!h || !k) return out;
  out.from = out.to = homunStage(h);
  if (!homunActive(p) || !(now > h.hungerAt)) { h.hungerAt = now; return out; }
  const ticks = Math.floor((now - h.hungerAt) / k.hungryMs), inv = p.inventory || (p.inventory = {});
  h.hungerAt += ticks * k.hungryMs;
  for (let i = 0; i < ticks; i++) {
    h.hunger = Math.max(0, h.hunger - 1);
    if (h.hunger > HOMUN_FEED_AT) continue;
    if (!(inv[k.food] > 0)) { if (!h.hunger) break; continue; }
    if (--inv[k.food] <= 0) delete inv[k.food];
    h.intimacy = Math.min(100000, h.intimacy + (h.hunger >= 11 ? 100 : 50));
    h.hunger += 10; out.fed++;
  }
  out.to = homunStage(h);
  return out;
}
function homunStage(h) { return companionStage(Math.floor(h.intimacy / 100)); }

// ── 성장 ──
function homunGainExp(p, amount, random) {
  const h = homunActive(p), exp = homunDb() && homunDb().exp;
  if (!h || !(amount > 0)) return 0;
  if (h.lv >= HOMUN_MAX_LV) { h.exp = 0; return 0; }
  random = random || Math.random;
  const k = homunKind(h), from = h.lv;
  h.exp += amount;
  while (h.lv < HOMUN_MAX_LV && h.exp > exp[h.lv - 1]) {
    h.exp -= exp[h.lv - 1];
    h.lv++;
    if (h.lv % 3 === 0) h.points++;
    h.maxHp += homunRoll(k.growMin.hp, k.growMax.hp, random);
    h.maxSp += homunRoll(k.growMin.sp, k.growMax.sp, random);
    HOMUN_STATS.forEach((s) => { h.stat[s] += Math.floor(homunRoll(k.growMin[s], k.growMax[s], random) / 10) * 10; });
  }
  if (h.lv >= HOMUN_MAX_LV) h.exp = 0;
  if (h.lv === from) return 0;
  const s = homunStats(h);
  h.hp = s.maxHp; h.sp = s.maxSp;
  const nm = homunName(h);
  homunLog(`🧬 <b>${nm}</b>${companionJosa(nm, '이', '가')} 레벨 ${h.lv}이 되었습니다!${h.points ? ` 스킬 포인트 ${h.points}` : ''}`, 'level-up');
  return h.lv - from;
}
function homunSkillState(h, id) {
  const row = homunKind(h).skills.find((x) => x.id === id), lv = homunLv(h, id);
  if (!row) return '없는 스킬';
  if (lv >= row.max) return '최대';
  if (!lv && row.evolved && !h.evolved) return '진화 후';
  if (!lv && row.intimacy && h.intimacy < row.intimacy * 100) return `친밀도 ${row.intimacy} 필요`;
  const need = Object.entries(row.need || {}).find(([n, v]) => homunLv(h, n) < v);
  if (need) return `${homunDb().skills[need[0]].name} Lv.${need[1]} 필요`;
  return h.points > 0 ? '' : '포인트 없음';
}
function homunLearn(p, id) {
  const h = homunActive(p);
  if (!h || homunSkillState(h, id)) return false;
  h.points--; h.skills[id] = homunLv(h, id) + 1;
  return true;
}
function homunEvolveBlock(p) {
  const h = homunOf(p);
  if (!h) return '호문쿨루스가 없습니다.';
  if (h.evolved) return '이미 진화했습니다.';
  if (!homunActive(p)) return '곁에 있을 때만 진화할 수 있습니다.';
  if (h.intimacy < HOMUN_EVO_INTIMACY) return `친밀도 ${HOMUN_EVO_INTIMACY / 100}이 필요합니다.`;
  return (p.inventory || {})[HOMUN_STONE] > 0 ? '' : `${HOMUN_STONE}이 필요합니다.`;
}
function homunEvolve(p, random) {
  if (homunEvolveBlock(p) || !companionTakeItem(p, HOMUN_STONE)) return false;
  random = random || Math.random;
  const h = homunOf(p), k = homunKind(h), old = homunName(h);
  h.maxHp += homunRoll(k.evoMin.hp, k.evoMax.hp, random);
  h.maxSp += homunRoll(k.evoMin.sp, k.evoMax.sp, random);
  HOMUN_STATS.forEach((s) => { h.stat[s] += 10 * homunRoll(k.evoMin[s], k.evoMax[s], random); });
  h.evolved = true; h.intimacy = HOMUN_EVO_RESET;
  homunLog(`✨ <b>${old}</b>의 모습이 바뀌었습니다! 능력치가 오르고 친밀도는 ${HOMUN_EVO_RESET / 100}부터 다시 쌓입니다.`, 'level-up');
  return true;
}

// ── 주인의 스킬: 콜 호문클루스 · 안식 · 리저렉션 호문클루스 ──
function homunSkillBlock(name, p) {
  const h = homunOf(p);
  if (name === '콜 호문클루스') {
    if (!h) return (p.inventory || {})[HOMUN_ITEM] > 0 ? '' : `${HOMUN_ITEM} 1개가 필요합니다. 파머시로 만들 수 있습니다.`;
    return h.state === 'rest' ? '' : h.state === 'dead' ? '호문쿨루스가 쓰러져 있습니다. 리저렉션 호문클루스로 일으키세요.' : '이미 곁에 있습니다.';
  }
  if (name === '안식') {
    if (!homunActive(p)) return '곁에 있는 호문쿨루스가 없습니다.';
    return h.hp < homunStats(h).maxHp * 0.8 ? '호문쿨루스의 HP가 80% 이상일 때만 쉬게 할 수 있습니다.' : '';
  }
  if (name === '리저렉션 호문클루스') return h && h.state === 'dead' ? '' : '쓰러진 호문쿨루스가 없습니다.';
  return '';
}
function homunWake(h, now) { h.state = 'active'; h.hungerAt = h.tickAt = now; h.regHp = h.regSp = 0; }
function homunCall(p, now, random) {
  const c = p.companions;
  if (c.homun) { homunWake(c.homun, now); return { msg: `🧬 <b>[콜 호문클루스]</b> ${homunName(c.homun)}${companionJosa(homunName(c.homun), '을', '를')} 다시 불렀습니다.`, type: 'level-up' }; }
  if (!companionTakeItem(p, HOMUN_ITEM)) return { msg: `🧬 ${HOMUN_ITEM}가 없습니다.`, type: 'miss' };
  const kinds = Object.keys(homunDb().kinds), kind = kinds[Math.floor((random || Math.random)() * kinds.length)];
  c.homun = homunCreate(kind, now);
  const k = homunKind(c.homun);
  return { msg: `🧬 <b>[콜 호문클루스]</b> 엠브리오가 깨어나 <b>${k.emoji} ${k.name}</b>${companionJosa(k.name, '이', '가')} 태어났습니다! 먹이는 ${k.food}입니다.`, type: 'level-up' };
}
function homunRest(p) {
  const h = homunOf(p);
  h.state = 'rest'; h.buffs = {};
  return { msg: `😴 <b>[안식]</b> ${homunName(h)}${companionJosa(homunName(h), '이', '가')} 쉬러 들어갔습니다.`, type: 'system' };
}
function homunRevive(p, lv, now) {
  const h = homunOf(p);
  homunWake(h, now);
  h.hp = Math.max(1, Math.floor(homunStats(h, now).maxHp * 20 * lv / 100));
  return { msg: `💫 <b>[리저렉션 호문클루스 Lv.${lv}]</b> ${homunName(h)}${companionJosa(homunName(h), '이', '가')} HP ${20 * lv}%로 일어났습니다.`, type: 'heal' };
}
function homunWantsRevive(p) { const h = homunOf(p); return !!h && h.state === 'dead' && h.autoRevive !== false; }
function homunFall(p, by) {
  const h = homunOf(p);
  h.hp = 0; h.state = 'dead'; h.buffs = {};
  (G.battles || []).forEach((m) => { if (m.aimAt === 'homun') m.aimAt = 'player'; });
  recordCombatEvent('homun_down', { monster: by });
  if (G.silentSummary) (G.silentSummary.homunFalls || (G.silentSummary.homunFalls = [])).push({ by, at: Date.now() });
  homunLog(`💀 <b>${homunName(h)}</b>${companionJosa(homunName(h), '이', '가')} 쓰러졌습니다. (${by})${p.skills['리저렉션 호문클루스'] > 0 ? '' : ' 리저렉션 호문클루스를 배우면 일으킬 수 있습니다.'}`, 'warning');
}

// ── 누구를 노리는가: 비선공은 먼저 때린 쪽, 선공은 주인이 먼저 때리지 않았으면 호문쿨루스(원작 hom_setting 0x04) ──
function homunAimGuess(m) { return m.aimAt || (m.provoked || m.currentHp < (m.maxHp || m.hp || 0) ? 'player' : 'homun'); }
function homunAim(m) { return m.aimAt = homunAimGuess(m); }
function homunNear(m) {
  const w = G.combatWorld && G.combatWorld.homun;
  return !!w && Math.abs((m.distance || 1) - w.pos) <= Math.max(2, m.range || 1);
}
// 화면 표시도 부르므로 표적을 정하지 않고 읽기만 한다. 표적은 전투 차례에서만 정해야 방치 중과 결과가 같다
function homunInFight(p, m) { return homunActive(p) && (m.aimAt != null || monsterAlert(m, evaluateMonsterAi(m))); }
function homunLooksAt(p, m) { return !!homunInFight(p, m) && homunAimGuess(m) === 'homun'; }
function homunFaces(p, m) { return !!homunInFight(p, m) && homunAim(m) === 'homun'; }

// ── 공격 ──
function homunHit(h, m, raw, skill, sum) {
  m.provoked = true;
  const dealt = Math.min(Math.max(0, m.currentHp), raw);
  m.currentHp -= raw;
  m.homunDmg = (m.homunDmg || 0) + dealt;
  sum.hits++; sum.damage += raw;
  if (raw > 0) recordCombatEvent('damage_dealt', { target: m.name, amount: raw, action: 'homun', skill: skill || '평타' });
}
function homunLands(st, m, random) { return !!mobHeldBy(m) || random() * 100 < physicalHitRate(st.hit, mobFlee(m)); }
function homunPhysical(h, st, m, ratio, random) {
  const base = st.change ? st.matk : st.batk + st.atkMin + Math.floor(random() * Math.max(1, st.atkMax - st.atkMin));
  return elemDmg(DB, '무속성', m, defendedDamage(base * st.atkPct / 100 * ratio / 100, mobHardDef(m, m.def || 0), mobSoftDef(m, m.softDef || 0)));
}
function homunReady(h, id, now) {
  const lv = homunLv(h, id), d = homunDb().skills[id];
  return lv > 0 && h.sp >= d.sp[lv - 1] && !((h.cd[id] || 0) > now);
}
function homunSpend(h, id, now) {
  const lv = homunLv(h, id), d = homunDb().skills[id];
  h.sp -= d.sp[lv - 1];
  if (d.cool) h.cd[id] = now + d.cool[lv - 1];
  if (d.dur && id !== 'HVAN_EXPLOSION') h.buffs[id] = { lv, until: now + d.dur[lv - 1] };
  return lv;
}
function homunSkillSay(h, id, lv, text, type) { homunLog(`🧬 <b>${homunName(h)} [${homunDb().skills[id].name} Lv.${lv}]</b> ${text}`, type || 'system combat lg-detail'); }
function homunHealAmount(h, st, lv) {
  return Math.floor(Math.floor((h.lv + st.int) / 8) * (4 + 8 * lv) * (100 + 2 * homunLv(h, 'HLIF_BRAIN')) / 100);
}
function homunWounded(hp, max, p) { return hp > 0 && hp < max * ((p.options && p.options.healHpPct) || 60) / 100; }
// 스스로 쓰는 보조 스킬을 지금 쓸 까닭이 있는가
function homunWants(p, h, st, id) {
  const now = Date.now();
  if (id === 'HLIF_HEAL') return homunWounded(p.hp, p.maxHp, p) && (p.inventory || {})[homunDb().skills[id].item] > 0;
  if (id === 'HVAN_CHAOTIC') return homunWounded(p.hp, p.maxHp, p) || homunWounded(h.hp, st.maxHp, p);
  if (id === 'HAMI_CASTLE') return h.hp > st.maxHp * 0.3 && G.battles.some((m) => m.currentHp > 0 && m.aimAt === 'player');
  return !!homunDb().skills[id].dur && !homunBuff(h, id, now);
}
var HOMUN_SUPPORT = ['HLIF_HEAL', 'HVAN_CHAOTIC', 'HLIF_CHANGE', 'HAMI_BLOODLUST', 'HAMI_DEFENCE', 'HFLI_FLEET', 'HFLI_SPEED', 'HAMI_CASTLE', 'HLIF_AVOID'];
function homunSupport(p, h, random) {
  const now = Date.now();
  for (const id of HOMUN_SUPPORT) {
    if (h.auto[id] === false || !homunReady(h, id, now) || !homunWants(p, h, homunStats(h, now), id)) continue;
    homunCastSupport(p, h, id, random);
    return true;
  }
  return false;
}
function homunCastSupport(p, h, id, random) {
  const now = Date.now(), lv = homunSpend(h, id, now), st = homunStats(h, now);
  if (id === 'HLIF_HEAL') {
    companionTakeItem(p, homunDb().skills[id].item);
    const heal = Math.min(p.maxHp - p.hp, homunHealAmount(h, st, lv));
    p.hp += heal; homunSkillSay(h, id, lv, `HP +${heal}`, 'heal');
  } else if (id === 'HVAN_CHAOTIC') {
    const self = [20, 50, 25, 50, 34][lv - 1], owner = self + [30, 10, 50, 4, 33][lv - 1], roll = homunRoll(1, 100, random);
    const foe = G.battles.find((m) => m.currentHp > 0 && m.aimAt === 'player');
    const amount = homunHealAmount(h, st, homunRoll(1, lv, random));
    if (roll > self && roll <= owner) { const n = Math.min(p.maxHp - p.hp, amount); p.hp += n; homunSkillSay(h, id, lv, `주인 HP +${n}`, 'heal'); }
    else if (roll > owner && foe) { const n = Math.min((foe.maxHp || foe.hp) - foe.currentHp, amount); foe.currentHp += n; homunSkillSay(h, id, lv, `${foe.name}의 HP +${n}`, 'warning'); }
    else { const n = Math.min(st.maxHp - h.hp, amount); h.hp += n; homunSkillSay(h, id, lv, `자신의 HP +${n}`, 'heal'); }
  } else if (id === 'HAMI_CASTLE') {
    const m = G.battles.filter((x) => x.currentHp > 0 && x.aimAt === 'player').sort((a, b) => (a.distance || 1) - (b.distance || 1))[0];
    if (random() * 100 < 20 * lv) { m.aimAt = 'homun'; homunSkillSay(h, id, lv, `${m.name}${companionJosa(m.name, '을', '를')} 대신 맡았습니다.`); }
    else homunSkillSay(h, id, lv, '자리를 바꾸지 못했습니다.', 'miss');
  } else {
    if (id === 'HLIF_CHANGE') { h.hp = st.maxHp; h.sp = st.maxSp; }
    homunSkillSay(h, id, lv, HOMUN_SKILL_DESC[id]);
  }
}
// 공격 스킬은 곧 쓸 보조 스킬의 SP를 남기고 쓴다
function homunAttackSkill(h, st, now) {
  const id = ['HFLI_MOON', 'HVAN_CAPRICE'].find((x) => homunLv(h, x) > 0);
  if (!id || h.auto[id] === false || !homunReady(h, id, now)) return null;
  const sk = homunDb().skills, cost = (x) => sk[x].sp[homunLv(h, x) - 1];
  const keep = Math.max(0, ...HOMUN_SUPPORT.filter((x) => homunLv(h, x) > 0 && h.auto[x] !== false && cost(x) + cost(id) <= st.maxSp).map(cost));
  return h.sp - cost(id) >= keep ? id : null;
}
function homunStrike(h, st, m, id, sum, random) {
  if (id) {
    const lv = homunSpend(h, id, Date.now()), name = homunDb().skills[id].name;
    sum.skills[name] = (sum.skills[name] || 0) + 1;
    if (id === 'HFLI_MOON') { if (homunLands(st, m, random)) homunHit(h, m, homunPhysical(h, st, m, 110 + 110 * lv, random), name, sum); else sum.miss++; return; }
    const elem = ['수속성', '화속성', '풍속성', '지속성'][Math.floor(random() * 4)];
    homunHit(h, m, lv * magicDamage(st.matk, m, {}, elemRate(DB.elementMatrix, elem, mobElem(m), mobElemLv(m))), name, sum);
    return;
  }
  if (!homunLands(st, m, random)) { m.provoked = true; sum.miss++; return; }
  const damage = homunPhysical(h, st, m, 100, random);
  homunHit(h, m, damage, null, sum);
  if (st.lust && damage > 0 && random() * 100 < 9 * st.lust) h.hp = Math.min(st.maxHp, h.hp + Math.floor(damage / 5));
}
// 한 번의 행동 시간(elapsed) 동안 걷고 때린다. processTurn이 플레이어 행동 뒤에 부른다
function homunTurn(p, elapsed, random) {
  const h = homunActive(p);
  if (!h || !G.combatWorld) return;
  random = random || Math.random;
  const now = Date.now();
  homunPass(p, now);
  const aim = combatTarget(), pick = () => (aim && !aim.conceal && aim.currentHp > 0 ? aim : G.battles.filter((m) => !m.conceal && m.currentHp > 0).sort((a, b) => (a.distance || 1) - (b.distance || 1))[0]);
  if (!pick()) return;
  homunSupport(p, h, random);
  const w = G.combatWorld.homun || (G.combatWorld.homun = { pos: 0, wait: 0 }), st = homunStats(h, now), sum = { hits: 0, miss: 0, damage: 0, skills: {} };
  let last = null;
  w.wait += elapsed;
  for (let i = 0; i < 20 && w.wait >= st.stepMs; i++) {
    const m = pick();
    if (!m) break;
    const id = homunAttackSkill(h, st, now), reach = id ? homunDb().skills[id].range : st.range;
    const gap = Math.abs((m.distance || 1) - w.pos) - reach;
    if (gap > 0) {
      const steps = Math.min(gap, Math.floor(w.wait / st.stepMs));
      w.pos += Math.sign((m.distance || 1) - w.pos) * steps;
      w.wait -= steps * st.stepMs;
      if (steps < gap) break;
    }
    if (w.wait < st.delay) break;
    w.wait -= st.delay;
    homunAim(m); last = m;
    homunStrike(h, st, m, id, sum, random);
  }
  w.wait = Math.min(w.wait, st.delay);
  if (!last) return;
  const skills = Object.keys(sum.skills).map((n) => `[${n}]`).join(' ');
  if (sum.hits) homunLog(`🧬 ${homunName(h)}${companionJosa(homunName(h), '이', '가')} ${last.name}${companionJosa(last.name, '을', '를')} ${skills ? skills + ' ' : ''}${sum.hits}회 공격 · <span class="hl-dmg">${sum.damage}</span> 피해`, 'dmg-dealt');
  else homunLog(`🧬 ${homunName(h)}의 공격이 ${last.name}에게 빗나갔습니다.`, 'miss');
}

// 몬스터가 호문쿨루스를 때린다. 상태이상은 걸지 않는다(피해만)
function homunTake(p, m, count, mobSkill, random, stats) {
  const h = homunActive(p);
  if (!h || !(count > 0)) return;
  random = random || Math.random;
  const st = homunStats(h), flee = combatFlee(st, counterattackCount(G.battles.filter((x) => homunFaces(p, x))));
  const rate = physicalHitRate(mobHit(m), flee), def = { hard: st.def, soft: st.softDef, mhard: st.mdef, msoft: st.softMdef };
  let sum = 0, hit = 0, helped = false;
  for (let i = 0; i < count && h.hp > 0 && m.currentHp > 0; i++) {
    const inf = mobSkill || rollMobInflict(m, false, random, { mobs: G.battles, foes: 2 }) || (m._cast || i ? null : rollOwnSkill(m, random));
    if (m._cast) break;
    if (inf?.escape) { escapeMonster(m, evaluateMonsterAi(m), stats, G.combatWorld, homunLog, inf); helped = true; break; }
    if (inf && inf.kind === 'self') { castMobSelf(m, inf, homunLog, random); helped = true; if (inf.morph) break; continue; }
    if (inf && (inf.kind === 'only' || inf.fail && random() * 100 < inf.fail)) continue;
    if ((!inf || inf.kind === 'hit' && !inf.sure) && random() * 100 >= (inf && inf.hitPct ? physicalHitRate(mobHit(m), flee, inf.hitPct) : rate)) continue;
    const damage = inf ? mobSkillHit(m, inf, def, h.hp, random).dealt : defendedDamage(mobAtk(m) * mobRoll(m, random), def.hard, def.soft);
    if (inf && inf.boom) mobBoom(m);
    else if (inf && inf.drain) m.currentHp = Math.min(m.maxHp || m.hp, m.currentHp + damage);
    h.hp -= damage; sum += damage; hit++;
  }
  if (!hit && (m._cast || helped)) return;
  if (!hit) { homunLog(`🌀 ${homunName(h)}${companionJosa(homunName(h), '이', '가')} ${m.name}의 공격을 피했습니다.`, 'miss'); return; }
  recordCombatEvent('homun_hurt', { monster: m.name, amount: sum });
  homunLog(`🩸 ${m.name}${companionJosa(m.name, '이', '가')} ${homunName(h)}${companionJosa(homunName(h), '을', '를')} 공격! <span class="hl-dmg">${sum}</span> 피해. (HP ${Math.max(0, h.hp)}/${st.maxHp})`, 'dmg-recv');
  if (h.hp <= 0) homunFall(p, m.name);
}

// 직접 쓰는 기술. 쓰러진 적의 보상은 다음 행동의 공용 처리가 준다
function homunUseBlock(p, id) {
  const h = homunActive(p);
  if (!h) return '곁에 있을 때만 쓸 수 있습니다.';
  if (!homunLv(h, id)) return '배우지 않았습니다.';
  if (!G.combatWorld || !G.battles.some((m) => m.currentHp > 0)) return '싸우는 중에만 쓸 수 있습니다.';
  return homunReady(h, id, Date.now()) ? '' : 'SP가 모자라거나 아직 쓸 수 없습니다.';
}
function homunUse(p, id, random) {
  if (homunUseBlock(p, id)) return false;
  random = random || Math.random;
  const h = homunOf(p), st = homunStats(h), sum = { hits: 0, miss: 0, damage: 0, skills: {} }, name = homunDb().skills[id].name, power = h.intimacy;
  const foes = G.battles.filter((m) => m.currentHp > 0), lv = homunSpend(h, id, Date.now());
  h.intimacy = HOMUN_HATE;
  if (id === 'HFLI_SBR44') {
    const aim = combatTarget(), m = aim && aim.currentHp > 0 ? aim : foes[0];
    homunAim(m); m.provoked = true;
    if (homunLands(st, m, random)) homunHit(h, m, elemDmg(DB, '무속성', m, defendedDamage(power * lv, mobHardDef(m, m.def || 0), mobSoftDef(m, m.softDef || 0))), name, sum);
  } else {
    const pos = (G.combatWorld.homun && G.combatWorld.homun.pos) || 0, damage = Math.floor(st.maxHp * (50 + 50 * lv) / 100);
    foes.filter((m) => Math.abs((m.distance || 1) - pos) <= homunDb().skills[id].splash).forEach((m) => { homunAim(m); homunHit(h, m, damage, name, sum); });
  }
  homunSkillSay(h, id, lv, sum.hits ? `<span class="hl-dmg">${sum.damage}</span> 피해!` : '빗나갔습니다.', sum.hits ? 'crit' : 'miss');
  if (id === 'HVAN_EXPLOSION') homunFall(p, name);
  return true;
}

// ── 보상: 준 피해 비율만큼 호문쿨루스도 경험치를 얻는다. 그 몫의 직업 경험치는 사라진다(mob.cpp, 리뉴얼 이전) ──
function homunShareExp(p, mon, exp, jexp) {
  const plain = { exp, jexp }, h = homunActive(p), sum = G.silentSummary;
  if (!h) return plain;
  let own, job, mine;
  if (mon.currentHp == null) {                        // 방치 추정 구간: 표본의 평균 비율
    const avg = sum && sum.homunShare;
    if (!avg || !avg.n) return plain;
    own = avg.own / avg.n; job = avg.job / avg.n; mine = avg.mine / avg.n;
  } else {
    const share = Math.min(1, (mon.homunDmg || 0) / (mon.maxHp || mon.hp || 1)), bonus = share > 0 && share < 1 ? HOMUN_ATTACKER_BONUS : 1;
    own = bonus; job = (1 - share) * bonus; mine = share * bonus;
    if (sum) { const a = sum.homunShare || (sum.homunShare = { n: 0, own: 0, job: 0, mine: 0 }); a.n++; a.own += own; a.job += job; a.mine += mine; }
  }
  homunGainExp(p, Math.floor(exp * mine));
  return { exp: Math.floor(exp * own), jexp: Math.floor(jexp * job) };
}

// ── 주인에게 걸리는 효과 ──
function homunOwnerBonus(p, fx) {
  const h = homunActive(p), lv = h && homunBuff(h, 'HAMI_DEFENCE');
  if (!lv || !fx) return fx;
  fx.stat.vit += 2 * lv;
  fx.ledger.push({ source: '호문쿨루스 디펜스', sourceType: 'pet', type: 'stat', key: 'vit', value: 2 * lv, active: true });
  return fx;
}
function homunSearchMul(p) { const h = homunActive(p); return h ? 1 - 0.1 * homunBuff(h, 'HLIF_AVOID') : 1; }

// ── 방치 결산 한 줄 ──
function homunAwayStart(p, now) {
  const r = homunAdvance(p, now), h = homunOf(p);
  return h ? { fed: r.fed, lv: h.lv, from: r.from, to: r.to, start: now } : null;
}
function homunAwayLine(p, a, summary, sampleMs) {
  const h = homunOf(p), k = homunKind(h);
  if (!a || !k) return '';
  const bits = [], left = (p.inventory || {})[k.food] || 0, falls = summary.homunFalls || [];
  if (h.lv > a.lv) bits.push(`Lv ${a.lv}→<b>${h.lv}</b>`);
  if (a.fed) bits.push(`${k.food} ${a.fed}개 먹음`);
  if (a.to !== a.from) bits.push(`${COMPANION_STAGE_NAMES[a.from]} → ${COMPANION_STAGE_NAMES[a.to]}`);
  if (falls.length) bits.push(`${falls.length}번 쓰러짐(처음은 ${Math.max(0, Math.round((falls[0].at - (a.start - sampleMs)) / 60000))}분 뒤 ${falls[0].by})`);
  if (h.state === 'dead') bits.push('쓰러져 있음');
  if (h.state === 'rest') bits.push('쉬는 중');
  if (!left && h.state === 'active') bits.push(`${k.food} 없음 · 친밀도가 멈춤`);
  return `🧬 <b>${homunName(h)}</b>: ${bits.join(' · ') || '무사함'}`;
}

// ── 조언 (싸운 뒤). 친밀도가 낮으면 수치만, 보통이면 해석까지, 친하면 권유까지 ──
function homunReview(p) {
  const out = { fights: 0, taken: 0, magic: 0, byMob: {}, ticks: 0, last: '' };
  (p.combatRecords || []).slice(-8).forEach((r) => {
    out.fights++; out.ticks += Math.max(1, (r.endedTick || 0) - (r.startedTick || 0));
    (r.rawEvents || []).forEach((e) => {
      if (e.type === 'damage_taken' && e.monster) { out.taken += e.amount; if (e.magic) out.magic += e.amount; out.byMob[e.monster] = (out.byMob[e.monster] || 0) + e.amount; }
      if (e.type === 'kill') out.last = e.monster;
    });
  });
  return out;
}
function homunBattleAdvice(p, s, h) {
  const r = homunReview(p), mob = r.last && Object.values(DB.monsters).find((m) => m && m.name === r.last);
  if (!r.fights) return null;
  if (h.kind === 'LIF') {
    const pots = companionPotionCount(p), pct = Math.round(r.taken * 100 / r.fights / (p.maxHp || 1));
    return [`최근 ${r.fights}번 싸워서 받은 피해 ${r.taken.toLocaleString()}, 물약 ${pots}개.`, `한 번에 최대 HP의 ${pct}%씩 잃고 있어.`, pct >= 50 || pots <= 5 ? '물약을 더 챙기자.' : '이 정도면 오래 버틸 수 있어.'];
  }
  if (h.kind === 'AMISTR') {
    const top = Object.entries(r.byMob).sort((a, b) => b[1] - a[1])[0];
    if (!top) return [`최근 ${r.fights}번 싸워서 받은 피해 0.`, '아무도 널 건드리지 못했어.', '더 센 곳도 괜찮겠어.'];
    const magic = r.magic * 2 > r.taken;
    return [`가장 많이 때린 건 ${top[0]}, 피해의 ${Math.round(top[1] * 100 / r.taken)}%.`, magic ? '절반 넘게 마법이야.' : '거의 몸으로 맞은 피해야.', magic ? '마법 방어를 올리자.' : '갑옷과 방패부터 손보자.'];
  }
  if (!mob) return null;
  if (h.kind === 'FILIR') {
    const j = companionJudge(s, mob), turns = Math.round(r.ticks * 10 / r.fights) / 10;
    return [`${mob.name} 명중 ${j.hr}%, 한 번 싸우는 데 ${turns}번 움직였어.`, j.hr < 95 ? '빗나가는 만큼 오래 걸려.' : '거의 다 맞고 있어.', j.hr < 95 ? `HIT를 ${j.needHit} 올리자.` : '공격 속도를 올리면 더 빨라져.'];
  }
  const rate = (e) => Math.round(elemRate(DB.elementMatrix, e, mob.element || '무속성', mobElemLv(mob)) * 100);
  const mine = p.weaponElement || '무속성', best = ['화속성', '수속성', '풍속성', '지속성', '성속성', '무속성'].sort((a, b) => rate(b) - rate(a))[0];
  return [`${mob.name}: ${mine} 공격 ${rate(mine)}%, ${best} 공격 ${rate(best)}%.`, rate(best) > rate(mine) ? `${best}이 더 잘 들어.` : '지금 속성이 가장 잘 들어.', rate(best) > rate(mine) ? `${best} 무기나 부여를 써 보자.` : '이대로 가자.'];
}
function homunSelfAdvice(p, h) {
  const k = homunKind(h), food = (p.inventory || {})[k.food] || 0;
  if (h.state === 'dead') return null;
  if (h.points > 0 && k.skills.some((x) => !homunSkillState(h, x.id))) return [`내 스킬 포인트 ${h.points}.`, '아직 안 쓴 힘이 있어.', '호문쿨루스 창에서 골라 줘.'];
  if (food <= 3) return [`${k.food} ${food}개, 배 ${h.hunger}/100.`, '떨어지면 더 친해질 수 없어.', `${k.food}${companionJosa(k.food, '을', '를')} 구해 줘.`];
  if (!h.evolved && h.intimacy >= HOMUN_EVO_INTIMACY) return [`친밀도 ${Math.floor(h.intimacy / 100)}.`, `${HOMUN_STONE}만 있으면 모습이 바뀔 것 같아.`, homunEvolveBlock(p) ? `${HOMUN_STONE}을 구하자.` : '지금 진화시켜 줘.'];
  return null;
}
// 재료를 그냥 파는 것보다 만들어 파는 쪽이 남는 것 가운데 가장 나은 하나
function homunTradeAdvice(p, s) {
  if (typeof homunCraftChoices !== 'function') return null;
  const top = homunCraftChoices(p, s).filter((x) => x.gain > 0).sort((a, b) => b.gain - a.gain)[0];
  if (!top) return null;
  return [`${top.name} 성공률 ${Math.round(top.rate)}%, 하나에 +${Math.round(top.gain).toLocaleString()}z.`, '재료를 그냥 파는 것보다 나아.', `지금 재료로 ${top.count}개 만들 수 있어.`];
}
function homunAdvice(p, s, ask, now) {
  const h = homunActive(p);
  if (!h || !s) return false;
  now = now != null ? now : Date.now();
  const stage = homunStage(h), depth = stage >= 3 ? 3 : stage === 2 ? 2 : 1;
  const list = [['self', homunSelfAdvice(p, h)], ['battle', homunBattleAdvice(p, s, h)], ['trade', homunTradeAdvice(p, s)]].filter((x) => x[1]);
  const text = (lines) => `🧬 ${homunName(h)}: ${lines.slice(0, depth).join(' ')}`;
  if (ask) { list.forEach((x) => homunLog(text(x[1]), 'npc')); return list.length > 0; }   // 직접 물으면 조언을 꺼 두었어도 답한다
  // 8분에 한 번, 가장 오래 하지 않은 이야기부터
  const last = (key) => p.companions.advice.lastSaid['homun:' + key] || 0;
  if (now - Math.max(last('self'), last('battle'), last('trade')) < 8 * 60 * 1000) return false;
  const next = list.sort((a, b) => last(a[0]) - last(b[0]))[0];
  return !!next && companionSay(p, 'homun:' + next[0], text(next[1]), { now });
}

// ── 접속 중 시간 ──
function homunTickOnline(p, now) {
  if (!homunOf(p) || companionIsReplay()) return;
  const r = homunAdvance(p, now), h = homunOf(p);
  homunPass(p, now);
  if (r.to > r.from) homunLog(`💞 ${homunName(h)}${companionJosa(homunName(h), '과', '와')}의 친밀도: <b>${COMPANION_STAGE_NAMES[r.to]}</b>`, 'level-up');
}

// ── 화면 ──
function homunHud(p) {
  const h = homunOf(p);
  if (!h || !homunKind(h) || !homunUsable(p)) return null;
  const st = homunStats(h), text = { active: `${Math.ceil(h.hp * 100 / st.maxHp)}%`, rest: '휴식', dead: '쓰러짐' }[h.state];
  return { short: text, details: `${homunName(h)} Lv.${h.lv} · HP ${Math.max(0, h.hp)}/${st.maxHp} · SP ${h.sp}/${st.maxSp}` };
}
function homunSyncButton() {
  const b = typeof document !== 'undefined' && document.getElementById('ctx-homun'), p = typeof G !== 'undefined' && G.player;
  if (b) b.style.display = p && (homunOf(p) || (p.skills && p.skills['생명 윤리'] > 0)) ? '' : 'none';
}
function homunUi(act, arg) {
  const p = typeof G !== 'undefined' && G.player, h = homunOf(p);
  if (!p) return;
  if (act === 'skill') { useSkill(arg); setTimeout(showHomunModal, 0); return; }
  if (!h) return;
  if (act === 'learn') homunLearn(p, arg);
  else if (act === 'auto') h.auto[arg] = h.auto[arg] === false;
  else if (act === 'revive') h.autoRevive = h.autoRevive === false;
  else if (act === 'use') {
    if (!confirm(`${homunDb().skills[arg].name}: ${HOMUN_SKILL_DESC[arg]}\n\n지금 쓸까요?`)) return;
    homunUse(p, arg);
  } else if (act === 'advice') p.companions.advice.on = !p.companions.advice.on;
  else if (act === 'evolve') homunEvolve(p);
  else if (act === 'release') {
    if (!confirm(`${homunName(h)} Lv.${h.lv}을(를) 떠나보냅니다. 레벨·친밀도·스킬이 모두 사라지고 되돌릴 수 없습니다.`)) return;
    homunLog(`🧬 ${homunName(h)}${companionJosa(homunName(h), '을', '를')} 떠나보냈습니다.`, 'system');
    p.companions.homun = null;
  }
  if (typeof saveLocal === 'function') saveLocal();
  if (typeof updateUI === 'function') updateUI();
  showHomunModal();
}
function homunOwnerSkillButton(p, name, label) {
  const why = p.skills && p.skills[name] > 0 ? homunSkillBlock(name, p) : `${name}${companionJosa(name, '을', '를')} 먼저 배우세요.`;
  return `<div class="cmp-row"><span class="cmp-sub">${why || `${name} · SP ${skillSpCost(DB.skills[name], p.skills[name], calcStats())}`}</span><button class="m-btn${why ? '' : ' ok'}"${why ? ' disabled' : ''} onclick="homunUi('skill','${name}')">${label}</button></div>`;
}
function homunSkillRows(h) {
  return homunKind(h).skills.map(({ id, max }) => {
    const d = homunDb().skills[id], lv = homunLv(h, id), why = homunSkillState(h, id), now = Date.now(), wait = Math.ceil(((h.cd[id] || 0) - now) / 1000);
    const auto = h.auto[id] !== false, on = homunBuff(h, id, now);
    const note = [d.sp && lv ? `SP ${d.sp[lv - 1]}` : '', on ? `${Math.ceil((h.buffs[id].until - now) / 1000)}초 남음` : wait > 0 ? `${wait}초 뒤` : ''].filter(Boolean).join(' · ');
    const use = !lv || HOMUN_PASSIVE[id] ? '' : HOMUN_MANUAL.includes(id) ? `<button class="m-btn" onclick="homunUi('use','${id}')">쓰기</button>`
      : `<button class="m-btn${auto ? ' ok' : ''}" aria-pressed="${auto}" onclick="homunUi('auto','${id}')">자동 ${auto ? '켬' : '끔'}</button>`;
    const learn = why === '최대' ? '' : `<button class="m-btn${why ? '' : ' ok'}"${why ? ' disabled' : ''} onclick="homunUi('learn','${id}')">${why || '배우기'}</button>`;
    return `<div class="hm-skill"><div><b>${d.name}</b> Lv.${lv}/${max} <span class="cmp-sub">${note}</span><div class="cmp-sub">${HOMUN_PASSIVE[id] || HOMUN_SKILL_DESC[id]}</div></div><div class="hm-btns">${use}${learn}</div></div>`;
  }).join('');
}
function homunBar(label, now, max, color) {
  return `<div class="hm-bar"><span>${label}</span><i><b style="width:${Math.max(0, Math.min(100, now * 100 / (max || 1)))}%;background:${color}"></b></i><span>${Math.max(0, now).toLocaleString()}/${max.toLocaleString()}</span></div>`;
}
function homunBodyHtml(p) {
  const h = homunOf(p), inv = p.inventory || {};
  if (!h) return `<p>${HOMUN_ITEM}에서 태어나 함께 싸우는 생명체입니다. 리프·아미스트르·필리르·바닐미르 가운데 하나가 무작위로 태어납니다.</p>
    <div class="cmp-head">부르는 순서</div><div>1. 파머시로 ${HOMUN_ITEM}를 만듭니다. 지금 <b>${inv[HOMUN_ITEM] || 0}</b>개</div>
    <div class="cmp-sub">재료는 이그드라실의 이슬·생명의 씨앗·유리관·약사발이며 일반 포션 제조 메뉴얼이 있어야 합니다. 알데바란의 연금술 재료 상인과 알케미스트 길드 판매원이 팝니다.</div>
    <div>2. 콜 호문클루스를 씁니다.</div>${homunOwnerSkillButton(p, '콜 호문클루스', '부르기')}`;
  const k = homunKind(h), st = homunStats(h), stage = homunStage(h), food = inv[k.food] || 0, need = homunDb().exp[h.lv - 1], evo = homunEvolveBlock(p);
  const state = { active: '함께 싸우는 중', rest: '쉬는 중', dead: '쓰러짐' }[homunUsable(p) || h.state === 'dead' ? h.state : 'rest'];
  const action = h.state === 'dead' ? homunOwnerSkillButton(p, '리저렉션 호문클루스', '일으키기') : h.state === 'rest' ? homunOwnerSkillButton(p, '콜 호문클루스', '부르기') : homunOwnerSkillButton(p, '안식', '쉬게 하기');
  return `<div class="cmp-row"><span><b style="font-size:14px">${k.emoji} ${homunName(h)}</b> Lv.${h.lv} <span class="cmp-sub">${k.race}</span></span><b>${state}</b></div>
    ${homunBar('HP', h.state === 'dead' ? 0 : h.hp, st.maxHp, '#c0392b')}${homunBar('SP', h.sp, st.maxSp, '#2980b9')}${h.lv < HOMUN_MAX_LV ? homunBar('EXP', h.exp, need, '#b8860b') : ''}
    ${action}<div class="cmp-row"><span class="cmp-sub">쓰러지면 리저렉션 호문클루스로 바로 일으키기(핫바 등록 없이)</span><button class="m-btn${h.autoRevive !== false ? ' ok' : ''}" aria-pressed="${h.autoRevive !== false}" onclick="homunUi('revive')">자동 ${h.autoRevive !== false ? '켬' : '끔'}</button></div>
    <div class="cmp-head">돌보기</div><div>친밀도 <b>${COMPANION_STAGE_NAMES[stage]}</b> <span class="cmp-sub">${Math.floor(h.intimacy / 100)}/1000</span> · 배 ${h.hunger}/100</div>
    <div>${k.food} <b>${food}</b>개 <span class="cmp-sub">배고프면 10분에 하나씩 알아서 먹습니다. 떨어지면 친밀도가 멈춥니다.</span></div>
    ${h.evolved ? '' : `<div class="cmp-row"><span>진화 <span class="cmp-sub">${evo || `${HOMUN_STONE} 1개를 씁니다.`}</span></span><button class="m-btn${evo ? '' : ' ok'}"${evo ? ' disabled' : ''} onclick="homunUi('evolve')">진화</button></div>`}
    <div class="cmp-head">능력</div><div class="hm-stats">${HOMUN_STATS.map((x) => `<span>${x.toUpperCase()} <b>${st[x]}</b></span>`).join('')}</div>
    <div class="cmp-sub">공격 ${Math.floor((st.batk + st.atkMin) * st.atkPct / 100)}~${Math.floor((st.batk + st.atkMax) * st.atkPct / 100)} · 마법 ${st.matk} · 방어 ${st.def}+${st.softDef} · 마법 방어 ${st.mdef}+${st.softMdef} · 명중 ${st.hit} · 회피 ${st.flee} · 공격 간격 ${(st.delay / 1000).toFixed(2)}초</div>
    <div class="cmp-head">스킬 <span class="cmp-sub">포인트 ${h.points} · 3레벨마다 1점</span></div>${homunSkillRows(h)}`;
}
function showHomunModal() {
  const p = typeof G !== 'undefined' && G.player;
  if (!p || typeof openModal !== 'function') return;
  companionNormalize(p);
  homunTickOnline(p, Date.now());
  const css = '<style>.hm-skill{display:flex;gap:8px;justify-content:space-between;align-items:center;padding:6px 0;border-top:1px solid var(--border)}.hm-skill>div:first-child{min-width:0;flex:1}.hm-btns{display:flex;flex-direction:column;gap:4px;flex:none}.hm-btns .m-btn{white-space:nowrap}'
    + '.hm-bar{display:grid;grid-template-columns:32px 1fr auto;gap:6px;align-items:center;font-size:11px}.hm-bar i{height:8px;background:var(--border);border-radius:4px;overflow:hidden}.hm-bar i b{display:block;height:100%}.hm-stats{display:grid;grid-template-columns:repeat(3,1fr);gap:2px 8px}</style>';
  const h = homunOf(p);
  openModal('🧬 호문쿨루스', `${COMPANION_CSS}${css}<div style="font-size:12px;line-height:1.7;text-align:left">${homunBodyHtml(p)}</div>`, (h ? [
    { label: '💬 어떻게 보여?', action: () => { if (!homunAdvice(p, calcStats(), true)) homunLog('🧬 지금은 들려줄 말이 없습니다.', 'system'); } },
    { label: p.companions.advice.on ? '🔕 조언 끄기' : '🔔 조언 켜기', close: false, action: () => homunUi('advice') },
    { label: '떠나보내기', close: false, action: () => homunUi('release') },
  ] : []).concat([{ label: '닫기', action: () => {} }]));
}
