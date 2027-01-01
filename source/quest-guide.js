// TextRAG quest guidance v1
// Rich quest cards derived from existing quest/NPC/map/monster/item-source data.
(function(){
  'use strict';

  function esc(v){
    return String(v == null ? '' : v)
      .replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;')
      .replace(/"/g,'&quot;').replace(/'/g,'&#39;');
  }

  // showQuestModal이 그릴 때마다 비우고, 진행 중 카드 중 첫 목적지를 담는다 (「지도 열기」용).
  let firstActiveDest='';

  function fmt(n){
    const x = Number(n || 0);
    return Number.isFinite(x) ? x.toLocaleString() : String(n || 0);
  }

  function npcMap(name){
    if(!name || typeof DB==='undefined' || !DB.npcs) return '';
    const n = DB.npcs[name];
    if(n && n.map) return n.map;
    const exact = Object.keys(DB.npcs).find(k => k===name || k.startsWith(name) || name.startsWith(k));
    return exact && DB.npcs[exact] ? (DB.npcs[exact].map || '') : '';
  }

  function monsterMaps(name){
    if(!name || typeof DB==='undefined' || !DB.maps || !DB.monsters) return [];
    const out=[];
    Object.keys(DB.maps).forEach(mapName=>{
      const mp=DB.maps[mapName]||{};
      const ids=(mp.monsters||[]).slice();
      if(mp.hasMvp!=null) ids.push(mp.hasMvp);
      const found=ids.some(id=>{
        const mon=DB.monsters[String(id)] || DB.monsters[id];
        return mon && mon.name===name;
      });
      if(found) out.push(mapName);
    });
    return out;
  }

  function shortestRoute(start, dest){
    if(!start || !dest || typeof DB==='undefined' || !DB.maps || !DB.maps[start] || !DB.maps[dest]) return null;
    if(start===dest) return [start];
    const q=[[start]];
    const seen=new Set([start]);
    while(q.length){
      const path=q.shift();
      const cur=path[path.length-1];
      const next=(DB.maps[cur] && DB.maps[cur].connected) || [];
      for(const n of next){
        if(seen.has(n) || !DB.maps[n]) continue;
        const p2=path.concat(n);
        if(n===dest) return p2;
        seen.add(n); q.push(p2);
      }
    }
    return null;
  }

  function bestDestination(candidates){
    const uniq=[...new Set((candidates||[]).filter(Boolean))];
    if(!uniq.length) return {dest:'',route:null};
    let best=null;
    uniq.forEach(dest=>{
      const route=shortestRoute((typeof G!=='undefined'&&G.currentMap)||'',dest);
      const score=route ? route.length : 9999;
      if(!best || score<best.score) best={dest,route,score};
    });
    return best || {dest:uniq[0],route:null};
  }

  // 원작 맵 키(prt_fild08)는 화면 이름(프론테라 필드 08)으로 보여 준다
  function labelOf(n){ return (n==='…' || typeof mapLabel!=='function') ? n : mapLabel(n); }
  function routeText(best){
    if(!best || !best.dest) return '';
    if(best.route && best.route.length===1) return `현재 위치 · ${labelOf(best.dest)}`;
    if(best.route && best.route.length>1){
      const hops=best.route.length-1;
      let path=best.route;
      if(path.length>5) path=[path[0],path[1],'…',path[path.length-2],path[path.length-1]];
      return `${path.map(labelOf).join(' → ')} · ${hops}회 이동`;
    }
    return labelOf(best.dest);
  }

  function dropSources(item){
    if(!item || typeof DB==='undefined' || !DB.monsters) return [];
    const out=[];
    Object.keys(DB.monsters).forEach(id=>{
      const m=DB.monsters[id];
      if(!m || !m.drops || m.drops[item]==null) return;
      out.push({monster:m.name,rate:Number(m.drops[item])||0,maps:monsterMaps(m.name)});
    });
    out.sort((a,b)=>b.rate-a.rate);
    return out;
  }

  window.itemDropSources=dropSources;
  window.nearestMap=maps=>bestDestination(maps).dest;

  function shopSources(item){
    if(!item || typeof DB==='undefined' || !DB.npcs) return [];
    const out=[];
    Object.keys(DB.npcs).forEach(name=>{
      const n=DB.npcs[name];
      if(!n) return;
      // [길드·상점 분리 v0.1] 인라인 sells뿐 아니라 shopId(db-shops.json 참조)도 확인한다.
      const sells = Array.isArray(n.sells) ? n.sells : (n.shopId && DB.shops && DB.shops[n.shopId]) || [];
      if(sells.includes(item)) out.push({npc:name,map:n.map||''});
    });
    return out;
  }

  function npcWithMap(npc,map){
    if(!map) return npc;
    return npc.includes(`(${map})`) ? npc : `${npc}(${map})`;
  }

  function itemSourceInfo(item){
    const shops=shopSources(item);
    const drops=dropSources(item);
    let text=[];
    let maps=[];
    if(shops.length){
      const s=shops.slice(0,2).map(x=>npcWithMap(x.npc,x.map));
      text.push(`상점 ${s.join(', ')}`);
      maps.push(...shops.map(x=>x.map));
    }
    if(drops.length){
      const d=drops.slice(0,2).map(x=>`${x.monster} ${x.rate}%${x.maps[0]?`(${x.maps[0]})`:''}`);
      text.push(`드롭 ${d.join(', ')}`);
      drops.forEach(x=>maps.push(...x.maps));
    }
    return {text:text.join(' · '),maps:[...new Set(maps.filter(Boolean))]};
  }

  function firstNarrative(q, step){
    const pools=[];
    if(step){
      if(Array.isArray(step.dialog_start)) pools.push(step.dialog_start);
      if(Array.isArray(step.dialog)) pools.push(step.dialog);
    }
    if(q && Array.isArray(q.dialog)) pools.push(q.dialog);
    for(const arr of pools){
      const node=arr.find(x=>x && x.text);
      if(node){
        const t=String(node.text).replace(/<[^>]+>/g,' ').replace(/\s+/g,' ').trim();
        return t.length>110 ? t.slice(0,109)+'…' : t;
      }
    }
    return '';
  }

  function rewardText(q){
    if(!q) return '';
    const r=q.reward||{};
    const parts=[];
    if(r.exp) parts.push(`Base EXP ${fmt(r.exp)}`);
    if(r.jexp) parts.push(`Job EXP ${fmt(r.jexp)}`);
    if(r.zeny) parts.push(`${fmt(r.zeny)} z`);
    if(r.job) parts.push(`전직: ${r.job}`);
    if(r.items && typeof r.items==='object'){
      Object.keys(r.items).forEach(k=>{ if(r.items[k]) parts.push(`${k} ×${r.items[k]}`); });
    }
    if(q.unlock) parts.push(`해금: ${q.unlock}`);
    return parts.join(' · ') || '표시 보상 없음';
  }

  function requirementText(q,isJob){
    const p=[];
    if(isJob){
      if(q.reqJob) p.push(q.reqJob);
      if(q.reqJobLv) p.push(`Job Lv.${q.reqJobLv}`);
      if(q.reqRebirth) p.push('전승 필요');
    }else{
      if(q.reqLv) p.push(`Base Lv.${q.reqLv}`);
      if(q.repeatable) p.push('반복 가능');
    }
    return p.join(' · ');
  }

  function objectiveInfo(q,state,qs,step){
    if(state==='available'){
      const npc=(step&&step.npc)||q.npc;
      return {label:`${npc}에게 퀘스트 수락`,maps:[npcMap(npc)].filter(Boolean),source:''};
    }
    if(state==='completable'){
      const npc=q.npc || (step&&step.npc);
      return {label:`${npc}에게 완료 보고`,maps:[npcMap(npc)].filter(Boolean),source:''};
    }
    const src=step||q;
    const type=src.type;
    if(type==='kill'){
      return {label:`${src.target} ${src.count}마리 처치`,maps:monsterMaps(src.target),source:''};
    }
    if(type==='gather'){
      const s=itemSourceInfo(src.target);
      return {label:`${src.target} ${src.count}개 수집`,maps:s.maps,source:s.text};
    }
    if(type==='gather_multi' && Array.isArray(src.targets)){
      const maps=[]; const detail=[];
      src.targets.forEach(t=>{
        if(t.questSource){
          if(t.questSource.map) maps.push(t.questSource.map);
          detail.push(`${t.item} ×${t.count} — ${t.questSource.label || '현장 조사'}${t.questSource.map?`(${t.questSource.map})`:''}`);
          return;
        }
        const s=itemSourceInfo(t.item); maps.push(...s.maps);
        detail.push(`${t.item} ×${t.count}${s.text?` — ${s.text}`:' — 획득처 정보 없음'}`);
      });
      return {label:src.targets.map(t=>`${t.item} ×${t.count}`).join(', ')+' 수집',maps:[...new Set(maps)],source:detail.join('<br>')};
    }
    if(type==='interact'){
      const npc=src.target_npc || src.npc || q.npc;
      return {label:`${npc}에게 말 걸기`,maps:[npcMap(npc)].filter(Boolean),source:''};
    }
    if(type==='quiz'){
      const npc=src.npc || q.npc;
      return {label:`${npc}의 시험에 응하기`,maps:[npcMap(npc)].filter(Boolean),source:''};
    }
    const npc=src.npc || q.npc;
    return {label:`${npc}와 대화`,maps:[npcMap(npc)].filter(Boolean),source:''};
  }

  function progressCount(src,qs,isJob){
    if(isJob) return Number(qs && qs.stepData && qs.stepData.count)||0;
    if(src.type==='gather' && typeof G!=='undefined' && G.player && G.player.inventory) return Number(G.player.inventory[src.target])||0;
    return Number(qs && qs.count)||0;
  }

  function progressShort(src,qs,isJob){
    if(src.type==='kill' || src.type==='gather'){
      const total=Number(src.count)||0;
      return total ? `${Math.min(progressCount(src,qs,isJob),total)} / ${total}` : '';
    }
    if(src.type==='gather_multi' && Array.isArray(src.targets)){
      const inv=(G.player&&G.player.inventory)||{};
      return `${src.targets.filter(t=>(Number(inv[t.item])||0)>=(Number(t.count)||0)).length} / ${src.targets.length}종`;
    }
    return '';
  }

  function progressHtml(src,state,qs,isJob){
    if(state!=='active' || !src) return '';
    if(src.type==='kill' || src.type==='gather'){
      const cur=progressCount(src,qs,isJob);
      const total=Number(src.count)||0;
      const pct=total?Math.min(100,Math.floor(cur/total*100)):0;
      return `<div class="qg-progress"><div><span>진행</span><b>${Math.min(cur,total||cur)} / ${total}</b></div><div class="qg-bar"><i style="width:${pct}%"></i></div></div>`;
    }
    if(src.type==='gather_multi' && Array.isArray(src.targets)){
      const inv=(typeof G!=='undefined'&&G.player&&G.player.inventory)||{};
      return `<div class="qg-multi">${src.targets.map(t=>{
        const cur=Math.min(Number(inv[t.item])||0,Number(t.count)||0);
        return `<span>${esc(t.item)} <b>${cur}/${t.count}</b></span>`;
      }).join('')}</div>`;
    }
    return '';
  }

  function questSourceActions(q,state,qid){
    if(state!=='active' || !qid || !Array.isArray(q.targets) || typeof G==='undefined' || !G.player) return '';
    const inv=G.player.inventory||{};
    return q.targets.filter(t=>t.questSource && t.questSource.map===G.currentMap && (Number(inv[t.item])||0)<Number(t.count||0)).map(t=>
      `<button class="m-btn ok" style="margin:6px 4px 0 68px;padding:4px 8px;font-size:11px;" onclick="questGuideClaim('${qid}','${t.item}')">🔎 ${esc(t.questSource.label||'조사')}</button>`
    ).join('');
  }

  window.questGuideClaim=function(qid,item){
    const p=G.player, q=(typeof TUTORIAL_QUESTS!=='undefined'&&TUTORIAL_QUESTS[qid]), qs=p&&p.quests&&p.quests[qid];
    if(!p || !q || !qs || qs.state!=='active' || !Array.isArray(q.targets)) return;
    const t=q.targets.find(x=>x.item===item && x.questSource);
    if(!t || t.questSource.map!==G.currentMap){ log('📋 조사할 장소가 아닙니다.','warning'); return; }
    const have=Number(p.inventory[item])||0;
    if(have>=Number(t.count||0)) return;
    p.inventory[item]=have+1;
    log(`🔎 [퀘스트] ${t.questSource.label||'현장 조사'} — ${item} 획득`,'quest');
    if(q.targets.every(x=>(Number(p.inventory[x.item])||0)>=Number(x.count||0))){
      qs.state='completable';
      log(`✅ [퀘스트] ${q.title} — 재료 완비! ${q.npc}에게 보고하세요.`,'quest');
      notify('퀘스트 완료 조건 달성!','gold');
    }
    if(typeof saveLocal==='function') saveLocal();
    updateUI(); showQuestModal();
  };

  function reportInfo(q,state,step){
    if(state==='done' || state==='available') return '';
    if(state==='active' && typeof isTutorialAutoStep==='function' && isTutorialAutoStep(q)) return '보고 필요 없음 · 조건을 채우면 그 자리에서 완료';
    const npc=q.npc || (step&&step.npc);
    if(!npc) return '';
    const map=npcMap(npc);
    return `${npc}${map?` · ${map}`:''}`;
  }

  function humanStepLabel(step,index,total){
    if(!step) return '';
    let label=step.desc||'';
    if(!label){
      if(step.type==='dialog') label='시험 수락';
      else if(step.type==='quiz') label='문답 시험';
      else if(step.type==='reward') label='전직 완료 보고';
      else if(step.type==='kill') label=`${step.target||'대상'} 처치`;
      else if(step.type==='gather') label=`${step.target||'재료'} 수집`;
      else label='현재 단계 진행';
    }
    return `${Math.min(index+1,total)}/${total} · ${label}`;
  }

  function card(q,state,qs,opt){
    opt=opt||{};
    const step=opt.step||null;
    const isJob=!!opt.isJob;
    const src=step||q;
    const obj=objectiveInfo(q,state,qs,step);
    const req=requirementText(q,isJob);
    const narrative=firstNarrative(q,step);
    const best=bestDestination(obj.maps);
    const route=routeText(best);
    const here=(typeof G!=='undefined'&&G.currentMap)||'';
    const mapBtn=(best.dest && best.dest!==here)
      ? ` <button class="qg-map" data-dest="${esc(best.dest)}" onclick="questGuideOpenMap(this.dataset.dest)">🗺 경로</button>` : '';
    if(!firstActiveDest && best.dest && (state==='active'||state==='completable')) firstActiveDest=best.dest;
    const report=reportInfo(q,state,step);
    const rew=rewardText(q);
    const progress=progressHtml(src,state,qs,isJob);
    const sourceActions=questSourceActions(q,state,opt.qid||'');
    const stateMeta={
      available:['수락 가능','qg-avail'], active:[isJob?'전직 진행중':'진행중','qg-active'],
      completable:['보고 가능','qg-ready'], done:[isJob?'전직 완료':'완료','qg-done']
    }[state] || [state,'qg-active'];

    let extra='';
    if(q.next && typeof TUTORIAL_QUESTS!=='undefined' && TUTORIAL_QUESTS[q.next]) extra=`<div class="qg-row"><span>연계</span><b>${esc(TUTORIAL_QUESTS[q.next].title)}</b></div>`;
    if(opt.stepLabel) extra+=`<div class="qg-row"><span>단계</span><b>${esc(opt.stepLabel)}</b></div>`;

    // 접힌 줄 오른쪽: 수락 전은 받을 곳, 진행 중은 진행 수, 나머지는 상태
    const key=(isJob?'job:':'')+(opt.qid||q.title);
    const open=!!(G.questCardOpen&&G.questCardOpen[key]);
    const tag=state==='available' ? (best.dest ? (best.dest===here?'현재 위치':labelOf(best.dest)) : stateMeta[0])
      : (state==='active' && progressShort(src,qs,isJob)) || stateMeta[0];
    return `<div class="qg-card ${stateMeta[1]}${open?' open':''}">
      <button type="button" class="qg-head" data-key="${esc(key)}" aria-expanded="${open}" onclick="questGuideToggle(this)"><span class="qg-title">${esc(q.title)}</span><em>${esc(tag)}</em><i class="qg-arrow" aria-hidden="true"></i></button>
      <div class="qg-body">
      ${req?`<div class="qg-req">${esc(req)}</div>`:''}
      ${narrative?`<div class="qg-story">${esc(narrative)}</div>`:''}
      <div class="qg-row qg-now"><span>지금 할 일</span><b>${esc(obj.label)}</b></div>
      ${route?`<div class="qg-row"><span>어디서</span><b>${esc(route)}${mapBtn}</b></div>`:''}
      ${obj.source?`<div class="qg-source"><span>획득처</span><div>${obj.source}</div></div>`:''}
      ${progress}
      ${sourceActions}
      ${report?`<div class="qg-row"><span>보고</span><b>${esc(report)}</b></div>`:''}
      <div class="qg-row"><span>보상</span><b>${esc(rew)}</b></div>
      ${extra}
      </div>
    </div>`;
  }

  // 다시 그리지 않고 그 카드만 여닫는다 (스크롤 위치 유지). 상태는 창을 닫았다 열어도 접속 중에는 남는다.
  window.questGuideToggle=function(btn){
    const open=btn.parentElement.classList.toggle('open');
    btn.setAttribute('aria-expanded',String(open));
    (G.questCardOpen||(G.questCardOpen={}))[btn.dataset.key]=open;
  };

  function ensureStyle(){
    if(document.getElementById('quest-guide-v1-style')) return;
    const s=document.createElement('style');
    s.id='quest-guide-v1-style';
    s.textContent=`
      .qg-wrap{display:flex;flex-direction:column;gap:6px;max-height:68vh;overflow-y:auto;padding-right:3px}
      .qg-card{border:1px solid var(--border);border-left:4px solid var(--blue-light);border-radius:6px;background:var(--bg-dark);flex:0 0 auto}
      .qg-card.qg-avail{border-left-color:#e67e22}.qg-card.qg-ready{border-left-color:var(--green)}.qg-card.qg-done{border-left-color:#93a1aa;opacity:.72}
      .qg-head{display:flex;gap:8px;align-items:center;width:100%;min-height:44px;padding:4px 10px;background:none;border:none;font-family:inherit;text-align:left;cursor:pointer;color:var(--text)}.qg-title{flex:1;min-width:0;font-size:14px;font-weight:700;line-height:1.35;color:var(--gold-light);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.qg-card.open .qg-title{white-space:normal}
      .qg-arrow::before{content:'▾';font-style:normal;font-size:13px;color:var(--text-dim)}.qg-card.open .qg-arrow::before{content:'▴'}.qg-body{display:none;padding:0 11px 10px}.qg-card.open .qg-body{display:block}
      .qg-head em{font-style:normal;font-size:11px;line-height:18px;padding:0 7px;border-radius:9px;background:var(--bg-panel);white-space:nowrap}.qg-req{font-size:12px;color:var(--text-dim);margin-bottom:4px}
      .qg-story{font-size:12px;line-height:1.55;color:var(--text-dim);padding:6px 7px;margin-bottom:6px;background:rgba(0,0,0,.025);border-radius:4px}
      .qg-row{display:grid;grid-template-columns:62px minmax(0,1fr);gap:6px;align-items:start;font-size:13px;line-height:1.5;margin-top:3px}.qg-row>span,.qg-source>span{color:var(--text-dim)}.qg-row>b{font-weight:600;color:var(--text);overflow-wrap:anywhere}.qg-now>b{color:var(--gold-light)}
      .qg-source{display:grid;grid-template-columns:62px minmax(0,1fr);gap:6px;font-size:13px;line-height:1.5;margin-top:3px}.qg-source>div{color:var(--text);overflow-wrap:anywhere}
      .qg-progress{margin:7px 0 2px 68px}.qg-progress>div:first-child{display:flex;justify-content:space-between;font-size:11px;color:var(--text-dim)}.qg-bar{height:5px;background:#e0e8ed;border-radius:3px;overflow:hidden;margin-top:2px}.qg-bar i{display:block;height:100%;background:linear-gradient(90deg,var(--blue-light),var(--gold))}
      .qg-multi{margin:6px 0 2px 68px;display:flex;flex-wrap:wrap;gap:4px}.qg-multi span{font-size:11px;border:1px solid var(--border);border-radius:9px;padding:1px 6px;background:var(--bg-panel)}
      .qg-map{margin-left:6px;font-size:12px;min-height:30px;padding:1px 10px;border:1px solid var(--border);border-radius:9px;background:var(--bg-panel);color:var(--text);cursor:pointer;white-space:nowrap}
      .qg-section{display:flex;align-items:center;gap:6px;margin-top:6px;cursor:pointer;user-select:none;min-height:32px;font-size:12px;color:var(--text-dim);font-weight:700}.qg-empty{text-align:center;padding:28px;color:var(--text-dim);font-size:11px;line-height:1.7}
      @media(max-width:700px){.qg-wrap{max-height:72vh}.qg-row,.qg-source{grid-template-columns:62px minmax(0,1fr)}.qg-progress,.qg-multi{margin-left:68px}}
    `;
    document.head.appendChild(s);
  }

  // 퀘스트 카드의 「🗺 경로」와 아래 「지도 열기」: 목적지를 넘겨 세계지도에서 경로를 강조한다 (자동 이동 없음).
  window.questGuideOpenMap=function(dest){
    if(typeof closeModal==='function') closeModal();
    setTimeout(()=>{
      if(typeof showWorldMapModal==='function') showWorldMapModal(dest||'');
      else if(typeof showMapModal==='function') showMapModal();
    },0);
  };

  showQuestModal=function(){
    const p=(typeof G!=='undefined')?G.player:null; if(!p) return;
    ensureStyle();
    firstActiveDest='';
    if(!p.quests) p.quests={};
    let active='', available='', done='';
    let ac=0,av=0,dn=0;

    if(typeof TUTORIAL_QUESTS!=='undefined'){
      Object.keys(TUTORIAL_QUESTS).forEach(id=>{
        const q=TUTORIAL_QUESTS[id], qs=p.quests[id];
        if(!q||!qs) return;
        const state=qs.state;
        if(state==='done'){ done+=card(q,state,qs,{qid:id}); dn++; }
        else if(state==='available'){ available+=card(q,state,qs,{qid:id}); av++; }
        else { active+=card(q,state,qs,{qid:id}); ac++; }
      });
    }

    if(p.jobQuests && typeof getJobQuest==='function'){
      Object.keys(p.jobQuests).forEach(qid=>{
        const jq=p.jobQuests[qid], q=getJobQuest(qid);
        if(!q||!jq||jq.state==='failed') return;
        const state=jq.state;
        const step=q.steps && q.steps[jq.step];
        const label=step ? humanStepLabel(step,jq.step||0,q.steps.length) : '';
        const html=card(q,state,jq,{isJob:true,qid,step,stepLabel:label});
        if(state==='done'){done+=html;dn++;}
        else if(state==='available'){available+=html;av++;}
        else {active+=html;ac++;}
      });
    }

    let h='<div class="qg-wrap">';
    if(!ac&&!av&&!dn){
      h+='<div class="qg-empty">현재 기록된 퀘스트가 없습니다.<br>마을의 NPC와 대화하거나 새로운 지역을 탐색해 보세요.</div>';
    }else{
      if(ac) h+=active;
      if(av){
        const open=(G.questAvailOpen!==false);
        h+=`<div class="qg-section" onclick="G.questAvailOpen=!${open};showQuestModal()">수락 가능한 퀘스트 ${av}개 · ${open?'▲ 접기':'▼ 펼치기'}</div>`;
        if(open) h+=available;
      }
      if(dn){
        const open=!!G.questDoneOpen;
        h+=`<div class="qg-section" onclick="G.questDoneOpen=!${open};showQuestModal()">완료된 퀘스트 ${dn}개 · ${open?'▲ 접기':'▼ 펼치기'}</div>`;
        if(open) h+=done;
      }
    }
    h+='</div>';
    const mapDest=firstActiveDest;
    openModal('📋 퀘스트 안내',h,[{label:'지도 열기',action:()=>{setTimeout(()=>{if(typeof showWorldMapModal==='function')showWorldMapModal(mapDest);else if(typeof showMapModal==='function')showMapModal();},0);}},{label:'닫기',action:()=>{}}]);
  };
})();
