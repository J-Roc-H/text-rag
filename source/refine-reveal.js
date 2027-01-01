// TextRAG refine result reveal v1
// 100% 단계는 바로 끝내고, 부서질 수 있는 단계는 경고 → 뜸 → 결과. 경고 화면에서는 RNG/비용/장비 상태를 건드리지 않는다.
(function(){
'use strict';

const RR_REFINABLE_TYPES = new Set(['무기','방패','갑옷','투구_상단','투구_중단','투구_하단','걸칠것','신발']);
const RR_HOLGREN = '대장장이 홀그렌';
let rrPending = null;

function rrEsc(v){
  return String(v == null ? '' : v)
    .replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;')
    .replace(/"/g,'&quot;').replace(/'/g,'&#39;');
}
function rrSave(){ if(typeof saveLocal==='function'){ try{ saveLocal(); }catch(e){} } }
function rrRefiner(){
  if(typeof DB==='undefined'||!DB.npcs||typeof G==='undefined') return '대장장이';
  for(let name of Object.keys(DB.npcs)){
    let n=DB.npcs[name];
    if(n && n.service==='refine' && n.map===G.currentMap) return name;
  }
  return '대장장이';
}
function rrRefinerDisplay(name){ return String(name||'대장장이').replace(/^대장장이\s*/, '') || '대장장이'; }
function rrMeta(itemKey){
  let parsed = typeof parseItem==='function' ? parseItem(itemKey) : null;
  if(!parsed || !parsed.base || !RR_REFINABLE_TYPES.has(parsed.base.type)) return null;
  let cur=Number(parsed.refine)||0, refKey='방어구';
  if(parsed.base.type==='무기'){
    let wLv=parsed.base.weaponLv||1;
    refKey='무기'+Math.min(4,Math.max(1,wLv));
  }
  let refData=DB.refine&&DB.refine[refKey];
  let ore=refData?refData.ore:'에르늄';
  let cost=refData?refData.cost:2000;
  let rates=refData?refData.rates:[100,100,100,100,60,60,50,40,20,10];
  let rate=rates[cur]==null?20:rates[cur];
  return {key:itemKey,parsed,cur,refKey,ore,cost,rate};
}
function rrLiveTarget(target){
  let p=G.player;
  if(!target) return null;
  let key=target.source==='equip' ? (p.equip&&p.equip[target.slot]) : target.key;
  if(!key) return null;
  if(target.source==='inventory' && (p.inventory[key]||0)<=0) return null;
  return {target,key,meta:rrMeta(key)};
}
function rrWarn(msg){
  if(typeof log==='function') log(msg,'warning');
  if(typeof showRefineModal==='function') showRefineModal();
}
// 대장장이마다 다른 말투. easy=100% 단계에서 한마디, warn=부서질 수 있는 단계의 경고(보통·고제련),
// beats=뜸 들이는 대사(성패와 무관하게 같다), win/lose=결과.
const RR_VOICES={
  [RR_HOLGREN]:{
    easy:['뚝딱! 이런 건 눈 감고도 하지.','자, 됐네. 다음 거 가져오게.','흠, 몸풀기로군.','벌써 끝났네. 뭘 그리 쳐다보나?'],
    warn:['어흠, 여기서부터는 나도 장담 못 하네. 그래도 하겠나?','이보게... 이쯤에서 만족하는 게 현명한 걸세. 정말 하겠나?'],
    beats:['자, 불은 좋고...','깡! ...깡!','어? 잠깐, 방금 소리가...','아니야, 괜찮아. 괜찮을 걸세. 아마도.','으허허헉!!!!'],
    win:['어... 어?','붙었잖아?!','하하하! 봤나? 이게 내 실력이라고!'],
    lose:['어... 어흠...','실패했네. 면목없네...','장비가 부서졌군...','거... 거보게... 내가 말렸지 않았는가.','나를 원망하진 말아주게...']
  },
  '대장장이 안토니오':{
    easy:['허허, 금방 되지.','톡톡. 다 됐네.','이 정도야 차 식기 전에 끝나네.','옳지, 잘 붙었어.'],
    warn:['서두를 것 없네. 여기부터는 쇠가 사람 말을 안 들어. 그래도 해 볼 텐가?','나도 이 단계 앞에선 밤잠을 설치네. 아끼는 물건이면 그냥 가져가게나.'],
    beats:['어디, 쇠 우는 소리부터 좀 듣고...','톡... 톡...','...음?','가만, 가만있게. 숨도 쉬지 말고.','허어어억!'],
    win:['...후우.','붙었네. 허허, 손이 다 떨리는구먼.'],
    lose:['...허.','쇠가 먼저 가 버렸네.','미안하이. 차라도 한잔하고 가게.']
  },
  '대장장이 아라감':{
    easy:['됐다.','다음.','받아라. 뜨겁다.','이건 일도 아니다.'],
    warn:['여기부턴 깨질 수 있다. 깨져도 돈은 안 돌려준다. 할 건가?','여기까지 온 물건은 많이 봤다. 성하게 돌아간 물건은 한 줌이다. 할 건가?'],
    beats:['......','깡.','...물러서라.','금이... 아니다. 그림자다.','크으윽...!'],
    win:['...됐다.','오늘은 네 운이 좋군.'],
    lose:['......','깨졌다.','쇠도 모래로 돌아간다. 사막에선 다들 그렇게 배운다.']
  }
};
const RR_DEFAULT_VOICE={
  easy:['다 됐네.','이 정도는 금방이지.'],
  warn:['여기서부터는 부서질 수 있네. 그래도 하겠나?','여기까지 왔으면 아껴 쓰는 것도 방법이네. 정말 하겠나?'],
  beats:['시작하지...','깡... 깡...','...음?','조금만 더...','이얍!!'],
  win:['...오!','제대로 붙었군.'],
  lose:['...이런.','장비가 버티지 못했군.']
};
function rrVoice(refiner){ return RR_VOICES[refiner]||RR_DEFAULT_VOICE; }
// 뜸 들이는 정도: 0=100%라 바로, 1=60% 이상, 2=40% 이상, 3=그 아래
function rrTier(rate){ return rate>=100?0:rate>=60?1:rate>=40?2:3; }
function rrWarning(refiner,rate){ return rrVoice(refiner).warn[rrTier(rate)>1?1:0]; }
function rrBeats(refiner,rate){
  let b=rrVoice(refiner).beats, tier=rrTier(rate);
  return [...b.slice(0,tier+1),b[4]];
}
const RR_BEAT_MS=[0,650,800,950], RR_HOLD_MS=[0,900,1300,1800];
let rrPlayTimer=null;

// 지금 제련할 수 있으면 대상 정보, 아니면 이유를 알리고 null
function rrReady(target){
  let live=rrLiveTarget(target), p=G.player;
  if(!live||!live.meta){ rrWarn('⚠ 제련 대상 장비를 찾을 수 없습니다.'); return null; }
  let m=live.meta;
  if(m.cur>=10){ rrWarn('⚠ 최대 제련도 +10에 도달했습니다.'); return null; }
  if((p.inventory[m.ore]||0)<=0){ rrWarn(`⚠ ${m.ore}이(가) 부족합니다.`); return null; }
  if(p.zeny<m.cost){ rrWarn(`⚠ 제니가 부족합니다. (필요: ${m.cost.toLocaleString()}z)`); return null; }
  return live;
}
// 100% 단계는 바로 끝내고, 부서질 수 있는 단계는 대장장이가 먼저 말린다. 이 화면에서는 아무것도 쓰지 않는다.
function rrStart(target){
  let live=rrReady(target);
  if(!live) return;
  let m=live.meta, refiner=rrRefiner();
  if(m.rate>=100){ rrFinish(refiner,rrRoll(live)); return; }
  rrPending={refiner,target,key:live.key};
  openModal(`🔨 ${rrRefinerDisplay(refiner)}`,`<div class="rf-head"><b>${rrEsc(rrDisp(m.parsed,live.key))}</b><small>+${m.cur} → +${m.cur+1} · 성공률 ${m.rate}%</small></div>
    <div class="rf-said">${rrEsc(rrWarning(refiner,m.rate))}</div>`,[
    {label:'맡긴다',cls:'ok',close:false,action:()=>rrResolvePending()},
    {label:'돌아가기',close:false,action:()=>{ rrPending=null; if(typeof showRefineModal==='function') showRefineModal(target); }}
  ]);
}
function rrResultDialog(refiner,success){
  return rrVoice(refiner)[success?'win':'lose'].map(rrEsc).join('<br>');
}
// 비용 차감과 판정. 결과는 곧바로 저장하고, 알리는 일은 rrFinish가 맡는다.
function rrRoll(live){
  let p=G.player, m=live.meta, target=live.target;
  p.inventory[m.ore]--;
  if(p.inventory[m.ore]<=0) delete p.inventory[m.ore];
  p.zeny-=m.cost;
  if(target.source==='inventory'){
    p.inventory[live.key]--;
    if(p.inventory[live.key]<=0) delete p.inventory[live.key];
  }
  let out={m,success:Math.random()*100<m.rate,oldName:rrDisp(m.parsed,live.key),newName:'',newRefine:m.cur+1,next:null};
  if(out.success){
    let newKey=buildEquipKey(m.parsed.baseName,m.parsed.slots,m.parsed.cards,out.newRefine);
    if(typeof carryBagFlags==='function') carryBagFlags(p,live.key,newKey);
    if(target.source==='equip') p.equip[target.slot]=newKey;
    else p.inventory[newKey]=(p.inventory[newKey]||0)+1;
    p._maxRefineEver=Math.max(p._maxRefineEver||0,out.newRefine);
    out.newName=rrDisp(parseItem(newKey),newKey);
    out.next={source:target.source,slot:target.slot,key:newKey};
  }else if(target.source==='equip') p.equip[target.slot]=null;
  rrSave();
  return out;
}
function rrAnnounce(out){
  let {m,success,oldName,newName,newRefine}=out;
  if(typeof log==='function') log(success?`🔨 ${newName} 성공! (성공률 ${m.rate}%)`:`💥 ${oldName} 파괴! (성공률 ${m.rate}%)`,success?'loot':'error');
  if(typeof notify==='function') notify(success?`제련 +${newRefine} 성공`:'제련 실패 · 파괴',success?'gold':'red');
  if(typeof updateUI==='function') updateUI();
}
function rrFinish(refiner,out){
  rrAnnounce(out);
  let {m,success,oldName,newName,newRefine,next}=out, name=rrEsc(rrRefinerDisplay(refiner));
  if(m.rate>=100){
    let easy=rrVoice(refiner).easy;
    if(typeof showRefineModal==='function') showRefineModal(next,`<b>✅ ${rrEsc(newName)}</b><br>${name}: ${rrEsc(easy[m.cur%easy.length])}`);
    return;
  }
  openModal(`🔨 ${rrRefinerDisplay(refiner)} · 제련 결과`,`<div class="rf-said">${rrResultDialog(refiner,success)}</div>
    <div class="rf-result${success?'':' rf-risk'}"><b>${success?`✅ ${rrEsc(newName)}`:`💥 ${rrEsc(oldName)} 파괴`}</b><small>${success?`제련 +${newRefine} 성공`:'제련 실패'} · 성공률 ${m.rate}%</small></div>`,[
    {label:'계속 제련한다',cls:'ok',close:false,action:()=>{ if(typeof showRefineModal==='function') showRefineModal(next); }},
    {label:'그만둔다',action:()=>{ if(typeof closeModal==='function') closeModal(); }}
  ]);
}
function rrResolvePending(){
  let pending=rrPending; rrPending=null;
  if(!pending) return;
  let live=rrReady(pending.target);
  if(!live) return;
  if(live.key!==pending.key){ rrWarn('⚠ 제련 대상이 바뀌어 시도를 취소했습니다.'); return; }
  rrPlay(pending.refiner,rrRoll(live));
}
// 대사를 한 줄씩 내며 뜸을 들인다. 대사와 시간은 성공률로만 정해져 결과가 미리 드러나지 않는다.
function rrPlay(refiner,out){
  clearTimeout(rrPlayTimer);
  if(typeof document==='undefined'){ rrFinish(refiner,out); return; }
  let m=out.m, tier=rrTier(m.rate), beats=rrBeats(refiner,m.rate), i=0, done=false;
  const finish=()=>{ if(done) return; done=true; clearTimeout(rrPlayTimer); rrFinish(refiner,out); };
  openModal(`🔨 ${rrRefinerDisplay(refiner)}`,`<div class="rf-head"><b>${rrEsc(out.oldName)}</b><small>+${m.cur} → +${m.cur+1} · 성공률 ${m.rate}%</small></div>
    <div id="rr-beats" class="rf-beats" aria-live="polite" style="min-height:${beats.length*2+1}em"></div>`,[{label:'건너뛰기',close:false,action:finish}]);
  let box=document.getElementById('rr-beats');
  function tick(){
    if(done) return;
    // 창을 닫거나 다른 창을 열었으면 결과만 알린다(판정은 이미 저장됨)
    if(!box||!box.isConnected||!rrAutoIsOpen()){ done=true; rrAnnounce(out); return; }
    if(i>=beats.length){ finish(); return; }
    let last=i===beats.length-1, line=document.createElement('div');
    line.textContent=beats[i++]; if(last) line.className='climax';
    box.appendChild(line);
    rrPlayTimer=setTimeout(tick,(last?RR_HOLD_MS:RR_BEAT_MS)[tier]);
  }
  tick();
}

// ── 자동 제련: 목표 제련도까지 연타 ─────────────────────────────
// 판정(비용 차감·성공/실패)은 시작 즉시 끝내 상태를 저장하고, 화면은 그 결과를
// "+1 +2 +3 …" 빠르게 재생한다. 실패하면 파괴(그 개체만), 재료/제니가 떨어지면 중단.
const RR_AUTO_START_MS=350, RR_AUTO_STEP_MS=110, RR_AUTO_RISK_MS=[0,900,1400,2000];
let rrAutoTimer=null;

function rrDisp(parsed,key){
  return typeof getItemDisplayName==='function' ? getItemDisplayName(parsed) : key;
}
function rrAutoRun(target,goal){
  let p=G.player;
  let t={source:target.source,slot:target.slot,key:target.key};
  let run={steps:[],reason:'missing',goal:goal,ore:0,zeny:0,oreName:'',startCur:0,
           startName:'',finalName:'',destroyedName:''};
  let first=rrLiveTarget(t);
  if(!first||!first.meta) return run;
  run.startCur=first.meta.cur;
  run.startName=run.finalName=rrDisp(first.meta.parsed,first.key);
  while(true){
    let live=rrLiveTarget(t);
    if(!live||!live.meta){ run.reason='missing'; break; }
    let m=live.meta;
    run.finalName=rrDisp(m.parsed,live.key);
    run.oreName=m.ore;
    if(m.cur>=goal||m.cur>=10){ run.reason='goal'; break; }
    if((p.inventory[m.ore]||0)<=0){ run.reason='ore'; break; }
    if(p.zeny<m.cost){ run.reason='zeny'; break; }

    p.inventory[m.ore]--;
    if(p.inventory[m.ore]<=0) delete p.inventory[m.ore];
    p.zeny-=m.cost;
    run.ore++; run.zeny+=m.cost;
    if(t.source==='inventory'){
      p.inventory[live.key]--;
      if(p.inventory[live.key]<=0) delete p.inventory[live.key];
    }
    let newRefine=m.cur+1;
    if(Math.random()*100<m.rate){
      let newKey=buildEquipKey(m.parsed.baseName,m.parsed.slots,m.parsed.cards,newRefine);
      if(typeof carryBagFlags==='function') carryBagFlags(p,live.key,newKey);
      if(t.source==='equip') p.equip[t.slot]=newKey;
      else{ p.inventory[newKey]=(p.inventory[newKey]||0)+1; t.key=newKey; }
      p._maxRefineEver=Math.max(p._maxRefineEver||0,newRefine);
      run.steps.push({from:m.cur,to:newRefine,ok:true,rate:m.rate});
    }else{
      if(t.source==='equip') p.equip[t.slot]=null;
      run.destroyedName=rrDisp(m.parsed,live.key);
      run.steps.push({from:m.cur,to:newRefine,ok:false,rate:m.rate});
      run.reason='destroyed';
      break;
    }
  }
  if(run.reason!=='destroyed') run.next=t;
  return run;
}
function rrAutoLog(run){
  let n=run.steps.length;
  if(run.reason==='destroyed'){
    let s=run.steps[n-1];
    if(typeof log==='function') log(`💥 [자동 제련] ${run.destroyedName} 파괴! (+${s.from}→+${s.to} 실패, 성공률 ${s.rate}%, ${n}회 시도)`,'error');
    if(typeof notify==='function') notify('제련 실패 · 파괴','red');
  }else if(run.reason==='goal'){
    if(typeof log==='function') log(`🔨 [자동 제련] ${run.startName} → ${run.finalName} (${n}회, ${run.oreName} ${run.ore}개 · ${run.zeny.toLocaleString()}z)`,'loot');
    if(typeof notify==='function') notify(`제련 +${run.startCur+n} 달성`,'gold');
  }else if(n>0){
    let why=run.reason==='ore' ? `${run.oreName} 부족` : '제니 부족';
    if(typeof log==='function') log(`⚠ [자동 제련] ${run.finalName}에서 중단 — ${why} (${n}회 성공)`,'warning');
  }
}
function rrAutoRender(refiner,run,upto,done){
  let shown=run.steps.slice(0,upto), last=shown[shown.length-1];
  let boom=!!(last&&!last.ok);
  let cur=last?(last.ok?last.to:last.from):run.startCur;
  let big='+'+cur, sub=rrEsc(run.startName), color='';
  if(boom){ big='💥 꽝!!'; sub=rrEsc(run.destroyedName)+' 파괴'; color='color:#c0392b;animation:rrShake .35s;'; }
  else if(!done){
    let n=run.steps[upto], b=n&&n.rate<100?rrBeats(refiner,n.rate):null;
    sub=b?`+${n.to} 도전 · ${n.rate}%<br>${rrEsc(b[upto%b.length])}`:'다라라라락…';
  }
  else if(run.reason==='goal'){ big='+'+cur+' ✅'; sub='목표 +'+run.goal+' 달성!'; color='color:#2e8b57;'; }
  else{
    big='+'+cur;
    sub=run.reason==='ore' ? rrEsc(run.oreName)+' 부족으로 중단'
      : run.reason==='zeny' ? '제니 부족으로 중단' : '제련 대상이 바뀌어 중단';
  }
  let rows=shown.map(s=>s.ok
    ? `<div>+${s.from} ➜ +${s.to} <span style="color:#2e8b57;">✅ 성공</span> <span style="color:var(--text-dim);">(${s.rate}%)</span></div>`
    : `<div style="color:#c0392b;font-weight:700;">+${s.from} ➜ +${s.to} 💥 꽝! 파괴 <span style="font-weight:400;">(${s.rate}%)</span></div>`
  ).join('');
  let end='';
  if(done){
    let dlg=(run.reason==='goal'||boom)
      ? `<div style="margin-top:10px;padding:9px 11px;border:1px solid var(--border);border-radius:6px;background:rgba(127,127,127,.045);font-size:12px;line-height:1.75;">${rrResultDialog(refiner,!boom)}</div>`
      : '';
    end=`${dlg}<div style="margin-top:8px;font-size:11px;color:var(--text-dim);">${run.steps.length}회 시도 · ${rrEsc(run.oreName)} ${run.ore}개 · ${run.zeny.toLocaleString()}z 사용</div>`;
  }
  return `<div style="text-align:center;padding:6px 4px 2px;">
    <div style="font-size:11px;color:var(--text-dim);">${sub}</div>
    <div style="font-size:34px;font-weight:900;line-height:1.35;font-variant-numeric:tabular-nums;${color}">${big}</div>
    <div id="rr-auto-log" style="max-height:132px;overflow:auto;text-align:left;font-size:11px;line-height:1.65;margin-top:6px;padding:6px 9px;border:1px solid var(--border);border-radius:5px;">${rows||'&nbsp;'}</div>
    ${end}
  </div>`;
}
function rrAutoIsOpen(){
  if(typeof document==='undefined') return false;
  let ov=document.getElementById('modal-overlay');
  return !!(ov&&ov.classList.contains('open'));
}
function rrAutoScroll(){
  if(typeof document==='undefined') return;
  let el=document.getElementById('rr-auto-log');
  if(el) el.scrollTop=el.scrollHeight;
}
function rrAutoPlay(refiner,run){
  clearTimeout(rrAutoTimer);
  let name=rrEsc(rrRefinerDisplay(refiner)), n=run.steps.length, logged=false;
  const keyframes='<style>@keyframes rrShake{0%,100%{transform:translateX(0)}20%{transform:translateX(-7px)}40%{transform:translateX(6px)}60%{transform:translateX(-4px)}80%{transform:translateX(3px)}}</style>';
  const wrap=(i,done)=>`${keyframes}<div id="rr-auto-box">${rrAutoRender(refiner,run,i,done)}</div>`;
  const logOnce=()=>{ if(!logged){ logged=true; rrAutoLog(run); if(typeof updateUI==='function') updateUI(); } };
  function finish(){
    clearTimeout(rrAutoTimer);
    logOnce();
    openModal(`🔨 ${name} · 자동 제련 결과`,wrap(n,true),[
      {label:'계속 제련한다',cls:'ok',close:false,action:()=>{ if(typeof showRefineModal==='function') showRefineModal(run.next); }},
      {label:'그만둔다',action:()=>{ if(typeof closeModal==='function') closeModal(); }}
    ]);
    rrAutoScroll();
  }
  if(typeof document==='undefined'||n===0){ finish(); return; }

  openModal(`🔨 ${name} · 자동 제련`,wrap(0,false),[
    {label:'건너뛰기',close:false,action:finish}
  ]);
  let box=document.getElementById('rr-auto-box'), i=0;
  function next(){
    let r=run.steps[i].rate; // 성패가 아니라 성공률로만 뜸을 정한다
    let d=r<100 ? RR_AUTO_RISK_MS[rrTier(r)] : i===0?RR_AUTO_START_MS:RR_AUTO_STEP_MS;
    rrAutoTimer=setTimeout(tick,d);
  }
  function tick(){
    // 창이 닫히거나 다른 창으로 바뀌었으면 연출만 멈춘다(상태는 이미 확정·저장됨).
    if(!box||!box.isConnected||!rrAutoIsOpen()){ logOnce(); return; }
    i++;
    if(i>=n){ finish(); return; }
    box.innerHTML=rrAutoRender(refiner,run,i,false);
    rrAutoScroll();
    next();
  }
  next();
}
window.serviceRefineAuto=function(idx,goalArg){
  let target=(window.__svcRefineTargets||[])[idx];
  let live=rrLiveTarget(target);
  if(!live||!live.meta){ rrWarn('⚠ 제련 대상 장비를 찾을 수 없습니다.'); return; }
  let m=live.meta, p=G.player;
  if(m.cur>=10){ rrWarn('⚠ 최대 제련도 +10에 도달했습니다.'); return; }
  let goal=Number(goalArg);
  if(goalArg==null){
    let el=typeof document!=='undefined' ? document.getElementById('svc-rf-goal-'+idx) : null;
    goal=el ? Number(el.value) : NaN;
  }
  goal=Math.floor(goal);
  if(!(goal>m.cur)||goal>10){ rrWarn('⚠ 목표 제련도를 다시 선택하세요.'); return; }
  if((p.inventory[m.ore]||0)<=0){ rrWarn(`⚠ ${m.ore}이(가) 부족합니다.`); return; }
  if(p.zeny<m.cost){ rrWarn(`⚠ 제니가 부족합니다. (필요: ${m.cost.toLocaleString()}z)`); return; }

  let refiner=rrRefiner();
  let run=rrAutoRun(target,goal);
  rrSave();
  rrAutoPlay(refiner,run);
};

const RR_LEGACY_REFINE=window.serviceRefineTarget;
window.serviceRefineTarget=function(idx){
  let target=(window.__svcRefineTargets||[])[idx];
  if(!target){
    if(typeof RR_LEGACY_REFINE==='function') return RR_LEGACY_REFINE(idx);
    return;
  }
  rrStart(target);
};
window.refine=function(sl){
  let p=G.player,key=p.equip&&p.equip[sl];
  if(!key) return;
  window.__svcRefineTargets=[{source:'equip',slot:sl,key}];
  window.serviceRefineTarget(0);
};
window.__refineRevealV1={version:'1.1',currentRefiner:rrRefiner,resolve:rrResolvePending,autoRun:rrAutoRun,warning:rate=>rrWarning(rrRefiner(),rate)};
})();
