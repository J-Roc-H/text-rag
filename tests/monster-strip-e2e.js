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
  const spore=setup('11',18,e=>e.releaseTarget);
  const def=calcStats().softDef;
  step();
  const lost=!spore.provoked&&!monsterAlert(spore,evaluateMonsterAi(spore))&&spore.aiState==='idle';
  const same=def===calcStats().softDef&&!p.statusEffects.provoked;
  spore.provoked=true;
  const back=monsterAlert(spore,evaluateMonsterAi(spore));
  const key='+4 메일 [1] <소드피쉬>';
  p.equip.갑옷=key;
  const oldDef=calcStats().hardDef;
  const m=setup('562',1,e=>e.stripArmor);
  const e=m.inflict[0];
  p.statusEffects.cpArmor={turns:120};
  const covered=!stripArmor(p,s,m,e,log,()=>0)&&p.equip.갑옷===key;
  delete p.statusEffects.cpArmor;
  const fail=!stripArmor(p,{dex:77},m,e,log,()=>0.2)&&p.equip.갑옷===key;
  Math.random=()=>0.01;
  step();
  const until=p.statusEffects.stripArmor?.until;
  const bag=p.inventory[key]===1&&!p.equip.갑옷&&calcStats().hardDef<oldDef;
  const blocked=resolveEquipSlot(p,parseItem(key).base).blocked&&equipReqHtml(parseItem(key).base,true).includes('스트립 아머');
  equipItem(key);
  const kept=p.inventory[key]===1&&!p.equip.갑옷;
  tickPlayerBad(p,DB,log,true,orig,until);
  const expired=!p.statusEffects.stripArmor&&!resolveEquipSlot(p,parseItem(key).base).blocked;
  equipItem(key);closeModal();
  const restored=p.equip.갑옷===key&&!p.inventory[key]&&calcStats().hardDef===oldDef;
  const sk=setup('292',2,x=>x.stripArmor&&x.chase);
  const tooFar=!rollMobInflict(sk,true,()=>0,{arriving:true});
  sk.distance=1;
  const arrival=rollMobInflict(sk,true,()=>0,{arriving:true});
  const start=Date.now();
  const success=stripArmor(p,{dex:80},sk,arrival,log,()=>0.219);
  const ms=p.statusEffects.stripArmor?.until-start;
  Math.random=orig;G.autoHunt=false;updateUI();logJumpToBottom();
  return {lost,same,back,covered,fail,bag,blocked,kept,expired,restored,tooFar,success,ms,log:logText()};
 });
 console.log(r);
 assert.ok(r.lost&&r.same&&r.back);
 assert.ok(r.covered&&r.fail&&r.bag&&r.blocked&&r.kept&&r.expired&&r.restored);
 assert.ok(r.tooFar&&r.success&&r.ms>=110003&&r.ms<110200);
 assert.match(r.log,/스포아의 도발.*추격 중단/);
 assert.match(r.log,/스트립 아머.*케미컬 프로텍션 아머로 차단/);
 assert.match(r.log,/스케골트.*성공률 22%/);
 assert.deepEqual(errors,[]);
 if(process.env.LOG_PROOF){await page.waitForSelector('.notif',{state:'detached'});await page.screenshot({path:process.env.LOG_PROOF+'/mob-strip.png'})}
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
