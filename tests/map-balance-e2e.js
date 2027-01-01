'use strict';
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH});
 try{
 const page=await browser.newPage({viewport:{width:390,height:844}});
 page.setDefaultTimeout(5000);
 const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.route('https://**/*',r=>r.abort());
 await page.goto(require('node:url').pathToFileURL(require('node:path').resolve(__dirname,'../index.html')).href);
 await page.click('.char-slot');await page.click('#stage-go');await page.fill('#nn','직업시험');
 await page.click('#modal-actions .ok');await page.waitForSelector('#app');
 const requested=process.argv.slice(2);
 const extra=requested.filter(x=>x.startsWith('--map=')).map(x=>x.slice(6));
 const picksOnly=requested.includes('--picks');
 const jobsToRun=requested.filter(x=>!x.startsWith('--'));
 const data=await page.evaluate(({jobsToRun,extra,picksOnly})=>{
  closeModal();
  // 가방의 획득 순서 감시 Proxy는 저장 슬롯과 같은 방식으로 복제한다.
  const seedPlayer=JSON.parse(JSON.stringify(G.player));
  const jobs=[
   ['소드맨','블레이드',[30,6,20,6,12,6],{'한손검 수련':10,'배쉬':10},'배쉬'],
   ['마법사','스태프',[6,6,12,30,20,6],{'SP 회복력 향상':10,'화이어 볼트':10},'화이어 볼트'],
   ['궁수','그레이트보우',[6,20,12,6,30,6],{'올빼미의 눈':10,'더블 스트레이핑':10},'더블 스트레이핑'],
   ['복사','스매셔',[20,6,12,30,6,6],{'디바인 프로텍션':5,'데몬 베인':5,'힐':10},'힐'],
   ['도둑','망고슈',[20,30,6,6,12,6],{'더블 어택':10,'인베넘':10},'인베넘'],
   ['상인','액스',[30,6,20,6,12,6],{'소지량 증가':10,'매머나이트':10},'매머나이트']
  ];
  const baseLv=33,trials=10;
  const control=['pay_dun00','prt_maze01','mjolnir_08'];
  const armor={갑옷:'맨틀',걸칠것:'머플러',신발:'슈즈',투구_상단:'햇'};
  function inBand(id){
   const range=String(getMap(id).level).match(/^(\d+)(?:~(\d+))?$/);
   return !!range&&baseLv>=+range[1]&&baseLv<=+(range[2]||range[1]);
  }
  function reset(profile,map){
   G.player=structuredClone(profile);
   Object.assign(G,{currentMap:map,autoHunt:true,battles:[],combatWorld:null,combatRecord:null,
    cooldowns:{},itemCooldowns:{},skillTiers:null,pendingManualOverride:null,_battleWasActive:false,
    _zoneMap:null,huntRest:null,huntStopHome:null,curWave:null,lastWave:null,combatTick:0,pendingBossEncounter:null});
   const s=calcStats(),p=G.player;
   p.hp=p.maxHp=s.maxHp;p.sp=p.maxSp=s.maxSp;
   if(p.weaponType==='맨손'||s.weightNoAutoSkill)throw Error(p.job);
   return s;
  }
  const rows=[],random=Math.random;
  for(const [job,weapon,stats,skills,active] of jobs){
   if(jobsToRun.length&&!jobsToRun.includes(job))continue;
   const [str,agi,vit,int,dex,luk]=stats;
   const profile={...seedPlayer,job,baseLv,jobLv:21,str,agi,vit,int,dex,luk,skills,equip:{무기:weapon,...armor},
    options:{huntStyle:'immediate',hpPotPct:50,spPotPct:0,healHpPct:60},
    inventory:{주홍포션:30,...(job==='궁수'?{화살:300}:{})},zeny:10000,
    hotbar:{q:{type:'skill',name:active}},statusEffects:{},totalKills:0};
   for(const name of Object.values(profile.equip)){
    if(!DB.items[name]||resolveEquipSlot(profile,DB.items[name]).blocked)throw Error(job+' '+name);
   }
   const statsAtHome=reset(profile,mapKey('프론테라'));
   const picks=companionBestHunt(statsAtHome,G.player);
   const best=picks.best?.map;
   const targets=['stable','growth','challenge'].filter(k=>picks[k]);
   if(picksOnly&&new Set(targets.map(k=>picks[k].map)).size!==targets.length)throw Error('중복 추천');
   const reachable=companionReachable(G.player);
   const band=Object.keys(DB.maps).filter(id=>inBand(id)&&companionMapMonsters(id).length&&!companionGatherSpot(id));
   const maps=new Set((picksOnly?targets.map(k=>picks[k].map):extra.length?extra:[...band,...control,...(best?[best]:[])]).map(mapKey));
   for(const map of maps){
    const s=reset(profile,map);
    const report=companionJudgeMap(s,map);
    if(!report)throw Error('출현표 '+map);
    const row={map,name:mapLabel(map),range:getMap(map).level,job,band:+inBand(map),
     walk:+(reachable[map]!=null),best:+(map===mapKey(best)),warn:+huntMapHint(report,s).includes('⚠'),
     ok:Math.round(report.ok*100),kills:0,exp:0,zeny:0,cost:0,pots:0,arrows:0,deaths:0,deadRuns:0,stop:0,empty:0};
    if(picksOnly){
     row.pick=targets.find(k=>mapKey(picks[k].map)===map);
     row.rate=picks[row.pick].a.rate;
     if(!row.walk||row.pick==='stable'&&row.warn||row.pick==='challenge'&&!row.warn)throw Error(job+' '+map);
    }
    const ms=Math.max(200,s.aspdDelay);
    for(let trial=1;trial<=trials;trial++){
     let seed=trial*10007;
     Math.random=()=>((seed=Math.imul(1664525,seed)+1013904223>>>0)/4294967296);
     try{
      reset(profile,map);
      const p=G.player,summary={kills:0,exp:0,jexp:0,zeny:0,items:{},deaths:0};
      runHeadlessTicks(Math.floor(180000/ms),ms,summary,map);
      if(summary.timeCapped||summary.huntStopped&&!summary.deathStop)throw Error(map+' 중단');
      const used=offlineUsage(profile.inventory,p.inventory,summary.items);
      row.kills+=summary.kills;row.deaths+=summary.deaths;row.stop+=Number(!!summary.deathStop);
      row.deadRuns+=Number(summary.deaths>0);
      row.exp+=summary.exp-(summary.expLoss||0);row.zeny+=summary.zeny;
      row.pots+=used.주홍포션||0;row.arrows+=used.화살||0;
      row.cost+=profile.zeny+summary.zeny-p.zeny;
      row.empty+=Number(!p.inventory.주홍포션);
     }finally{Math.random=random}
    }
    rows.push(row);
   }
  }
  return {rows,trials};
 },{jobsToRun,extra,picksOnly});
 assert.deepEqual(errors,[]);
 const {rows,trials}=data;
 assert.equal(new Set(rows.map(r=>r.job)).size,jobsToRun.length||6);
 for(const r of rows){
  assert.ok(Object.values(r).filter(v=>typeof v==='number').every(Number.isFinite));
  assert.ok(r.stop<=r.deadRuns&&r.deadRuns<=trials&&r.deadRuns<=r.deaths);
  assert.ok(r.kills+r.deaths>0,r.map+' '+r.job);
 }
 console.log(Object.keys(rows[0]).join('|'));
 for(const row of rows)console.log(Object.values(row).join('|'));
 }finally{await browser.close()}
})();