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
  Math.random=()=>0.01;
  p.savedMap='프론테라';
  const boss=setup('283',1,e=>e.expel);
  DB.skills['아스페르시오'].effect(p,s,boss,1);
  const map=G.currentMap,exp=p.baseExp,kills=p.totalKills;
  step();
  const cast=boss._cast?.left===1000;
  for(let i=0;i<5&&G.battles.length;i++) step();
  const rec=p.combatRecords?.at(-1);
  const expelled=!G.battles.length&&!G.combatWorld&&G.autoHunt&&G.currentMap===map&&rec?.endReason==='expulsion'&&
    rec.rawEvents.some(e=>e.type==='expulsion'&&e.monster===boss.name);
  const intact=p.baseExp===exp&&p.totalKills===kills&&p.hp>0&&!G.huntRest&&!G.silentDead;
  delete p.statusEffects.aspersio;
  const moroc=setup('338',8,e=>e.hellPower);
  const gate=!rollMobInflict(moroc,false,()=>0);
  moroc.currentHp=45000;
  const range=!rollMobInflict(moroc,false,()=>0);
  moroc.distance=7;
  rollMobInflict(moroc,true,()=>0);
  const chase=moroc._cast?.left===800;
  const ability=advanceMobCast(moroc,800,log);
  const failed=!castMobInflict(p,s,moroc,ability,DB,log,()=>0.2)&&!p.statusEffects.hellPower;
  const rez=DB.skills['리저렉션'];
  rez.effect(p,s,null,3);
  const hit=castMobInflict(p,s,moroc,ability,DB,log,()=>0.1999)===180;
  const until=p.statusEffects.hellPower.until;
  const block=!!combatSkillBlock('리저렉션',rez,p,s,moroc);
  p.statusEffects.redemptio={turns:10};
  p.hp=0;G.autoHunt=false;playerDown(p,s);
  const saved=p.hp===1&&p.statusEffects.hellPower?.until===until&&!!p.statusEffects.resurrectBuff;
  p.hp=0;playerDown(p,s);
  const death=p.combatRecords.at(-1);
  const prevented=death.endReason==='death'&&death.rawEvents.some(e=>e.type==='revive_blocked')&&
    !!p.statusEffects.resurrectBuff&&G.currentMap===p.savedMap&&p.statusEffects.hellPower?.until===until;
  tickPlayerBad(p,DB,log,false,orig,until);
  const clear=!p.statusEffects.hellPower&&!combatSkillBlock('리저렉션',rez,p,s,null);
  G.currentMap=map;
  setup('339',1,e=>e.hellPower);
  G.autoHunt=false;p.hp=0;playerDown(p,s);
  const revived=p.hp===Math.floor(p.maxHp/2)&&p.combatRecords.at(-1).endReason==='resurrect';
  const caster=setup('339',1,e=>e.hellPower);
  caster.currentHp=45000;
  rez.effect(p,s,null,3);step();
  for(let i=0;i<4&&!p.statusEffects.hellPower;i++) step();
  const combat=hellPowerLeft(p)>0;
  Math.random=orig;G.autoHunt=false;updateUI();logJumpToBottom();
  const hud=document.querySelector('[data-effect="resurrectBuff"] .buff-turns')?.textContent==='보류'&&$('buff-hud').textContent.includes('부활 준비 보류')&&$('action-status').innerText.includes('부활 봉인');
  p.statusEffects.hellPower.until=Date.now()+125000;
  updateActionStatus();
  const sync=document.querySelector('[data-effect="hellPower"] .buff-turns')?.textContent==='2:05';
  return {sync,cast,expelled,intact,gate,range,chase,failed,hit,block,saved,prevented,clear,revived,combat,hud,log:logText()};
 });
 console.log(r);
 for(const [k,v] of Object.entries(r)) if(k!=='log') assert.equal(v,true,k);
 assert.match(r.log,/강제 추방.*교전 종료/);
 assert.match(r.log,/헬 파워.*리저렉션 차단/);
 assert.deepEqual(errors,[]);
 if(process.env.LOG_PROOF){await page.waitForSelector('.notif',{state:'detached'});await page.screenshot({path:process.env.LOG_PROOF+'/mob-expulsion.png'})}
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
