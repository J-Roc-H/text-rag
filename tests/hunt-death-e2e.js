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
 await page.click('.char-slot');await page.click('#stage-go');await page.fill('#nn','전투시험');
 await page.click('#modal-actions .ok');await page.waitForSelector('#app');
 const results=await page.evaluate(()=>{
  closeModal();
  const p=G.player, random=Math.random;
  const now=Date.now();

  Math.random=()=>0.5;
  function setup(job,names,statusEffects={},extra={}){
   Object.assign(G,{autoHunt:false,cooldowns:{},combatWorld:null,combatRecord:null,skillTiers:null,pendingManualOverride:null});
   Object.assign(p,{job,baseLv:30,jobLv:21,agi:20,dex:30,vit:12,str:6,int:6,luk:6,
    equip:{},inventory:{},skills:Object.fromEntries(names.map(n=>[n,1])),statusEffects,
    hotbar:Object.fromEntries(names.map((name,i)=>['qwe'[i],{type:'skill',name}])),
    options:{huntStyle:'immediate',hpPotPct:0,spPotPct:0}});
   G.battles=[createCombatMonster('1',DB.monsters['1'],{hp:90000,currentHp:90000,maxHp:90000,distance:1,statusEffects:{},atkDelay:9000,inflict:[],...extra})];
   const s=calcStats();p.hp=p.maxHp=s.maxHp;p.sp=60;p.lastSpRegenTime=now;
  }
  const map='prt_fild08';
  p.savedMap='프론테라';
  const r={};
  function lethal(effects={}){
   setup('프리스트',[],{freeze:{turns:5,max:5},...effects},{provoked:true,atk:9999,hit:500,atkDelay:500});
   p.hp=12;G.currentMap=map;G.autoHunt=true;
  }
  const timeout=window.setTimeout;
  let revive;
  window.setTimeout=(fn,ms,...args)=>ms===2000?(revive=fn):timeout(fn,ms,...args);
  function die(){
   processTurn();clearTimeout(G.huntTimer);
   updateActionStatus();
  }
  function rest(){
   revive();clearTimeout(G.huntTimer);
  }
  p.baseExp=2;
  const rez=DB.skills['리저렉션'];
  r.hp=[];
  for(let lv=1;lv<=4;lv++){
   lethal();rez.effect(p,calcStats(),null,lv);die();
   r.hp.push([p.hp,p.maxHp,G.currentMap,p.baseExp]);
  }
  lethal({'redemptio':{turns:5}});die();
  r.survive=[p.hp,p.baseExp,G.currentMap,!!G.huntRest];
  $('game-log').replaceChildren();logResetState();
  lethal();die();
  r.first=[$('action-status').innerText,p.baseExp,G.autoHunt];
  rest();r.back=[G.currentMap,p.hp===p.maxHp];
  p.totalKills=(p.totalKills||0)+1;
  lethal();die();r.reset=G.autoHunt;rest();
  lethal();die();r.stopped=[G.autoHunt,$('action-status').innerText];rest();
  updateActionStatus();
  r.after=$('action-status').innerText;
  r.home=[isSafeMap(G.currentMap),p.hp===p.maxHp,p.sp===p.maxSp];
  lethal();p.baseExp=10;
  const s1={kills:0,deaths:0,items:{},exp:0,jexp:0,zeny:0};
  runHeadlessTicks(1,1000,s1,map);
  r.away1=[s1.deaths,s1.expLoss,G.currentMap,G.autoHunt];
  lethal();
  const s2={kills:0,deaths:0,items:{},exp:0,jexp:0,zeny:0};
  runHeadlessTicks(100,1000,s2,map);
  r.away2=[s2.deaths,s2.huntStopped,s2.deathStop,G.autoHunt,isSafeMap(G.currentMap),s2.ticksRun];
  r.awayText=awaySummaryLines(s2,true).join(' ');
  r.loss=[1,99,30].map(baseLv=>applyDeathLoss({...p,baseLv,baseExp:2}));
  r.cost=[rez.spCost,rez.itemCost['블루 젬스톤']];
  $('notif-area').replaceChildren();logJumpToBottom();
  window.setTimeout=timeout;
  Math.random=random;
  updateUI();
  return r;
 });
 console.log(results);
 for(const [i,[hp,max,map,exp]] of results.hp.entries()){
  assert.equal(hp,Math.max(1,Math.floor(max*([.1,.3,.5,.8][i]))));
  assert.equal(map,'prt_fild08');assert.equal(exp,2);
 }
 assert.deepEqual(results.survive,[1,2,'prt_fild08',false]);
 assert.match(results.after,/자동사냥 중지/);
 assert.match(results.first[0],/초 뒤 .* 복귀/);
 assert.deepEqual(results.first.slice(1),[0,true]);
 assert.deepEqual(results.back,['prt_fild08',true]);
 assert.equal(results.reset,true);assert.equal(results.stopped[0],false);
 assert.match(results.stopped[1],/연속 사망/);
 assert.deepEqual(results.home,[true,true,true]);
 assert.deepEqual(results.away1,[1,10,'prt_fild08',true]);
 assert.deepEqual(results.away2,[1,true,true,false,true,1]);
 assert.match(results.awayText,/자동사냥을 멈췄습니다/);
 assert.deepEqual(results.loss,[0,0,2]);
 assert.deepEqual(results.cost,[60,1]);
 if(process.env.DEATH_SCREEN){
  await page.locator('.death-note').last().evaluate(el=>Promise.all(el.getAnimations().map(a=>a.finished)));
  await page.screenshot({path:process.env.DEATH_SCREEN});
 }
 assert.deepEqual(errors,[]);
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
