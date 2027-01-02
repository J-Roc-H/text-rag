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
  function setup(id,d,select){
   Object.assign(G,{autoHunt:true,combatWorld:null,combatRecord:null,skillTiers:null,cooldowns:{},pendingManualOverride:null});
   const base=DB.monsters[id];
   const m=createCombatMonster(id,base,{currentHp:90000,hp:90000,maxHp:90000,range:1,distance:d,provoked:true,atkDelay:500,hit:999,atk:10,statusEffects:{},inflict:base.inflict.filter(select).map(e=>({...e,rate:100}))});
   G.battles=[m];ensureCombatRecord();ensureCombatWorld();return m;
  }
  setLogFilter('lf-battle',document.querySelector('[data-lf="lf-battle"]'));
  $('game-log').replaceChildren();
  let m=setup('18',1,e=>e.warp);
  const map=G.currentMap;
  const gains=()=>JSON.stringify([p.totalKills,p.exp,p.zeny,p.inventory]);
  const start=gains();
  step();const above=G.battles.includes(m);
  m.currentHp=26000;step();
  const below=!G.battles.length&&p.combatRecords.at(-1).endReason==='monster_teleport'&&map===G.currentMap&&start===gains();
  m=setup('186',16,e=>e.warp);
  const bystander=createCombatMonster('1',DB.monsters['1'],{distance:18,currentHp:99000,inflict:[],statusEffects:{}});
  const follower=createCombatMonster('1',DB.monsters['1'],{isSlave:true,masterId:m.entityId,currentHp:99000,distance:1,inflict:[],statusEffects:{}});
  G.battles.push(follower,bystander);ensureCombatWorld();
  G.combatWorld.wallHit=new Set([m]);m.focused=true;step();
  const left=G.battles.length===1&&G.battles[0]===bystander&&!G.combatWorld.entities[m.entityId]&&start===gains();
  const denied=['283','431'].map(id=>{
    const x=setup(id,8,e=>e.warp);
    const act={hit:new Map([[x,1]])};
    const ai={canMove:true};
    const ordinary=mobTrappedHit(x,ai,act);
    x.aiState=id==='431'?'engaged':'chase';x.statusEffects.iceWall=8;
    const once=mobTrappedHit(x,ai,act);x.aiState='chase';
    const twice=mobTrappedHit(x,ai,act);
    return !ordinary&&!once&&twice&&rollMobInflict(x,!x._trappedFromAttack,()=>0,{events:['rude']})?.warp;
  });
  m=setup('171',1,e=>e.se==='orcish');
  const originalFace=$('char-emoji').textContent,job=p.job,name=p.name;
  step();
  const checkFace=()=>[$('char-emoji').textContent,$('eq-doll-fig').textContent,getComputedStyle($('char-name'),'::before').content];
  const face=checkFace(),secs=p.statusEffects.orcish?.turns;
  const same=p.job===job&&p.name===name&&calcStats().maxHp===s.maxHp;
  G.autoHunt=false;Math.random=orig;updateUI();logJumpToBottom();
  return {above,below,left,denied,originalFace,face,secs,same,log:logText()};
 });
 console.log(r);
 assert.ok(r.above&&r.below&&r.left);
 assert.deepEqual(r.denied,[true,true]);
 assert.ok(r.same&&r.secs===1200);
 assert.equal(await page.locator('[data-effect="orcish"] .buff-turns').textContent(),'20분');
 assert.deepEqual(r.face.slice(0,2),['👹','👹']);assert.match(r.face[2],/👹/);
 assert.match(r.log,/크리미의 텔레포테이션.*처치 보상 없음/);
 assert.match(r.log,/화이어 월에 맞아/);
 assert.match(r.log,/리버스 오키쉬.*20분/);
 if(process.env.LOG_PROOF){await page.waitForSelector('.notif',{state:'detached'});await page.screenshot({path:process.env.LOG_PROOF+'/mob-warp.png'})}
 const restored=await page.evaluate(()=>{
  const p=G.player;
  tickPlayerBad(p,DB,log,true,Math.random,p._badAt+1200000);updateUI();
  return [$('char-emoji').textContent,$('eq-doll-fig').textContent,$('char-name').classList.contains('orc-face')];
 });
 assert.deepEqual(restored,[r.originalFace,r.originalFace,false]);
 const sim=await page.evaluate(()=>{
   const orig=Math.random;
   Math.random=()=>0.01;
   DB.monsters['204']={...DB.monsters['204'],hp:999999,atkDelay:300,range:18};
   showCombatSim();
   $('cs-mon-sel').add(new Option('안토니오','204',true,true));
   $('cs-sim-n').value=50;window._runCombatSim();
   Math.random=orig;
   const r=window._csResult;
   return [r.kills,r.deaths,r.escapes];
 });
 assert.deepEqual(sim,[0,0,50]);
 assert.deepEqual(errors,[]);
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
