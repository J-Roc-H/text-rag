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
  const fox=setup('121',1,e=>e.buff==='mobElement');
  const change=fox.inflict[0];
  const hpGate=!rollMobInflict(fox,false,()=>0);
  fox.currentHp=25000;
  rollMobInflict(fox,false,()=>0);
  const pending=fox._cast?.left===2000;
  const spell=advanceMobCast(fox,2000,log);
  const rolls=[0.81,0.99];
  castMobSelf(fox,spell,log,()=>rolls.shift());
  updateUI();
  const ghost=mobElem(fox)==='염속성'&&mobElemLv(fox)===4&&skillElem(DB,'무속성',fox)===0;
  const badge=mobStatusBadges(fox).includes('염속성 Lv.4');
  fox._clock=fox._buffs.mobElement.until;
  const restored=mobElem(fox)===fox.element&&mobElemLv(fox)===fox.elementLv;
  const drac=setup('395',1,e=>e.undead);
  drac.attackMs=0;drac.atkDelay=s.aspdDelay;
  const e=drac.inflict[0];
  const fail=!castMobInflict(p,s,drac,e,DB,log,()=>0.10)&&!p.statusEffects.changeUndead;
  step();
  const now=calcStats();
  const applied=p.statusEffects.changeUndead?.turns===60&&now.statusElement==='불사속성'&&now.undeadArmor;
  const armor=now.hardDef===s.hardDef&&now.hardMDef===s.hardMDef;
  const ctx={element:'성속성',elementMatrix:DB.elementMatrix};
  const holy=incomingDamage(100,ctx,now)>incomingDamage(100,ctx,s);
  const immune=!applyPlayerStatus(p,now,'freeze',{chance:100,secs:10,random:()=>0},DB);
  p.hp=500;
  const heal=DB.skills['힐'];
  heal.effect(p,now,null,3);
  const blocked=p.hp===500&&!!combatSkillBlock('힐',heal,p,now,null);
  const foe={...drac,element:'불사속성',elementLv:1,currentHp:9999};
  heal.effect(p,now,foe,3);
  const offensive=foe.currentHp<9999&&!combatSkillBlock('힐',heal,p,now,foe);
  p.statusEffects.sanctuary={turns:10,healPerTurn:30};
  p._lastStatusTickAt=Date.now()-1000;procPlayerStatusTick(p);
  const noSanctuary=p.hp===500;
  for(const name of ['블레싱','민첩성 증가']){
    const r=DB.skills[name].effect(p,now,null,1);log(r.msg,r.type);
  }
  const failedBuff=p.hp===498&&!p.statusEffects.blessing&&!p.statusEffects.agility;
  p.statusEffects.holyArmor={turns:10,v:'성속성'};
  const priority=!calcStats().undeadArmor;
  delete p.statusEffects.holyArmor;
  tickPlayerBad(p,DB,log,true,orig,p._badAt+61000);
  const normal=calcStats();
  heal.effect(p,normal,null,3);
  const back=!normal.undeadArmor&&p.hp>498;
  castMobInflict(p,normal,drac,e,DB,log,()=>0);
  Math.random=orig;G.autoHunt=false;updateUI();logJumpToBottom();
  return {hpGate,pending,ghost,badge,restored,fail,applied,armor,holy,immune,blocked,offensive,noSanctuary,failedBuff,priority,back,log:logText()};
 });
 console.log(r);
 for(const [k,v] of Object.entries(r)) if(k!=='log') assert.equal(v,true,k);
 assert.match(r.log,/속성 변화.*평타 배율.*→ 0%/);
 assert.match(r.log,/불사 속성 전환.*60초/);
 assert.deepEqual(errors,[]);
 if(process.env.LOG_PROOF){await page.waitForSelector('.notif',{state:'detached'});await page.screenshot({path:process.env.LOG_PROOF+'/mob-element.png'})}
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
