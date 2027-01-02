'use strict';
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH});
 try{
 const page=await browser.newPage({viewport:{width:390,height:844}});
 page.setDefaultTimeout(30000);
 const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.route('https://**/*',r=>r.abort());
 await page.goto(require('node:url').pathToFileURL(require('node:path').resolve(__dirname,'../index.html')).href);
 await page.click('.char-slot');await page.click('#stage-go');await page.fill('#nn','시전시험');
 await page.click('#modal-actions .ok');await page.waitForSelector('#app');
 const r=await page.evaluate(()=>{
  closeModal();G.currentMap='prt_fild08';
  const p=G.player,orig=Math.random;
  Math.random=()=>0.1;
  Object.assign(p,{job:'검사',baseLv:85,jobLv:50,agi:40,dex:80,str:30,equip:{},inventory:{},skills:{},hotbar:{},statusEffects:{},options:{huntStyle:'immediate',hpPotPct:0,spPotPct:0}});
  const s=calcStats();p.hp=p.maxHp=s.maxHp;p.sp=p.maxSp=s.maxSp;
  const logText=()=>$('game-log').innerText;
  const step=()=>{processTurn();clearTimeout(G.huntTimer);updateUI()};
  setLogFilter('lf-battle',document.querySelector('[data-lf="lf-battle"]'));
  $('game-log').replaceChildren();
  const make=(id,hp=500)=>fieldMonster(id,DB.monsters[id],{currentHp:hp,maxHp:500,statusEffects:{},distance:9});
  const fresh=()=>Object.assign(G,{battles:[],autoHunt:true,combatWorld:null,combatRecord:null,skillTiers:null,cooldowns:{},pendingManualOverride:null});
  const original=G.currentMap;
  G.zoneIdx=0;
  const start=[p.hp,p.sp,p.zeny,p.totalKills];
  fresh();
  const m=make('18',273);
  m.inflict=m.inflict.filter(e=>e.field).map(e=>({...e,rate:100}));
  m._walkAt=5000;G.battles=[m];step();
  const ended=!G.battles.length&&p.combatRecords.at(-1).endReason==='monster_teleport';
  const after=[p.hp,p.sp,p.zeny,p.totalKills];
  G.currentMap='prt_fild01';const elsewhere=make('18').currentHp;
  G.currentMap=original;G.zoneIdx=1;const otherZone=make('18').currentHp;
  G.zoneIdx=0;const back=make('18'), next=make('18');
  const cooling=rollMobInflict(back,false,()=>0,{field:'idle'})===null;
  const ai={canMove:true,canCounterattack:true,passive:true,walkMs:180};
  fresh();
  const maya=make('197');
  Math.random=()=>0; // 첫 발견 시 배회 구간, 마야의 원본 발동 확률 사용
  G.battles=[maya];step();
  const walking=!G.battles.length;Math.random=()=>0.1;
  const ghost=make('91'),act={hit:new Map([[ghost,1]])};
  ghost.statusEffects.iceWall=5;ghost._fieldState='walk';
  const once=mobFieldAction(ghost,ai,act,log,()=>0);
  const twice=mobFieldAction(ghost,ai,act,log,()=>0);
  const warrior=make('186',99);warrior._walkAt=5000;
  const cast=mobFieldAction(warrior,ai,null,log,()=>0);
  warrior._clock=500;warrior.currentHp--;
  const cut=!mobFieldAction(warrior,ai,act,log,()=>0)&&!warrior._cast;
  warrior._clock=6000;warrior._walkAt=8000;
  mobFieldAction(warrior,ai,null,log,()=>0);
  warrior._clock+=1000;const done=mobFieldAction(warrior,ai,null,log,()=>0);
  G.autoHunt=false;Math.random=orig;updateUI();logJumpToBottom();
  return {ended,start,after,elsewhere,otherZone,back:back.currentHp,next:next.currentHp,cooling,walking,once,twice:twice?.field,cast,cut,done:done?.warp,log:logText()};
 });
 console.log(r);
 assert.ok(r.ended&&r.cooling&&r.walking);
 assert.deepEqual(r.start,r.after);
 assert.deepEqual([r.elsewhere,r.otherZone,r.back,r.next],[500,500,273,500]);
 assert.ok(!r.once&&r.twice==='walk'&&r.cast==='busy'&&r.cut&&r.done);
 assert.match(r.log,/재조우.*273/);assert.match(r.log,/배회 중/);
 assert.deepEqual(errors,[]);
 if(process.env.LOG_PROOF){await page.waitForSelector('.notif',{state:'detached'});await page.screenshot({path:process.env.LOG_PROOF+'/mob-field.png'})}
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
