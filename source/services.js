(function(){
'use strict';

// TextRAG service-system completion layer.
// Built after block-engine-logic so existing globals remain canonical;
// this layer replaces only the five scoped systems for this session.

const SVC_REFINABLE_TYPES = new Set(['무기','방패','갑옷','투구_상단','투구_중단','투구_하단','걸칠것','신발']);
const SVC_CRAFT_SKILLS = new Set([
  '파머시','화살 제조',
  '단검 제작','검 제작','양손검 제작','도끼 제작','너클 제작','메이스 제작','창 제작',
  '철 제조','속성석 제조','강철 제조'
]);
const SVC_TARGET_SERVICES = new Set(['dungeon_access','exchange','exchange_gem','exchange_smile']);

function svcHtml(v){
  return String(v == null ? '' : v)
    .replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;')
    .replace(/"/g,'&quot;').replace(/'/g,'&#39;');
}
function svcCloneInventory(inv){ return Object.assign({}, inv || {}); }
function svcSave(){
  if(typeof saveLocal === 'function'){
    try{ saveLocal(); }catch(e){}
  }
}
function svcStopHunt(){
  G.battles = [];
  clearTimeout(G.huntTimer);
  G.autoHunt = false;
  let hb = document.getElementById('hunt-btn');
  if(hb){ hb.classList.remove('hunt-on'); hb.textContent = '▶ 자동사냥'; }
}

// ══════════════════════════════════════════════
// 1차-1. 제련 — 장착/인벤토리 공용
// ══════════════════════════════════════════════

function svcRefineMeta(itemKey){
  let parsed = parseItem(itemKey);
  if(!parsed || !parsed.base || !SVC_REFINABLE_TYPES.has(parsed.base.type)) return null;
  let cur = Number(parsed.refine)||0;
  let refKey = '방어구';
  if(parsed.base.type === '무기'){
    let wLv = parsed.base.weaponLv || 1;
    refKey = '무기' + Math.min(4, Math.max(1, wLv));
  }
  let refData = DB.refine && DB.refine[refKey];
  let ore = refData ? refData.ore : '에르늄';
  let cost = refData ? refData.cost : 2000;
  let rates = refData ? refData.rates : [100,100,100,100,60,60,50,40,20,10];
  let rate = rates[cur] == null ? 20 : rates[cur];
  return {key:itemKey, parsed, def:parsed.base, cur, refKey, ore, cost, rate};
}
function svcRefineRates(m){
  return DB.refine?.[m.refKey]?.rates || [100,100,100,100,60,60,50,40,20,10];
}
// 지금 제련도에서 goal까지 한 번도 실패하지 않을 확률(%)
function svcRefineChance(m, goal){
  let rates = svcRefineRates(m), c = 100;
  for(let step = m.cur; step < goal; step++) c *= (rates[step] == null ? 20 : rates[step]) / 100;
  return Number(c.toFixed(c < 1 ? 2 : 1));
}
function svcRefineGuide(m){
  if(m.cur>=10) return '';
  let rates=svcRefineRates(m), rows='';
  for(let step=m.cur;step<10;step++){
    rows+=`<tr><td>+${step} → +${step+1}</td><td>${rates[step]==null?20:rates[step]}%</td><td>${svcRefineChance(m,step+1)}%</td></tr>`;
  }
  return `<details class="rf-guide"><summary>단계별 확률 보기</summary>
    <table><thead><tr><th>단계</th><th>성공률</th><th>여기까지 이어서 성공</th></tr></thead><tbody>${rows}</tbody></table></details>`;
}
// 지금 제련할 수 없는 이유. 할 수 있으면 ''
function svcRefineBlock(m){
  let p = G.player;
  if(m.cur >= 10) return '최대 제련도';
  if(!(p.inventory[m.ore] > 0)) return `${m.ore} 없음`;
  if(p.zeny < m.cost) return '제니 부족';
  return '';
}
function svcRefineName(m){ return svcHtml(getItemDisplayName(m.parsed)); }
function svcRefineRow(target, note){
  let m = svcRefineMeta(target.key);
  if(!m) return '';
  let idx = window.__svcRefineTargets.push(target) - 1, block = svcRefineBlock(m);
  let state = m.cur >= 10 ? block : `+${m.cur} → +${m.cur+1} · ${m.rate}%${block ? ` · ${svcHtml(block)}` : ''}`;
  return `<button type="button" class="rf-row${block ? ' off' : ''}" onclick="svcRefineOpen(${idx})">
    <span class="rf-name">${svcRefineName(m)}${note ? ` <small>${svcHtml(note)}</small>` : ''}</span>
    <span class="rf-state${m.rate < 100 && !block ? ' risk' : ''}">${state}</span></button>`;
}
function svcRefineList(){
  let p = G.player, equipRows = '', ready = '', blocked = '', blockedCount = 0, ores = new Set();
  window.__svcRefineTargets = [];
  const slots = ['무기','방패','갑옷','투구_상단','투구_중단','투구_하단','걸칠것','신발'];
  slots.forEach(sl=>{
    let key = p.equip && p.equip[sl], m = key && svcRefineMeta(key);
    if(!m) return;
    ores.add(m.ore);
    equipRows += svcRefineRow({source:'equip', slot:sl, key}, sl.replace('_',' '));
  });
  Object.keys(p.inventory || {}).filter(k=>p.inventory[k] > 0).map(key=>({key, m:svcRefineMeta(key)})).filter(x=>x.m)
    .sort((a,b)=>slots.indexOf(a.m.def.type)-slots.indexOf(b.m.def.type) || b.m.cur-a.m.cur)
    .forEach(({key,m})=>{
      ores.add(m.ore);
      let qty = p.inventory[key], row = svcRefineRow({source:'inventory', key}, qty > 1 ? `×${qty}` : '');
      if(svcRefineBlock(m)){ blocked += row; blockedCount++; } else ready += row;
    });
  const empty = t => `<div class="rf-empty">${t}</div>`;
  let have = [`${p.zeny.toLocaleString()}z`, ...[...ores].map(o=>`${svcHtml(o)} ${p.inventory[o]||0}개`)].join(' · ');
  let body = `<div class="rf-have">보유 ${have}</div>
  <div class="eq-section">착용 장비</div>${equipRows || empty('제련할 수 있는 착용 장비가 없습니다.')}
  <div class="eq-section">가방 장비</div>${ready || (blocked ? '' : empty('제련할 수 있는 가방 장비가 없습니다.'))}
  ${blocked ? `<details class="rf-blocked"${ready ? '' : ' open'}><summary>지금 제련할 수 없는 장비 ${blockedCount}종</summary>${blocked}</details>` : ''}`;
  openModal('🔨 제련', body, [{label:'닫기',action:()=>{}}]);
}
// 장비 하나를 제련하는 화면. 결과를 본 뒤에도 같은 장비로 돌아온다.
function svcRefineDetail(target, said){
  let p = G.player, m = svcRefineMeta(target.key);
  window.__svcRefineTargets = [target];
  let block = svcRefineBlock(m), qty = target.source === 'inventory' ? p.inventory[target.key] : 1;
  let gain = m.def.type === '무기' ? `ATK +${[0,2,3,5,7][m.def.weaponLv||1]||2}` : 'DEF +1';
  let body = `${said ? `<div class="rf-said" role="status">${said}</div>` : ''}<div class="rf-head"><b>${svcRefineName(m)}</b><small>${target.source === 'equip' ? '착용 중' : qty > 1 ? `가방 ${qty}개 중 1개만 제련` : '가방'}</small></div>`;
  if(m.cur >= 10) body += '<div class="rf-empty">최대 제련도입니다.</div>';
  else{
    let risk = m.rate < 100;
    body += `<dl class="rf-facts">
      <div><dt>다음 단계</dt><dd>+${m.cur} → +${m.cur+1} (${gain})</dd></div>
      <div><dt>성공률</dt><dd class="${risk ? 'rf-risk' : ''}">${m.rate}%</dd></div>
      <div><dt>재료</dt><dd>${svcHtml(m.ore)} 1개 (보유 ${p.inventory[m.ore]||0}개)</dd></div>
      <div><dt>비용</dt><dd>${m.cost.toLocaleString()}z (보유 ${p.zeny.toLocaleString()}z)</dd></div></dl>
      ${risk ? `<div class="rf-warn">실패하면 이 장비${m.parsed.cards.length ? '와 박힌 카드' : ''}가 사라지고, 쓴 재료와 제니도 돌아오지 않습니다.</div>` : ''}
      <button type="button" class="m-btn ok rf-go" onclick="serviceRefineTarget(0)" ${block ? 'disabled' : ''}>${block ? svcHtml(block) : `+${m.cur+1} 제련`}</button>`;
    if(m.cur + 2 <= 10){
      let safe = DB.refine?.[m.refKey]?.safeLimit || 0, goal = Math.max(m.cur + 2, safe), opts = '';
      for(let g = m.cur + 2; g <= 10; g++) opts += `<option value="${g}"${g === goal ? ' selected' : ''}>+${g}${g > safe ? ' ⚠' : ''}</option>`;
      body += `<div class="rf-auto"><label>목표 <select id="svc-rf-goal-0" onchange="svcRefineGoal()">${opts}</select></label>
        <button type="button" class="m-btn" onclick="svcRefineAutoAsk()" ${block ? 'disabled' : ''}>⚡ 이어서 제련</button></div>
        <div id="rf-goal-info"></div>`;
    }
    body += svcRefineGuide(m);
  }
  openModal('🔨 제련', body, [{label:'목록',close:false,action:()=>showRefineModal()},{label:'닫기',action:()=>{}}]);
  svcRefineGoal();
}
function svcRefinePlan(){
  let m = svcRefineMeta(window.__svcRefineTargets[0].key), goal = Number(document.getElementById('svc-rf-goal-0')?.value);
  return goal ? {m, goal, n:goal - m.cur, chance:svcRefineChance(m, goal)} : null;
}
window.svcRefineGoal = function(){
  let plan = svcRefinePlan(), el = document.getElementById('rf-goal-info');
  if(!plan || !el) return;
  let {m, goal, n, chance} = plan, p = G.player;
  let short = (p.inventory[m.ore]||0) < n ? `${m.ore}이 모자라 중간에 멈춥니다.` : p.zeny < n * m.cost ? '제니가 모자라 중간에 멈춥니다.' : '';
  el.innerHTML = `+${goal}까지 성공 <b class="${chance < 100 ? 'rf-risk' : ''}">${chance}%</b> · ${svcHtml(m.ore)} ${n}개 · ${(n*m.cost).toLocaleString()}z${short ? `<br>${svcHtml(short)}` : ''}`;
};
// 부서질 수 있는 목표는 한 번 묻고, 100% 구간은 바로 시작한다
window.svcRefineAutoAsk = function(){
  let plan = svcRefinePlan(), target = window.__svcRefineTargets[0];
  if(!plan) return;
  let {m, goal, chance} = plan;
  if(chance >= 100){ serviceRefineAuto(0, goal); return; }
  openModal('🔨 이어서 제련', `<div class="rf-head"><b>${svcRefineName(m)}</b></div>
    <div class="rf-said">${svcHtml(window.__refineRevealV1.warning(Math.min(...svcRefineRates(m).slice(m.cur, goal))))}</div>
    <div>+${goal}까지 모두 성공할 확률은 <b class="rf-risk">${chance}%</b>입니다.</div>
    <div class="rf-warn">도중에 실패하면 이 장비${m.parsed.cards.length ? '와 박힌 카드' : ''}가 사라지고, 쓴 재료와 제니도 돌아오지 않습니다.</div>`, [
    {label:`+${goal}까지 제련`,cls:'ok',close:false,action:()=>serviceRefineAuto(0, goal)},
    {label:'돌아가기',close:false,action:()=>showRefineModal(target)}
  ]);
};
window.svcRefineOpen = function(idx){
  let t = (window.__svcRefineTargets || [])[idx];
  if(t) showRefineModal(t);
};
// said는 방금 끝난 제련의 한마디. focus가 아직 있는 장비면 그 장비 화면, 아니면 목록
window.showRefineModal = function(focus, said){
  let p = G.player, key = focus && (focus.source === 'equip' ? p.equip?.[focus.slot] : p.inventory[focus.key] > 0 && focus.key);
  if(key && svcRefineMeta(key)) svcRefineDetail({source:focus.source, slot:focus.slot, key}, said);
  else svcRefineList();
};
window.serviceRefineTarget = function(idx){
  let p = G.player;
  let target = (window.__svcRefineTargets || [])[idx];
  if(!target) return;
  let key = target.source === 'equip' ? (p.equip && p.equip[target.slot]) : target.key;
  if(!key || (target.source === 'inventory' && (p.inventory[key]||0) <= 0)){
    log('⚠ 제련 대상 장비가 없습니다.','warning'); showRefineModal(); return;
  }
  let m = svcRefineMeta(key);
  if(!m) { log('⚠ 제련할 수 없는 장비입니다.','warning'); return; }
  if(m.cur >= 10){ log('⚠ 최대 제련도 +10에 도달했습니다.','warning'); return; }
  if((p.inventory[m.ore]||0) <= 0){ log(`${m.ore} 부족`,'error'); return; }
  if(p.zeny < m.cost){ log(`제니 부족 (필요: ${m.cost.toLocaleString()}z)`,'error'); return; }

  p.inventory[m.ore]--;
  if(p.inventory[m.ore] <= 0) delete p.inventory[m.ore];
  p.zeny -= m.cost;

  if(target.source === 'inventory'){
    p.inventory[key]--;
    if(p.inventory[key] <= 0) delete p.inventory[key];
  }

  let displayOld = getItemDisplayName(m.parsed);
  if(Math.random()*100 < m.rate){
    let newRefine = m.cur + 1;
    let newKey = buildEquipKey(m.parsed.baseName, m.parsed.slots, m.parsed.cards, newRefine);
    if(target.source === 'equip') p.equip[target.slot] = newKey;
    else p.inventory[newKey] = (p.inventory[newKey]||0) + 1;
    p._maxRefineEver = Math.max(p._maxRefineEver||0, newRefine);
    log(`🔨 ${getItemDisplayName(parseItem(newKey))} 성공! (성공률 ${m.rate}%)`,'loot');
    notify(`제련 +${newRefine} 성공`,'gold');
  } else {
    if(target.source === 'equip') p.equip[target.slot] = null;
    log(`💥 ${displayOld} 파괴! (성공률 ${m.rate}%)`,'error');
    notify('제련 실패 · 파괴','red');
  }
  svcSave();
  updateUI();
  showRefineModal();
};
window.refine = function(sl){
  let p = G.player, key = p.equip && p.equip[sl];
  if(!key) return;
  window.__svcRefineTargets = [{source:'equip',slot:sl,key}];
  serviceRefineTarget(0);
};

// ══════════════════════════════════════════════
// 1차-2. 카프라 — 이동 공용화 + 창고 수량 이동
// ══════════════════════════════════════════════

function svcKafraMove(dest, cost, label){
  let p = G.player;
  cost = Math.max(0, Number(cost)||0);
  if(!DB.maps[dest]){ log(`⚠ 목적지 데이터가 없습니다: ${dest}`,'error'); return false; }
  if(G.currentMap === dest){ log(`⚠ 이미 <b>${dest}</b>에 있습니다.`,'system'); closeModal(); return false; }
  if(p.zeny < cost){
    log(`⚠ 제니가 부족합니다. (필요: ${cost.toLocaleString()}z / 보유: ${p.zeny.toLocaleString()}z)`,'error');
    return false;
  }
  p.zeny -= cost;
  svcStopHunt();
  G.currentMap = dest;
  log(`${label} <b>${dest}</b>(으)로 이동했습니다. (${cost?`-${cost.toLocaleString()}z`:'무료'})`,'system');
  renderMonsters();
  updateUI();
  svcSave();
  closeModal();
  return true;
}
window.kafraTeleport = function(){
  let p = G.player;
  svcKafraMove(p.savedMap || '프론테라', 1200, '🌀 <b>[카프라 텔레포트]</b>');
};
window.kafraWarpTo = function(dest, cost){
  svcKafraMove(dest, cost, '🚃 <b>[카프라 워프]</b>');
};

// [P1-15] 창고 접근은 template.html의 WarehouseStore 단일 경계를 지난다(실패는 로그로 알림).
function svcReadWarehouse(){ return WarehouseStore.read({ report:true }); }
function svcWriteWarehouse(wh){ return WarehouseStore.write(wh, { report:true }); }
// ──────────────────────────────────────────────
// 가방 정리 — 창고 분류 보기·일괄 이동·전승 준비 + 아이템별 정리 방침(판매/창고/유지)
//  · 방침은 p.bagPolicy {아이템키: 'sell'|'store'|'keep'}에 저장한다. 값이 없으면 종류 기준 기본값.
//  · 'keep'(유지)으로 직접 지정한 항목은 어떤 일괄 이동·전승 준비에서도 건드리지 않는다.
//  · 상점 판매 보호(p.sellLocked)는 그대로 유효하다 — 잠긴 항목은 '판매' 방침이어도 팔리지 않는다.
// ──────────────────────────────────────────────
const SVC_BAG_RARE_PCT = 1;   // 가장 흔한 드롭 출처의 확률(%)이 이 값 이하면 '희귀'
const SVC_BAG_EQUIP_TYPES = ['무기','갑옷','방패','투구_상단','투구_중단','투구_하단','걸칠것','신발','Accessory'];
const SVC_BAG_POLICIES = [['sell','판매'],['store','창고'],['keep','유지']];
let svcBagFilter = 'all';
let __svcDropMax = null;

function svcItemOf(k){
  let pr = parseItem(k);
  return pr ? pr.base : (DB.items[k] || null);
}
function svcBaseName(k){
  let pr = parseItem(k);
  return pr ? pr.baseName : k;
}
function svcR(x){ return Math.round((Number(x)||0)*10)/10; }
function svcIsQuestItem(k){ let it = svcItemOf(k); return !!it && it.type === '퀘스트아이템'; }
function svcUnitWeight(k){ let it = svcItemOf(k); return it ? (Number(it.weight)||0) : 0; }
function svcCarried(){ return svcR((calcStats().carriedWeight)||0); }
function svcRebirthLimit(){ return (typeof REBIRTH_MAX_WEIGHT === 'number') ? REBIRTH_MAX_WEIGHT : 500; }

// 아이템별 '가장 흔한 드롭 출처 확률' — 몬스터 드롭표에서 한 번만 만든다
function svcDropMaxMap(){
  if(__svcDropMax) return __svcDropMax;
  let m = {};
  Object.values(DB.monsters || {}).forEach(mon=>{
    let d = mon && mon.drops; if(!d) return;
    Object.keys(d).forEach(n=>{ let r = Number(d[n])||0; if(r > (m[n]||0)) m[n] = r; });
  });
  __svcDropMax = m;
  return m;
}
function svcIsRare(k){
  let it = svcItemOf(k); if(!it) return false;
  if(it.type === '카드') return true;
  let mx = svcDropMaxMap()[svcBaseName(k)];
  return mx > 0 && mx <= SVC_BAG_RARE_PCT;
}
function svcBagMatch(f, k){
  let it = svcItemOf(k);
  if(f === 'all') return true;
  if(!it) return false;
  if(f === 'junk') return it.type === '잡템' || it.type === '재료';
  if(f === 'consume') return it.type === '소모품';
  if(f === 'card') return it.type === '카드';
  if(f === 'equip') return SVC_BAG_EQUIP_TYPES.includes(it.type);
  if(f === 'rare') return svcIsRare(k);
  return true;
}

// 기본 방침: 잡템=판매, 재료·카드·희귀 잡템=창고, 소모품·장비·기타=유지
function svcBagDefaultPolicy(k){
  let it = svcItemOf(k); if(!it) return 'keep';
  if(it.type === '퀘스트아이템') return 'keep';
  if(it.type === '카드' || it.type === '재료') return 'store';
  if(it.type === '잡템'){
    if(svcIsRare(k)) return 'store';
    return (Number(it.sell)||0) > 0 ? 'sell' : 'store';
  }
  return 'keep';
}
function svcBagPinned(p, k){ return !!p.bagStars?.[k] || p.bagPolicy?.[k]==='keep'; }
function svcBagPolicyOf(p, k){
  let it = svcItemOf(k);
  if(!it || it.type === '퀘스트아이템') return 'keep';
  if(p.bagStars?.[k]) return 'keep';
  let ex = p.bagPolicy && p.bagPolicy[k];
  if(p.sellLocked && p.sellLocked[k]) return ex === 'store' ? 'store' : 'keep';
  if(ex === 'sell' && !((Number(it.sell)||0) > 0)) return 'keep';
  if(ex) return ex;
  return typeof isSkillMaterial === 'function' && isSkillMaterial(p, k) ? 'keep' : svcBagDefaultPolicy(k);
}
window.svcBagPolicyOf = svcBagPolicyOf;

function svcBagKeys(p){
  return Object.keys(p.inventory || {}).filter(k=>(p.inventory[k]||0) > 0);
}
function svcBagSort(p){
  return (a, b)=>{
    let wa = svcUnitWeight(a)*(p.inventory[a]||0), wb = svcUnitWeight(b)*(p.inventory[b]||0);
    return (wb - wa) || (a < b ? -1 : a > b ? 1 : 0);
  };
}
function svcKeepScroll(ids, render){
  let keep = {};
  ids.forEach(id=>{ let e = document.getElementById(id); if(e) keep[id] = e.scrollTop; });
  render();
  ids.forEach(id=>{ let e = document.getElementById(id); if(e && keep[id]) e.scrollTop = keep[id]; });
}
function svcFilterChips(handler){
  return [['all','전체'],['junk','잡템·재료'],['consume','소모품'],['card','카드'],['equip','장비'],['rare','희귀']]
    .map(([v, n])=>`<button class="m-btn${svcBagFilter===v?' ok':''}" style="padding:2px 8px;font-size:11px;" onclick="${handler}('${v}')">${n}</button>`).join('');
}
function svcWeightLine(){
  let s = calcStats(), c = svcR(s.carriedWeight), m = s.maxWeight || 0, lim = svcRebirthLimit(), ok = c < lim;
  return `<div style="font-size:11px;margin-bottom:6px;">🎒 무게 <b>${c}</b> / ${m} · 전승 기준 ${lim} 미만 <span style="color:${ok?'var(--green)':'var(--red)'};">${ok?'충족':'초과 '+svcR(c-lim)}</span></div>`;
}

// ── 창고 이동 핵심: 여러 종류를 한 번에 옮기고 쓰기는 한 번만 한다 ──
// moves: [{k, qty}]  qty = 숫자 | 'all'.  실패하면 null, 성공하면 {kinds, count, done}
// 창고 쓰기가 실패하면 인벤토리를 원상 복구한다(창고 먼저 성공해야 인벤토리를 바꾼 것으로 본다).
function svcWarehouseMove(direction, moves){
  let p = G.player; if(!p.inventory) p.inventory = {};
  try{
    let raw = localStorage.getItem(WarehouseStore.KEY);
    if(raw) JSON.parse(raw);
  }catch(e){
    log('⚠ 창고 데이터가 손상되어 이동을 중단했습니다.','error');
    return null;
  }
  let wh = svcReadWarehouse();
  let src = direction === 'deposit' ? p.inventory : wh;
  let dst = direction === 'deposit' ? wh : p.inventory;
  let done = [];
  moves.forEach(m=>{
    let have = src[m.k]||0;
    let n = m.qty === 'all' ? have : Math.min(have, Math.max(1, Math.floor(Number(m.qty))||1));
    if(n <= 0) return;
    src[m.k] = have - n; if(src[m.k] <= 0) delete src[m.k];
    dst[m.k] = (dst[m.k]||0) + n;
    done.push({ k:m.k, n:n });
  });
  if(!done.length) return { kinds:0, count:0, done:done };
  if(!svcWriteWarehouse(wh)){
    done.forEach(d=>{
      src[d.k] = (src[d.k]||0) + d.n;
      dst[d.k] = (dst[d.k]||0) - d.n; if(dst[d.k] <= 0) delete dst[d.k];
    });
    return null;
  }
  return { kinds:done.length, count:done.reduce((s, d)=>s + d.n, 0), done:done };
}
function svcWarehouseBulk(moves, label, direction='deposit'){
  if(!moves.length){ notify('옮길 아이템이 없습니다.','red'); return null; }
  let before = svcCarried();
  let r = svcWarehouseMove(direction, moves);
  if(!r) return null;
  if(!r.count){ notify('옮길 아이템이 없습니다.','red'); return null; }
  svcSave(); updateUI();
  log(`📦 <b>[창고]</b> ${r.kinds}종 ${r.count}개 ${label} (무게 ${before} → ${svcCarried()})`,'system');
  notify(`✓ ${r.kinds}종 ${r.count}개 ${label}`,'gold');
  return r;
}

// 창고 상태는 캐릭터와 이동 방향별로 유지한다. 검색 결과 밖의 선택도 확인 목록에 포함한다.
let svcWhSession;
window.endWarehouseSession=()=>{ svcWhSession=null; };
function svcWhState(){
  if(svcWhSession?.player!==G.player){
    const pane=()=>({list:{}, selected:new Map()});
    svcWhSession={player:G.player, tab:'deposit', deposit:pane(), withdraw:pane()};
  }
  return svcWhSession;
}
function svcWhProtected(p,k){ return svcBagPinned(p,k)||svcIsQuestItem(k); }
function svcWhName(k){
  const parsed=parseItem(k);
  if(!parsed?.base) return k;
  return getItemDisplayName(parsed)+(parsed.cards.length?' · '+parsed.cards.join(', '):'');
}
function svcWhSummary(direction,moves,stats){
  let count=0, weight=0;
  for(const {k,qty} of moves){ count+=qty; weight+=svcUnitWeight(k)*qty; }
  const before=svcR(stats.carriedWeight), after=svcR(before+(direction==='deposit'?-weight:weight));
  return {count,before,after,max:stats.maxWeight||0};
}
function svcWhPreview(direction,moves,stats){
  const {count,before,after,max}=svcWhSummary(direction,moves,stats);
  return `${moves.length}종 ${count}개 · 무게 ${before} → ${after} / ${max}${max&&after>max?' · 무게 초과':''}`;
}
function svcWhMoves(pane){
  return Array.from(pane.selected,([k,qty])=>({k,qty}));
}
function svcWhReview(direction,moves,single=false){
  if(!moves.length){ notify('옮길 아이템을 선택하세요.','red'); return; }
  const session=svcWhState(), deposit=direction==='deposit', label=deposit?'맡기기':'찾기';
  const back=()=>window.kafraWarehouse();
  const items=moves.map(({k,qty})=>`<li>${svcHtml(svcWhName(k))} × ${qty}</li>`).join('');
  const body=`<b>${deposit?'내 가방 → 공유 창고':'공유 창고 → 내 가방'}</b>
    <div>${svcWhPreview(direction,moves,calcStats())}</div>
    <ul style="padding-left:20px;max-height:42vh;overflow:auto;overflow-wrap:anywhere">${items}</ul>`;
  openModal('창고 · '+label+' 확인',body,[
    {label:'취소',close:false,action:back},
    {label:label+' 확정',cls:'ok',close:false,action:()=>{
      const source=deposit?G.player.inventory:svcReadWarehouse();
      if(session!==svcWhState() || moves.some(({k,qty})=>!Number.isSafeInteger(qty)||qty<1||(source[k]||0)<qty||(!single&&svcWhProtected(G.player,k)))){
        notify('수량이나 보호 상태가 바뀌었습니다. 다시 확인하세요.','red');
        back(); return;
      }
      const result=svcWarehouseBulk(moves,deposit?'맡김':'찾음',direction);
      if(result) for(const {k} of result.done) session[direction].selected.delete(k);
      back();
    }}
  ]);
}
function svcWhDetail(direction,k,source){
  const pane=svcWhState()[direction], label=direction==='deposit'?'맡기기':'찾기';
  const item=svcItemOf(k), have=source[k], stats=calcStats(), pinned=svcWhProtected(G.player,k);
  const equipment=SVC_BAG_EQUIP_TYPES.includes(item?.type);
  const comparison=equipment?renderEquipmentCompareHtml(k,item):'';
  const body=`<b>${svcHtml(svcWhName(k))}</b> × ${have} · 개당 무게 ${svcUnitWeight(k)}
    <div>${svcHtml(item?.desc||'')}</div>
    <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;margin:10px 0">
      <label>이동 수량 <input id="svc-wh-qty" type="number" min="1" max="${have}" step="1" inputmode="numeric" value="${pane.selected.get(k)||1}" style="width:84px;padding:8px"></label>
      ${have>10?'<button class="m-btn" data-wh-qty="10">10</button>':''}
      ${have>1?`<button class="m-btn" data-wh-qty="${have}">전부</button>`:''}
    </div><div id="svc-wh-preview" aria-live="polite"></div>
    ${pinned?'<small>일괄 이동에서 보호 중입니다. 이 항목만 직접 이동할 수 있습니다.</small>':''}
    ${comparison}`;
  const back=()=>window.kafraWarehouse();
  const actions=[{label:'목록으로',action:back,close:false}];
  if(!pinned) actions.push({label:'선택에 반영',close:false,action:()=>{
    if(valid()){ pane.selected.set(k,input.valueAsNumber); back(); }
  }});
  actions.push({label,cls:'ok',close:false,action:()=>{
    if(valid()) svcWhReview(direction,[{k,qty:input.valueAsNumber}],true);
  }});
  openModal('창고 · '+label,body,actions);
  const input=document.getElementById('svc-wh-qty');
  function valid(){
    const qty=input.valueAsNumber, ok=Number.isSafeInteger(qty)&&qty>=1&&qty<=have;
    document.getElementById('svc-wh-preview').textContent=ok?svcWhPreview(direction,[{k,qty}],stats):`1~${have} 사이의 정수를 입력하세요.`;
    return ok;
  }
  input.oninput=valid;
  document.querySelectorAll('[data-wh-qty]').forEach(btn=>btn.onclick=()=>{input.value=btn.dataset.whQty;valid();});
  valid();
}

const svcWhStyle=`<style>
.modal-box:has(.svc-wh){width:1040px}
.svc-wh{font-size:12px;line-height:1.5}
.svc-wh .m-btn{padding:5px 9px;font-size:12px;min-width:0}
.svc-wh-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:14px}
.svc-wh-pane{min-width:0}
.svc-wh-tabs{display:none}
.svc-wh-bar{display:flex;align-items:center;gap:5px;flex-wrap:wrap;margin:5px 0}
.svc-wh-bar .ok{margin-left:auto}
.svc-wh-row{display:flex;align-items:center;gap:7px;padding:6px 3px;border-bottom:1px solid var(--border)}
.svc-wh-row:has(:checked){background:color-mix(in srgb,var(--blue-light) 10%,transparent)}
.svc-wh-row input{width:18px;height:18px;flex:none;cursor:pointer}
.svc-wh-row .wh-name{flex:1;min-width:0;font:inherit;color:var(--text);background:none;border:0;cursor:pointer;text-align:left;overflow-wrap:anywhere;min-height:36px;padding:0}
.svc-wh-row small{display:block;color:var(--text-dim);font-size:11px}
.svc-wh-summary{color:var(--blue-light);margin-top:5px;overflow-wrap:anywhere}
@media(max-width:760px){
.svc-wh-grid{display:block}
.svc-wh-tabs{display:flex;gap:5px;margin:5px 0}
.svc-wh-tabs button{flex:1}
.svc-wh-pane:not(.active){display:none}
.svc-wh .m-btn{padding:5px 7px}
}
</style>`;

function svcWhMount(direction,source,stats){
  const pane=svcWhState()[direction], deposit=direction==='deposit', label=deposit?'맡기기':'찾기';
  const root=document.getElementById('svc-wh-'+direction), selected=pane.selected;
  const keys=Object.keys(source).filter(k=>source[k]>0);
  const protectedItem=k=>svcWhProtected(G.player,k);
  for(const [k,n] of selected) if(!(source[k]>=n)||protectedItem(k)) selected.delete(k);
  const summary=root.querySelector('.svc-wh-summary'), submit=root.querySelector('[data-wh-submit]');
  const select=root.querySelector('[data-wh-select]'), clear=root.querySelector('[data-wh-clear]');
  let matching=new Set();
  function update(){
    const moves=svcWhMoves(pane), hidden=moves.filter(m=>!matching.has(m.k)).length;
    summary.textContent=moves.length?svcWhPreview(direction,moves,stats)+(hidden?' · 검색 밖 '+hidden+'종 포함':''):'수량을 정하려면 이름을 누르세요.';
    submit.disabled=clear.disabled=!moves.length;
  }
  pane.api=mountTradeList(root.querySelector('[data-wh-list]'),keys,{
    listId:deposit?'svc-wh-inv':'svc-wh-box',state:pane.list,qty:k=>source[k],rare:svcIsRare,
    row(k,i){
      const name=svcHtml(svcWhName(k)), qty=source[k], pinned=protectedItem(k);
      const policy=pinned?' · 일괄 이동 보호':deposit&&G.player.bagPolicy?.[k]?
        ' · '+(SVC_BAG_POLICIES.find(([v])=>v===svcBagPolicyOf(G.player,k))?.[1]||'미지정'):'';
      const check=pinned?'<span title="일괄 이동 보호">🔒</span>':
        `<input type="checkbox" aria-label="${name} ${label}" data-${direction}="${i}" ${selected.has(k)?'checked':''}>`;
      return `<div class="svc-wh-row" data-wh-index="${i}">${check}
        <button class="wh-name"><b>${name}</b> × ${qty}
          <small class="trade-extra">무게 ${svcR(svcUnitWeight(k)*qty)}${policy}</small></button>
        <button class="m-btn" data-wh-detail>${selected.has(k)?selected.get(k)+'개':label}</button>
      </div>`;
    },
    bind(element,visibleKeys,filteredKeys){
      matching=new Set(filteredKeys);
      element.querySelectorAll('[data-wh-index]').forEach(row=>{
        const k=visibleKeys[row.dataset.whIndex];
        const detail=()=>svcWhDetail(direction,k,source);
        const button=row.querySelector('[data-wh-detail]');
        row.querySelector('.wh-name').onclick=button.onclick=detail;
        const box=row.querySelector('input');
        if(box) box.onchange=()=>{
          if(box.checked) selected.set(k,source[k]); else selected.delete(k);
          button.textContent=box.checked?source[k]+'개':label;
          update();
        };
      });
      select.disabled=!filteredKeys.some(k=>!protectedItem(k));
      update();
    }
  });
  select.onclick=()=>{
    for(const k of pane.api.filtered()) if(!protectedItem(k)&&!selected.has(k)) selected.set(k,source[k]);
    pane.api.refresh();
  };
  clear.onclick=()=>{selected.clear();pane.api.refresh();};
  submit.onclick=()=>svcWhReview(direction,svcWhMoves(pane));
}
window.kafraWarehouse = function(){
  const session=svcWhState(), inv=G.player.inventory, wh=svcReadWarehouse(), stats=calcStats();
  const directions=['deposit','withdraw'];
  const pane=(d,title,label)=>`<section class="svc-wh-pane ${session.tab===d?'active':''}" id="svc-wh-${d}">
    <b>${title} · ${label}</b><div data-wh-list></div>
    <div class="svc-wh-summary" aria-live="polite"></div>
    <div class="svc-wh-bar">
      <button class="m-btn" data-wh-select>결과 전체 선택</button>
      <button class="m-btn" data-wh-clear>전체 해제</button>
      <button class="m-btn ok" data-wh-submit>선택 ${label}</button>
    </div>
  </section>`;
  const body=svcWhStyle+`<div class="svc-wh">
    ${svcWeightLine()}
    <div class="svc-wh-tabs"><button class="m-btn" data-wh-tab="deposit">맡기기</button><button class="m-btn" data-wh-tab="withdraw">찾기</button></div>
    <div class="svc-wh-grid">${pane('deposit','내 가방','맡기기')}${pane('withdraw','공유 창고','찾기')}</div>
    <div class="svc-wh-bar"><button class="m-btn" onclick="svcRebirthPrep()">🎓 전승 준비</button>
      <button class="m-btn" onclick="svcBagOrganize()">🧹 가방 정리</button></div>
    <small>이 기기의 모든 캐릭터가 공유합니다. 즐겨찾기·직접 유지 지정·퀘스트 아이템은 일괄 이동에서 제외합니다.</small>
  </div>`;
  openModal('📦 카프라 창고',body,[{label:'닫기',action:()=>{svcWhSession=null;}}]);
  window.__svcWarehouseTargets=[...Object.keys(inv),...Object.keys(wh)];
  const tabs=document.querySelectorAll('[data-wh-tab]');
  function setTab(d){
    session.tab=d;
    for(const tab of tabs){
      const active=tab.dataset.whTab===d;
      tab.classList.toggle('ok',active);
      tab.setAttribute('aria-pressed',String(active));
    }
    for(const key of directions) document.getElementById('svc-wh-'+key).classList.toggle('active',key===d);
  }
  tabs.forEach(tab=>tab.onclick=()=>{
    setTab(tab.dataset.whTab);
    session[session.tab].api.refresh();
  });
  setTab(session.tab);
  svcWhMount('deposit',inv,stats);
  svcWhMount('withdraw',wh,stats);
};
window.svcWarehouseSetFilter = function(f){
  const session=svcWhState();
  session[session.tab].list.category=({junk:'etc',consume:'cons'})[f]||f;
  window.kafraWarehouse();
};
window.svcWarehouseDepositChecked = function(){
  svcWhReview('deposit',svcWhMoves(svcWhState().deposit));
};
window.svcWarehouseDepositVisible = function(){
  const p=G.player;
  const keys=svcWhState().deposit.api?.filtered()||svcBagKeys(p).filter(k=>svcBagMatch(svcBagFilter,k));
  const moves=keys.filter(k=>!svcWhProtected(p,k)).map(k=>({k,qty:'all'}));
  if(svcWarehouseBulk(moves,'맡김')) window.kafraWarehouse();
};
window.serviceWarehouseTransfer = function(idx, direction, requested){
  let item = (window.__svcWarehouseTargets||[])[idx];
  if(!item) return;
  let r = svcWarehouseMove(direction, [{ k:item, qty:requested }]);
  if(!r) return;
  if(!r.count){ log('이동할 아이템이 없습니다.','warning'); return; }
  log(`📦 <b>[창고]</b> ${item} x${r.count} ${direction==='deposit'?'맡김':'찾음'}`,'system');
  svcSave();
  updateUI();
  svcKeepScroll(['svc-wh-inv','svc-wh-box'], kafraWarehouse);
};
window.warehouseDeposit = function(itemName, qty){
  window.__svcWarehouseTargets=[itemName];
  serviceWarehouseTransfer(0,'deposit',qty||1);
};
window.warehouseWithdraw = function(itemName, qty){
  window.__svcWarehouseTargets=[itemName];
  serviceWarehouseTransfer(0,'withdraw',qty||1);
};

// ── 전승 준비: 무게를 전승 기준 미만으로 낮추는 데 필요한 만큼만, 방침이 판매·창고인 무거운 것부터 맡긴다 ──
function svcRebirthPlan(){
  let p = G.player, lim = svcRebirthLimit(), cur = svcCarried();
  let need = cur - lim + 0.0001, picks = [];
  if(need <= 0) return { cur:cur, lim:lim, picks:picks, after:cur, need:0, enough:true, already:true };
  let cands = svcBagKeys(p)
    .filter(k=>!svcIsQuestItem(k) && !svcBagPinned(p, k))
    .map(k=>{ let q = p.inventory[k], u = svcUnitWeight(k); return { k:k, q:q, u:u, tw:u*q, tier:svcBagPolicyOf(p, k)==='keep' ? 1 : 0 }; })
    .filter(c=>c.u > 0)
    .sort((a, b)=>(a.tier - b.tier) || (b.tw - a.tw));
  for(let i = 0; i < cands.length && need > 0; i++){
    let c = cands[i], n = Math.min(c.q, Math.ceil(need / c.u));
    picks.push({ k:c.k, n:n, w:n*c.u, tier:c.tier });
    need -= n*c.u;
  }
  let after = svcR(cur - picks.reduce((s, x)=>s + x.w, 0));
  return { cur:cur, lim:lim, picks:picks, after:after, need:Math.max(0, need), enough:need <= 0, already:false };
}
window.svcRebirthPrep = function(){
  let plan = svcRebirthPlan();
  let body;
  if(plan.already){
    body = `<div style="font-size:12px;line-height:1.7;">무게 <b>${plan.cur}</b> — 전승 기준(${plan.lim} 미만)을 충족합니다.<br>더 맡길 것이 없습니다.</div>`;
    openModal('🎓 전승 준비', body, [{label:'창고로 돌아가기',action:()=>kafraWarehouse(),close:false}]);
    return;
  }
  let shown = plan.picks.slice(0, 12).map(x=>{
    let it = svcItemOf(x.k), pr = parseItem(x.k);
    return `<div style="display:flex;justify-content:space-between;gap:6px;font-size:11px;padding:2px 0;border-bottom:1px dashed var(--border);"><span style="min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${it?it.emoji:'📦'} ${svcHtml(pr?getItemDisplayName(pr):x.k)} ×${x.n}${x.tier?' <span style="color:var(--red);">(기본 유지 항목)</span>':''}</span><span style="color:var(--text-dim);flex-shrink:0;">-${svcR(x.w)}</span></div>`;
  }).join('');
  let more = plan.picks.length > 12 ? `<div style="font-size:11px;color:var(--text-dim);margin-top:3px;">… 외 ${plan.picks.length-12}종</div>` : '';
  let warnKeep = plan.picks.some(x=>x.tier) ? `<div style="font-size:11px;color:var(--red);margin-top:6px;">기본값이 「유지」인 소모품·장비도 일부 포함됩니다. 맡기고 싶지 않은 것은 🧹 가방 정리에서 「유지」로 지정하면 빠집니다.</div>` : '';
  let status = plan.enough
    ? `무게 <b>${plan.cur}</b> → <b style="color:var(--green);">${plan.after}</b> (기준 ${plan.lim} 미만 충족)`
    : `무게 <b>${plan.cur}</b> → <b style="color:var(--red);">${plan.after}</b> — 옮길 수 있는 것을 모두 맡겨도 기준(${plan.lim} 미만)에 <b>${svcR(plan.need)}</b> 모자랍니다. 「유지」 지정이나 퀘스트 아이템의 무게가 남아 있습니다.`;
  body = `<div style="font-size:12px;line-height:1.6;margin-bottom:8px;">${status}</div>
    <div style="max-height:34vh;overflow:auto;border:1px solid var(--border);padding:4px 6px;">${shown}${more}</div>${warnKeep}
    <div style="font-size:11px;color:var(--text-dim);margin-top:8px;line-height:1.6;">방침이 판매·창고인 것을 무게 큰 순서로, 필요한 만큼만 맡깁니다. 창고는 이 기기의 브라우저에 저장되므로 브라우저 데이터를 지우면 사라집니다 — 휴대형 세이브에는 창고도 함께 담깁니다.</div>`;
  openModal('🎓 전승 준비', body, [
    plan.picks.length ? { label:'맡기기 실행', cls:'ok', close:false, action:()=>svcRebirthRun() } : null,
    { label:'창고로 돌아가기', close:false, action:()=>kafraWarehouse() }
  ].filter(Boolean));
};
window.svcRebirthRun = function(){
  let plan = svcRebirthPlan();
  if(!plan.picks.length){ kafraWarehouse(); return; }
  svcWarehouseBulk(plan.picks.map(x=>({ k:x.k, qty:x.n })), '맡김');
  svcRebirthPrep();
};

// ── 🧹 가방 정리: 아이템별 방침 지정 + 창고 방침 일괄 실행 (판매 방침은 상점 [방침대로 선택]) ──
function svcBagSummary(p){
  const skills=typeof shopSkills==='function'?shopSkills():undefined;
  let s = { sell:{kinds:0, zeny:0, w:0}, store:{kinds:0, w:0}, keep:{kinds:0, w:0} };
  svcBagKeys(p).forEach(k=>{
    if(svcIsQuestItem(k)) return;
    let it = svcItemOf(k), q = p.inventory[k], pol = svcBagPolicyOf(p, k), w = svcUnitWeight(k)*q;
    s[pol].kinds++; s[pol].w += w;
    if(pol === 'sell'){
      let unit = (typeof shopSellPriceOf === 'function') ? shopSellPriceOf(svcBaseName(k), it, skills) : (Number(it.sell)||0);
      s.sell.zeny += unit*q;
    }
  });
  return s;
}
window.svcBagOrganize = function(){
  let p = G.player;
  if(!p.bagPolicy || typeof p.bagPolicy !== 'object' || Array.isArray(p.bagPolicy)) p.bagPolicy = {};
  window.__svcBagTargets = [];
  let order = { sell:0, store:1, keep:2 };
  let keys = svcBagKeys(p).filter(k=>!svcIsQuestItem(k) && svcBagMatch(svcBagFilter, k))
    .sort((a, b)=>(order[svcBagPolicyOf(p, a)] - order[svcBagPolicyOf(p, b)]) || svcBagSort(p)(a, b));
  let sm = svcBagSummary(p);
  let rows = keys.map(k=>{
    let idx = window.__svcBagTargets.push(k)-1;
    let pr = parseItem(k), it = pr ? pr.base : DB.items[k], qty = p.inventory[k];
    let nm = pr ? getItemDisplayName(pr) : k;
    let pol = svcBagPolicyOf(p, k), explicit = !!(p.bagPolicy && p.bagPolicy[k]);
    let canSell = !!it && (Number(it.sell)||0) > 0;
    let seg = SVC_BAG_POLICIES.map(([v, n])=>{
      let off = v === 'sell' && !canSell;
      return `<button class="m-btn${pol===v?' ok':''}" ${off?'disabled':''} style="padding:2px 6px;font-size:11px;${off?'opacity:.35;':''}" onclick="svcBagSetPolicy(${idx},'${v}')">${n}</button>`;
    }).join('');
    let reset = explicit ? `<button class="m-btn" style="padding:2px 4px;font-size:11px;" title="기본값으로" onclick="svcBagSetPolicy(${idx},'')">↺</button>` : '';
    let lock = (p.sellLocked && p.sellLocked[k]) ? ' 🔒' : '';
    return `<div style="display:flex;justify-content:space-between;gap:5px;align-items:center;padding:4px 3px;border-bottom:1px dashed var(--border);font-size:11px;">
      <span style="min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${it?it.emoji:'📦'} ${svcHtml(nm)}${lock} <span style="color:var(--text-dim);">x${qty} · ${svcR(svcUnitWeight(k)*qty)}</span></span>
      <span style="display:flex;gap:2px;flex-shrink:0;">${seg}${reset}</span>
    </div>`;
  }).join('');
  let body = `${svcWeightLine()}
  <div style="font-size:11px;line-height:1.7;margin-bottom:6px;">
    💰 판매 <b>${sm.sell.kinds}</b>종 (+${Math.floor(sm.sell.zeny).toLocaleString()}z · 무게 ${svcR(sm.sell.w)}) · 📦 창고 <b>${sm.store.kinds}</b>종 (무게 ${svcR(sm.store.w)}) · 🔒 유지 <b>${sm.keep.kinds}</b>종 (무게 ${svcR(sm.keep.w)})
  </div>
  <div style="display:flex;gap:4px;flex-wrap:wrap;align-items:center;margin-bottom:6px;">${svcFilterChips('svcBagSetFilter')}</div>
  <div id="svc-bag-list" style="height:44vh;overflow:auto;border:1px solid var(--border);padding:3px;">${rows||'<div style="padding:10px;color:var(--text-dim);font-size:11px;">해당 분류의 아이템이 없습니다.</div>'}</div>
  <div style="font-size:11px;color:var(--text-dim);margin-top:6px;line-height:1.6;">종류별 기본값: 잡템=판매 · 재료·카드·희귀 잡템=창고 · 소모품·장비=유지. 「유지」로 직접 지정한 항목은 일괄 이동에서 빠집니다. 「판매」 방침은 상점 판매 탭의 <b>📋 방침대로 선택</b>으로 팔고, 「창고」 방침은 아래 버튼으로 맡깁니다.</div>`;
  openModal('🧹 가방 정리', body, [
    { label:'📦 창고 방침 항목 맡기기', cls:'ok', close:false, action:()=>svcBagStoreByPolicy() },
    { label:'창고 보기', close:false, action:()=>kafraWarehouse() },
    { label:'닫기', action:()=>{} }
  ]);
};
window.svcBagSetFilter = function(f){
  svcBagFilter = f;
  svcBagOrganize();
};
window.svcBagSetPolicy = function(idx, pol){
  let p = G.player, k = (window.__svcBagTargets||[])[idx];
  if(!k) return;
  if(!p.bagPolicy || typeof p.bagPolicy !== 'object') p.bagPolicy = {};
  if(!pol) delete p.bagPolicy[k];
  else {
    p.bagPolicy[k] = pol;
    if(pol === 'sell' && p.sellLocked) delete p.sellLocked[k];   // 판매로 정하면 상점 판매 보호는 풀린다
  }
  svcSave();
  svcKeepScroll(['svc-bag-list'], svcBagOrganize);
};
window.svcBagStoreByPolicy = function(){
  let p = G.player;
  let moves = svcBagKeys(p)
    .filter(k=>!svcIsQuestItem(k) && !svcBagPinned(p, k) && svcBagPolicyOf(p, k) === 'store')
    .map(k=>({ k:k, qty:'all' }));
  if(svcWarehouseBulk(moves, '맡김')) svcKeepScroll(['svc-bag-list'], svcBagOrganize);
};

// ══════════════════════════════════════════════
// 1차-3. 던전 입장 — 1회 해금 + 데이터 기반 조건
// ══════════════════════════════════════════════

function svcDungeonState(n,p){
  let target = n.targetMap || '';
  let reqLv = Math.max(0, Number(n.reqLv)||0);
  let reqItems = n.reqItems || {};
  let reqQuests = [];
  if(n.reqQuest) reqQuests.push(n.reqQuest);
  if(Array.isArray(n.reqQuests)) reqQuests = reqQuests.concat(n.reqQuests);
  let reasons = [], rows = [];
  if(!target || !DB.maps[target]) reasons.push('목적지 데이터 없음');
  if(reqLv){
    let ok = (p.baseLv||1) >= reqLv;
    rows.push(`Base Lv.${reqLv} ${ok?'✅':`❌ (현재 ${p.baseLv||1})`}`);
    if(!ok) reasons.push(`Base Lv.${reqLv} 필요`);
  }
  reqQuests.forEach(qid=>{
    let done = p.quests && p.quests[qid] && p.quests[qid].state === 'done';
    rows.push(`퀘스트 ${svcHtml(qid)} ${done?'✅':'❌'}`);
    if(!done) reasons.push(`퀘스트 ${qid} 완료 필요`);
  });
  Object.keys(reqItems).forEach(item=>{
    let need = Math.max(0, Number(reqItems[item])||0), have=(p.inventory&&p.inventory[item])||0;
    rows.push(`${svcHtml(item)} ${have}/${need} ${have>=need?'✅':'❌'}`);
    if(have < need) reasons.push(`${item} ${need}개 필요`);
  });
  let cost = Math.max(0, Number(n.cost)||0);
  if(cost){
    rows.push(`${cost.toLocaleString()}z ${p.zeny>=cost?'✅':`❌ (보유 ${p.zeny.toLocaleString()}z)`}`);
    if(p.zeny < cost) reasons.push(`${cost.toLocaleString()}z 필요`);
  }
  return {
    target, cost, reqItems, reqQuests, rows, reasons,
    already: !!(p.unlockedMaps && p.unlockedMaps[target]),
    canEnter: reasons.length===0
  };
}
function svcShowDungeonAccess(nm,n){
  let p=G.player, st=svcDungeonState(n,p);
  if(st.already){
    openModal(`${n.emoji||'🗺️'} ${nm}`,
      `<div style="font-size:12px;line-height:1.8;"><b>${svcHtml(((typeof mapLabel==='function'&&mapLabel(st.target))||st.target))}</b> 입장 허가는 이미 등록되어 있습니다.<br><span style="font-size:11px;color:var(--text-dim);">입장료를 다시 지불하지 않습니다.</span></div>`,
      [{label:'확인',action:()=>{}}]);
    return;
  }
  let cond = st.rows.length ? st.rows.map(x=>`<div>${x}</div>`).join('') : '<div>추가 조건 없음</div>';
  let body = `<div style="font-size:12px;line-height:1.7;">
    <b>${svcHtml(((typeof mapLabel==='function'&&mapLabel(st.target))||st.target))}</b> 입장 허가
    <div style="margin-top:8px;padding:8px;border:1px solid var(--border);border-radius:3px;font-size:11px;">${cond}</div>
    ${n.consumeReqItems?'<div style="margin-top:5px;font-size:11px;color:var(--text-dim);">요구 아이템은 허가 시 소모됩니다.</div>':''}
  </div>`;
  let buttons = [];
  if(st.canEnter){
    buttons.push({label:st.cost?`허가받기 (${st.cost.toLocaleString()}z)`:'허가받기',cls:'ok',close:false,action:()=>serviceDungeonUnlock(nm)});
  }
  buttons.push({label:'닫기',action:()=>{}});
  openModal(`${n.emoji||'🗺️'} ${nm}`,body,buttons);
}
window.serviceDungeonUnlock = function(nm){
  let n=DB.npcs[nm], p=G.player;
  if(!n) return;
  let st=svcDungeonState(n,p);
  if(st.already){ log(`🗺️ ${((typeof mapLabel==='function'&&mapLabel(st.target))||st.target)} 입장은 이미 해금되어 있습니다.`,'system'); closeModal(); return; }
  if(!st.canEnter){ log(`⚠ 입장 조건 미달: ${st.reasons.join(' / ')}`,'warning'); svcShowDungeonAccess(nm,n); return; }

  if(n.consumeReqItems){
    Object.keys(st.reqItems).forEach(item=>{
      p.inventory[item]-=st.reqItems[item];
      if(p.inventory[item]<=0) delete p.inventory[item];
    });
  }
  p.zeny -= st.cost;
  if(!p.unlockedMaps) p.unlockedMaps={};
  p.unlockedMaps[st.target]=true;
  if(st.cost) log(`💰 -${st.cost.toLocaleString()}z (입장 허가)`,'warning');
  log(`🗺️ <b>[${((typeof mapLabel==='function'&&mapLabel(st.target))||st.target)}]</b> 입장이 해금되었습니다!`,'quest');
  notify(`던전 해금: ${((typeof mapLabel==='function'&&mapLabel(st.target))||st.target)}`,'gold');
  if(typeof checkQuestGather==='function') checkQuestGather();
  svcSave(); updateUI(); closeModal();
};

// ══════════════════════════════════════════════
// 2차-1. 공용 NPC 교환 엔진
// ══════════════════════════════════════════════

function svcExchangeRecipes(n){
  if(Array.isArray(n.exchanges)) return n.exchanges;
  if(n.service === 'exchange_gem'){
    let gems=['루비','아메디스트','질콘'];
    return gems.map((g,i)=>({
      label:`${g} x2 → ${gems[(i+1)%gems.length]} x1`,
      give:{[g]:2}, receive:{[gems[(i+1)%gems.length]]:1}
    }));
  }
  if(n.service === 'exchange_smile'){
    return [{
      label:'고기 x1 → 재료 랜덤 3개',
      give:{'고기':1},
      random:{pool:['솜털','젤로피','클로버'],rolls:3}
    }];
  }
  return [];
}
function svcRecipeOutputsValid(r){
  let names = Object.keys(r.receive||{});
  if(r.random && Array.isArray(r.random.pool)) names = names.concat(r.random.pool);
  return names.every(k=>!!DB.items[k]);
}
function svcExchangeMax(r,p){
  let max=999;
  Object.keys(r.give||{}).forEach(item=>{
    let need=Math.max(1,Number(r.give[item])||1);
    max=Math.min(max,Math.floor(((p.inventory&&p.inventory[item])||0)/need));
  });
  if((r.zeny||0)>0) max=Math.min(max,Math.floor(p.zeny/r.zeny));
  return Math.max(0,max);
}
function svcRecipeDesc(r,p){
  let give=Object.keys(r.give||{}).map(k=>`${svcHtml(k)} x${r.give[k]} (보유 ${(p.inventory&&p.inventory[k])||0})`).join(', ');
  let recv=Object.keys(r.receive||{}).map(k=>`${svcHtml(k)} x${r.receive[k]}`).join(', ');
  if(r.random) recv=`${(r.random.pool||[]).map(svcHtml).join('/')} 중 ${r.random.rolls||1}회`;
  return `${give||'입력 없음'} → ${recv||'출력 없음'}${r.zeny?` · ${Number(r.zeny).toLocaleString()}z`:''}`;
}
function svcShowExchange(nm,n){
  let p=G.player, recipes=svcExchangeRecipes(n);
  window.__svcExchangeContext={nm};
  let rows=recipes.map((r,i)=>{
    let max=svcExchangeMax(r,p), valid=svcRecipeOutputsValid(r);
    let disable=!valid || max<1;
    return `<div style="padding:7px 3px;border-bottom:1px dashed var(--border);">
      <div style="font-size:11px;font-weight:600;">${svcHtml(r.label||`교환 ${i+1}`)}</div>
      <div style="font-size:11px;color:var(--text-dim);margin:2px 0 5px;">${svcRecipeDesc(r,p)}</div>
      ${valid?'':`<div style="font-size:11px;color:var(--red-light);">⚠ 출력 아이템이 DB에 없어 교환 차단</div>`}
      <div style="display:flex;gap:3px;">
        <button class="m-btn" onclick="serviceRunExchange(${i},1)" ${disable?'disabled':''}>1회</button>
        <button class="m-btn" onclick="serviceRunExchange(${i},10)" ${disable?'disabled':''}>10회</button>
        <button class="m-btn ok" onclick="serviceRunExchange(${i},'max')" ${disable?'disabled':''}>최대 ${max}</button>
      </div>
    </div>`;
  }).join('');
  openModal(`${n.emoji||'🔄'} 교환`, rows||'<div style="padding:10px;color:var(--text-dim);">등록된 교환식이 없습니다.</div>', [{label:'닫기',action:()=>{}}]);
}
window.serviceRunExchange = function(index,requested){
  let ctx=window.__svcExchangeContext||{}, n=DB.npcs[ctx.nm], p=G.player;
  if(!n) return;
  let recipes=svcExchangeRecipes(n), r=recipes[index];
  if(!r) return;
  if(!svcRecipeOutputsValid(r)){ log('⚠ 미등록 출력 아이템이 있어 교환을 중단했습니다.','error'); return; }
  let max=svcExchangeMax(r,p);
  let count=requested==='max'?max:Math.min(max,Math.max(1,Number(requested)||1));
  if(count<=0){ log('⚠ 교환 재료가 부족합니다.','warning'); return; }

  Object.keys(r.give||{}).forEach(item=>{
    p.inventory[item]-=r.give[item]*count;
    if(p.inventory[item]<=0) delete p.inventory[item];
  });
  p.zeny -= (Number(r.zeny)||0)*count;
  let got={};
  Object.keys(r.receive||{}).forEach(item=>{
    let q=r.receive[item]*count;
    p.inventory[item]=(p.inventory[item]||0)+q; got[item]=(got[item]||0)+q;
  });
  if(r.random){
    let pool=r.random.pool||[], rolls=Math.max(1,Number(r.random.rolls)||1);
    for(let i=0;i<count*rolls;i++){
      let item=pool[Math.floor(Math.random()*pool.length)];
      p.inventory[item]=(p.inventory[item]||0)+1; got[item]=(got[item]||0)+1;
    }
  }
  let gotText=Object.keys(got).map(k=>`${k} x${got[k]}`).join(', ');
  log(`🔄 <b>[교환]</b> ${count}회 완료${gotText?` · ${gotText}`:''}`,'loot');
  if(typeof checkQuestGather==='function') checkQuestGather();
  svcSave(); updateUI(); svcShowExchange(ctx.nm,n);
};
window.exchangeGem = function(give,receive){
  let p=G.player, r={give:{[give]:2},receive:{[receive]:1}};
  if(!svcRecipeOutputsValid(r)){ log('⚠ 미등록 출력 아이템입니다.','error'); return; }
  if(svcExchangeMax(r,p)<1){ log('보석이 부족합니다.','warning'); return; }
  p.inventory[give]-=2; if(p.inventory[give]<=0) delete p.inventory[give];
  p.inventory[receive]=(p.inventory[receive]||0)+1;
  log(`💎 ${give} x2 → ${receive} x1 교환 완료`,'loot');
  svcSave(); updateUI(); closeModal();
};

// ══════════════════════════════════════════════
// 2차-2. 제조/파머시 — 공용 메뉴·수량 제작·유령 산출물 차단
// ══════════════════════════════════════════════

function svcCraftRate(sk,lv,s){
  if(!sk.successRate) return 100;
  let sr=(Number(sk.successRate.base)||0)+(lv-1)*(Number(sk.successRate.perLv)||0)+(s.dex/50)*5+(s.luk/50)*3;
  return Math.max(10,Math.min(100,sr));
}
function svcCraftMaterials(name,lv,product){
  let sk=DB.skills[name];
  if(sk && sk.mats && sk.mats[lv]) return sk.mats[lv];
  if(name==='철 제조') return {'철광석':1+lv};
  if(name==='속성석 제조') return {'속성석 원석':2+lv};
  if(name==='강철 제조') return {'철':1+lv,'석탄':1};
  return {};
}
function svcCraftOutputNames(name,lv,pharmacyProduct){
  if(name==='단검 제작') return [['나이프','카타르','쇼텔'][lv-1]||'나이프'];
  if(name==='검 제작') return [['소드','롱소드','카타나'][lv-1]||'소드'];
  if(name==='양손검 제작') return ['카타나'];
  if(name==='도끼 제작') return ['액스'];
  if(name==='너클 제작') return ['브라스 너클'];
  if(name==='메이스 제작') return ['클럽'];
  if(name==='창 제작') return ['스피어'];
  if(name==='철 제조') return ['철'];
  if(name==='속성석 제조') return ['Red Gem','Blue Gem','Yellow Gem','Green Gem'];
  if(name==='강철 제조') return ['강철'];
  return [];
}
function svcCraftOutputLabel(name,lv,pharmacyProduct){
  if(name==='철 제조') return `철 x${lv}`;
  if(name==='강철 제조') return `강철 x${lv}`;
  if(name==='속성석 제조') return '속성석 랜덤';
  return svcCraftOutputNames(name,lv,pharmacyProduct).join('/');
}
function svcHasMats(p,mats,count){
  return Object.keys(mats).every(k=>((p.inventory&&p.inventory[k])||0) >= mats[k]*count);
}
function svcMaxCraft(p,mats,spCost){
  let max=20;
  Object.keys(mats).forEach(k=>{
    let need=Math.max(1,Number(mats[k])||1);
    max=Math.min(max,Math.floor(((p.inventory&&p.inventory[k])||0)/need));
  });
  if(spCost>0) max=Math.min(max,Math.floor((p.sp||0)/spCost));
  return Math.max(0,max);
}
function svcCraftOutputValid(names){ return names.length>0 && names.every(k=>!!DB.items[k]); }

function svcCraftCard(name,product){
  let p=G.player, sk=DB.skills[name], lv=(p.skills&&p.skills[name])||0, s=calcStats();
  if(!sk||lv<=0) return '';
  let mats=svcCraftMaterials(name,lv,product);
  let sp=typeof sk.spCost==='function'?sk.spCost(lv):(sk.spCost||0);
  let outputs=svcCraftOutputNames(name,lv,product);
  let outputValid=svcCraftOutputValid(outputs);
  let missingMats=Object.keys(mats).filter(k=>!DB.items[k]);
  let materialValid=missingMats.length===0;
  let valid=outputValid&&materialValid;
  let max=valid?svcMaxCraft(p,mats,sp):0;
  let matText=Object.keys(mats).map(k=>`${svcHtml(k)} ${mats[k]} (보유 ${(p.inventory&&p.inventory[k])||0})`).join(' · ')||'재료 없음';
  let rate=svcCraftRate(sk,lv,s);
  let id=window.__svcCraftRecipes.push({name,product})-1;
  return `<div style="padding:8px 4px;border-bottom:1px dashed var(--border);">
    <div style="display:flex;justify-content:space-between;gap:8px;">
      <b style="font-size:11px;">${sk.emoji||'🛠️'} ${svcHtml(name)} Lv.${lv}${product?` · ${svcHtml(product)}`:''}</b>
      <span style="font-size:11px;color:var(--gold-light);">성공 ${Math.round(rate)}%</span>
    </div>
    <div style="font-size:11px;color:var(--text-dim);margin-top:3px;">${matText}</div>
    <div style="font-size:11px;margin-top:2px;">→ ${svcHtml(svcCraftOutputLabel(name,lv,product))} · SP ${sp}/회</div>
    ${materialValid?'':`<div style="font-size:11px;color:var(--red-light);margin-top:3px;">⚠ 재료 DB 미등록: ${missingMats.map(svcHtml).join(', ')}</div>`}
    ${outputValid?'':`<div style="font-size:11px;color:var(--red-light);margin-top:3px;">⚠ 산출물 DB 미등록 — 유령 아이템 생성을 차단했습니다.</div>`}
    <div style="display:flex;gap:3px;margin-top:5px;">
      <button class="m-btn" onclick="serviceCraftBatch(${id},1)" ${!valid||max<1?'disabled':''}>1회</button>
      <button class="m-btn" onclick="serviceCraftBatch(${id},5)" ${!valid||max<1?'disabled':''}>5회</button>
      <button class="m-btn ok" onclick="serviceCraftBatch(${id},'max')" ${!valid||max<1?'disabled':''}>최대 ${max}</button>
    </div>
  </div>`;
}
// ── 파머시 — db-production.json 기반 메뉴얼 게이팅 제조 ──
// 메뉴얼은 보유 조건일 뿐 소모하지 않는다. 성공·실패 무관하게 재료 + 공용 소모(약사발)를 뗀다.
function svcPharmacyRecipeList(p){
  let lv=(p.skills&&p.skills['파머시'])||0;
  return Object.keys(DB.production||{}).filter(rid=>{
    let r=DB.production[rid];
    if(!r || r.deferred || r.profession!=='alchemist') return false;
    let reqLv=(r.requirements&&r.requirements.skillLevel)||1;
    if(lv<reqLv) return false;
    let manual=r.requirements&&r.requirements.manual;
    if(manual && ((p.inventory&&p.inventory[manual])||0)<=0) return false;
    return true;
  });
}
function svcPharmacyMaxCraft(p,recipe,spCost){
  let max=20;
  (recipe.materials||[]).forEach(m=>{ max=Math.min(max, Math.floor(((p.inventory&&p.inventory[m.item])||0)/Math.max(1,m.amount))); });
  (recipe.sharedConsumption||[]).forEach(m=>{ max=Math.min(max, Math.floor(((p.inventory&&p.inventory[m.item])||0)/Math.max(1,m.amount))); });
  if(spCost>0) max=Math.min(max, Math.floor((p.sp||0)/spCost));
  return Math.max(0,max);
}
function svcPharmacyCard(rid,recipe){
  let p=G.player, sk=DB.skills['파머시'], lv=(p.skills&&p.skills['파머시'])||0, s=calcStats();
  let sp=typeof sk.spCost==='function'?sk.spCost(lv):(sk.spCost||0);
  let max=svcPharmacyMaxCraft(p,recipe,sp);
  let matText=(recipe.materials||[]).map(m=>`${svcHtml(m.item)} ${m.amount} (보유 ${(p.inventory&&p.inventory[m.item])||0})`).join(' · ')||'재료 없음';
  let sharedText=(recipe.sharedConsumption||[]).map(m=>`${svcHtml(m.item)} ${m.amount} (보유 ${(p.inventory&&p.inventory[m.item])||0})`).join(' · ');
  let outputOk=!!DB.items[recipe.result.item];
  let matsOk=(recipe.materials||[]).every(m=>!!DB.items[m.item]) && (recipe.sharedConsumption||[]).every(m=>!!DB.items[m.item]);
  let valid=outputOk&&matsOk;
  let rate=svcCraftRate(sk,lv,s);
  let id=window.__svcPharmacyRecipes.push(rid)-1;
  return `<div style="padding:8px 4px;border-bottom:1px dashed var(--border);">
    <div style="display:flex;justify-content:space-between;gap:8px;">
      <b style="font-size:11px;">⚗️ ${svcHtml(recipe.category||'')} · ${svcHtml(recipe.result.item)} x${recipe.result.amount}</b>
      <span style="font-size:11px;color:var(--gold-light);">성공 ${Math.round(rate)}%</span>
    </div>
    <div style="font-size:11px;color:var(--text-dim);margin-top:3px;">재료: ${matText}</div>
    ${sharedText?`<div style="font-size:11px;color:var(--text-dim);">공용 소모: ${sharedText}</div>`:''}
    <div style="font-size:11px;margin-top:2px;">SP ${sp}/회 · 실패해도 재료·공용 소모는 차감됩니다.</div>
    ${valid?'':'<div style="font-size:11px;color:var(--red-light);margin-top:3px;">⚠ 재료/산출물 DB 미등록 — 제조를 차단했습니다.</div>'}
    <div style="display:flex;gap:3px;margin-top:5px;">
      <button class="m-btn" onclick="servicePharmacyBatch(${id},1)" ${!valid||max<1?'disabled':''}>1회</button>
      <button class="m-btn" onclick="servicePharmacyBatch(${id},5)" ${!valid||max<1?'disabled':''}>5회</button>
      <button class="m-btn ok" onclick="servicePharmacyBatch(${id},'max')" ${!valid||max<1?'disabled':''}>최대 ${max}</button>
    </div>
  </div>`;
}
window.servicePharmacyBatch = function(idx,requested){
  let rid=(window.__svcPharmacyRecipes||[])[idx];
  let recipe=rid && DB.production && DB.production[rid];
  if(!recipe) return;
  let p=G.player, name='파머시', sk=DB.skills[name], lv=(p.skills&&p.skills[name])||0;
  if(!sk||lv<=0) return;
  if(skillWait(name)){ log(`⏳ <b>[${name}]</b> 쿨타임 중`,'warning'); return; }

  let manual=recipe.requirements&&recipe.requirements.manual;
  if(manual && ((p.inventory&&p.inventory[manual])||0)<=0){
    log(`⚠ <b>[${svcHtml(recipe.result.item)}]</b> 제조 메뉴얼이 없습니다: ${svcHtml(manual)}`,'error');
    return;
  }
  if(!DB.items[recipe.result.item] || (recipe.materials||[]).some(m=>!DB.items[m.item]) || (recipe.sharedConsumption||[]).some(m=>!DB.items[m.item])){
    log(`⚠ <b>[파머시]</b> 재료/산출물이 아이템 DB에 없어 제조를 차단했습니다.`,'error');
    return;
  }

  let spCost=typeof sk.spCost==='function'?sk.spCost(lv):(sk.spCost||0);
  let max=svcPharmacyMaxCraft(p,recipe,spCost);
  let count=requested==='max'?max:Math.min(max,Math.max(1,Number(requested)||1));
  if(count<=0){ log(`⚠ <b>[파머시]</b> 재료·약사발 또는 SP가 부족합니다.`,'warning'); return; }

  let s=calcStats(), success=0, fail=0, attempted=0;
  for(let i=0;i<count;i++){
    let matsOk=(recipe.materials||[]).every(m=>((p.inventory&&p.inventory[m.item])||0)>=m.amount)
      && (recipe.sharedConsumption||[]).every(m=>((p.inventory&&p.inventory[m.item])||0)>=m.amount);
    if((p.sp||0)<spCost || !matsOk) break;
    p.sp-=spCost;
    // 성공/실패 무관 — 재료 + 공용 소모(약사발) 차감. 메뉴얼은 소모하지 않는다.
    (recipe.materials||[]).forEach(m=>{ p.inventory[m.item]-=m.amount; if(p.inventory[m.item]<=0) delete p.inventory[m.item]; });
    (recipe.sharedConsumption||[]).forEach(m=>{ p.inventory[m.item]-=m.amount; if(p.inventory[m.item]<=0) delete p.inventory[m.item]; });
    attempted++;
    let rate=svcCraftRate(sk,lv,s);
    if(Math.random()*100<rate){
      p.inventory[recipe.result.item]=(p.inventory[recipe.result.item]||0)+recipe.result.amount;
      success++;
    }else fail++;
  }
  if(attempted>0){
    startSkillWait(name,sk,s);
    log(`⚗️ <b>[파머시]</b> ${svcHtml(recipe.result.item)} ${attempted}회 제조 · 성공 ${success} / 실패 ${fail}`,(success?'loot':'warning'));
    if(typeof checkQuestGather==='function') checkQuestGather();
    svcSave(); updateUI();
  }
  svcShowCraftHub(name);
};
// ── 화살 제조 — 원작 create_arrow_db. 물건 하나 → 정해진 화살, 실패 없음 ──
function svcArrowSources(p){ return Object.keys(DB.arrowCraft||{}).filter(k=>((p.inventory&&p.inventory[k])||0)>0); }
function svcArrowMax(p,src){
  return Math.max(0,Math.min(100,(p.inventory&&p.inventory[src])||0,Math.floor((p.sp||0)/DB.skills['화살 제조'].spCost)));
}
function svcArrowRows(){
  let p=G.player, sp=DB.skills['화살 제조'].spCost, list=window.__svcArrowSources=svcArrowSources(p);
  let head=`<div style="padding:8px 4px 4px;"><b style="font-size:11px;">🏹 화살 제조</b> <span style="font-size:11px;color:var(--text-dim);">물건 하나를 화살로 바꿉니다 · 실패 없음 · SP ${sp}/회</span></div>`;
  if(!list.length) return head+'<div style="padding:4px 4px 10px;color:var(--text-dim);font-size:11px;">화살로 바꿀 수 있는 물건이 가방에 없습니다. 젤로피 · 나무 조각 · 철광석 · 속성석 등으로 만들 수 있습니다.</div>';
  return head+list.map((src,i)=>{
    let max=svcArrowMax(p,src), dis=max<1?'disabled':'';
    let out=Object.entries(DB.arrowCraft[src]).map(([a,n])=>`${svcHtml(a)} ${n}`).join(' · ');
    return `<div style="padding:6px 4px;border-bottom:1px dashed var(--border);">
      <div style="font-size:11px;">${(DB.items[src]||{}).emoji||'📦'} <b>${svcHtml(src)}</b> <span style="color:var(--text-dim);">보유 ${p.inventory[src]}</span> → ${out}</div>
      <div style="display:flex;gap:3px;margin-top:4px;">
        <button class="m-btn" onclick="serviceArrowCraft(${i},1)" ${dis}>1회</button>
        <button class="m-btn" onclick="serviceArrowCraft(${i},10)" ${dis}>10회</button>
        <button class="m-btn ok" onclick="serviceArrowCraft(${i},'max')" ${dis}>최대 ${max}</button>
      </div>
    </div>`;
  }).join('');
}
window.serviceArrowCraft = function(idx,requested){
  let p=G.player, src=(window.__svcArrowSources||[])[idx], make=(DB.arrowCraft||{})[src];
  if(!make || !((p.skills&&p.skills['화살 제조'])>0)) return;
  let max=svcArrowMax(p,src), count=requested==='max'?max:Math.min(max,Math.max(1,Number(requested)||1));
  if(count<=0){ log('⚠ <b>[화살 제조]</b> 재료 또는 SP가 부족합니다.','warning'); return; }
  p.sp-=DB.skills['화살 제조'].spCost*count;
  p.inventory[src]-=count; if(p.inventory[src]<=0) delete p.inventory[src];
  let got=Object.entries(make).map(([a,n])=>{ p.inventory[a]=(p.inventory[a]||0)+n*count; return `${a} ${(n*count).toLocaleString()}개`; });
  log(`🏹 <b>[화살 제조]</b> ${svcHtml(src)} ${count}개 → ${got.join(', ')}`,'loot');
  if(typeof checkQuestGather==='function') checkQuestGather();
  svcSave(); updateUI(); svcShowCraftHub('화살 제조');
};
function svcShowCraftHub(focusName){
  let p=G.player;
  window.__svcCraftRecipes=[];
  window.__svcPharmacyRecipes=[];
  let learned=Array.from(SVC_CRAFT_SKILLS).filter(n=>((p.skills&&p.skills[n])||0)>0);
  let rows='';
  learned.forEach(name=>{
    if(name==='파머시'){
      let manualsMissing = svcPharmacyRecipeList(p).length===0;
      svcPharmacyRecipeList(p).forEach(rid=>{ rows+=svcPharmacyCard(rid,DB.production[rid]); });
      if(manualsMissing) rows+=`<div style="padding:10px;color:var(--text-dim);font-size:11px;">보유한 제조 메뉴얼 조건을 만족하는 레시피가 없습니다. 알데바란 알케미스트 길드 등에서 메뉴얼을 먼저 구입하세요.</div>`;
    }else if(name==='화살 제조') rows+=svcArrowRows();
    else rows+=svcCraftCard(name,null);
  });
  let head = focusName ? `<div style="font-size:11px;color:var(--text-dim);margin-bottom:5px;">선택 스킬: <b>${svcHtml(focusName)}</b> · 배운 제조 스킬을 한 곳에서 처리합니다.</div>` : '';
  openModal('🛠️ 제조',head+(rows||'<div style="padding:10px;color:var(--text-dim);">배운 제조 스킬이 없습니다.</div>'),[{label:'닫기',action:()=>{}}]);
}
window.serviceCraftBatch = function(idx,requested){
  let recipe=(window.__svcCraftRecipes||[])[idx];
  if(!recipe) return;
  let p=G.player, name=recipe.name, sk=DB.skills[name], lv=(p.skills&&p.skills[name])||0;
  if(!sk||lv<=0) return;
  if(skillWait(name)){ log(`⏳ <b>[${name}]</b> 쿨타임 중`,'warning'); return; }

  let mats=svcCraftMaterials(name,lv,recipe.product);
  let missingMats=Object.keys(mats).filter(k=>!DB.items[k]);
  if(missingMats.length){
    log(`⚠ <b>[${name}]</b> 재료 DB 미등록: ${missingMats.join(', ')}` ,'error');
    return;
  }
  let spCost=typeof sk.spCost==='function'?sk.spCost(lv):(sk.spCost||0);
  let outputNames=svcCraftOutputNames(name,lv,recipe.product);
  if(!svcCraftOutputValid(outputNames)){
    log(`⚠ <b>[${name}]</b> 산출물이 아이템 DB에 없어 제조를 차단했습니다: ${outputNames.join(', ')}`,'error');
    return;
  }
  let max=svcMaxCraft(p,mats,spCost);
  let count=requested==='max'?max:Math.min(max,Math.max(1,Number(requested)||1));
  if(count<=0){ log(`⚠ <b>[${name}]</b> 재료 또는 SP가 부족합니다.`,'warning'); return; }

  let s=calcStats(), success=0, fail=0, attempted=0, ghostBlocked=false;
  for(let i=0;i<count;i++){
    if((p.sp||0)<spCost || !svcHasMats(p,mats,1)) break;
    let before=svcCloneInventory(p.inventory);
    p.sp-=spCost;
    let result=sk.effect(p,s,null,lv);
    attempted++;

    // 어떤 제조 스킬도 DB 미등록 키를 새로 만들 수 없다.
    let ghost=Object.keys(p.inventory||{}).find(k=>(p.inventory[k]||0)>(before[k]||0) && !DB.items[k]);
    if(ghost){
      p.inventory=before;
      p.sp+=spCost;
      attempted--;
      ghostBlocked=true;
      log(`⚠ <b>[${name}]</b> 미등록 산출물 "${ghost}" 생성을 감지해 해당 시도를 되돌렸습니다.`,'error');
      break;
    }
    if(result && result.type==='level-up') success++;
    else if(result && result.type==='error'){
      p.sp+=spCost;
      attempted--;
      break;
    }else fail++;
  }
  if(attempted>0){
    startSkillWait(name,sk,s);
    log(`🛠️ <b>[${name}]</b> ${attempted}회 제작 · 성공 ${success} / 실패 ${fail}`,(success?'loot':'warning'));
    if(typeof checkQuestGather==='function') checkQuestGather();
    svcSave(); updateUI();
  }
  if(!ghostBlocked) svcShowCraftHub(name);
};

// 기존 useSkill은 전투/일반 스킬의 정본으로 그대로 두고 제조 계열만 메뉴로 라우팅.
const svcLegacyUseSkill = window.useSkill;
window.useSkill = function(name){
  if(SVC_CRAFT_SKILLS.has(name)){
    let p=G.player, sk=DB.skills[name], lv=(p.skills&&p.skills[name])||0;
    if(!sk) return;
    if(lv<=0){ log('⚠ 아직 배우지 않은 스킬입니다.','warning'); return; }
    if(G.autoHunt && G.battles.length){ log('⚠ 자동전투 중에는 제조 메뉴를 열 수 없습니다.','warning'); return; }
    svcShowCraftHub(name);
    return;
  }
  return svcLegacyUseSkill(name);
};

// ══════════════════════════════════════════════
// NPC 라우터 — 기존 퀘스트/언어 장벽은 우선권 유지
// ══════════════════════════════════════════════

function svcNpcHasQuestPriority(nm,p){
  for(let id in TUTORIAL_QUESTS){
    let q=TUTORIAL_QUESTS[id], qs=p.quests&&p.quests[id];
    if(q.npc===nm && qs && ['available','active','completable'].includes(qs.state)) return true;
  }
  return false;
}
function svcUtanBlocked(n,nm,p){
  if(n.race!=='우탄족') return false;
  let done=p.quests&&p.quests['Q_UMB_LANGUAGE']&&p.quests['Q_UMB_LANGUAGE'].state==='done';
  if(done) return false;
  let q=TUTORIAL_QUESTS['Q_UMB_LANGUAGE'];
  let isQuestNpc=q&&q.npc===nm;
  let qs=p.quests&&p.quests['Q_UMB_LANGUAGE'];
  let reachable=qs&&['available','active','completable'].includes(qs.state);
  return !(isQuestNpc&&reachable);
}
function svcMarkInteractTarget(nm,p){
  if(!p.quests) return;
  for(let id in TUTORIAL_QUESTS){
    let q=TUTORIAL_QUESTS[id], qs=p.quests[id];
    if(!qs||qs.state!=='active'||q.type!=='interact') continue;
    if(nm===q.target_npc||nm.startsWith(q.target_npc)){
      qs.state='completable';
      // 튜토리얼 현장 단계(카프라)는 노인에게 돌아가지 않고 그 자리에서 완료 (DEVREF-E-C P2-16)
      if(!(typeof autoCompleteTutorialStep==='function' && autoCompleteTutorialStep(id))){
        log(`📋 [퀘스트] ${q.title} — 완료 조건 달성! ${q.npc}에게 보고하세요.`,'quest');
        notify('퀘스트 조건 달성!','gold');
      }
      break;
    }
  }
}
const svcLegacyTalkNPC = window.talkNPC;
window.talkNPC = function(nm){
  let n=DB.npcs[nm];
  if(!n || !SVC_TARGET_SERVICES.has(n.service)) return svcLegacyTalkNPC(nm);
  let p=G.player;
  // 기존 공통 게이트/퀘스트 대화가 필요한 경우 정본 talkNPC에 맡긴다.
  if(G.autoHunt || svcUtanBlocked(n,nm,p) || svcNpcHasQuestPriority(nm,p)) return svcLegacyTalkNPC(nm);

  logSep();
  log(`${n.emoji||'💬'} ${nm}: "${n.dialog||''}"`,'npc');
  svcMarkInteractTarget(nm,p);

  if(n.service==='dungeon_access') return svcShowDungeonAccess(nm,n);
  return svcShowExchange(nm,n);
};

window.__serviceSystemsV2 = {
  version:'1.0',
  scope:['refine','kafra','dungeon_access','exchange','crafting'],
  craftingSkills:Array.from(SVC_CRAFT_SKILLS)
};
})();
