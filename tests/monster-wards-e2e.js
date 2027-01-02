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
  const entries=Object.values(DB.monsters).flatMap(m=>m.inflict||[]);
  const counts=['환각','세이프티 월','인듀어'].map(name=>entries.filter(e=>e.skill===name).length);
  let m=setup('36',6,e=>e.buff==='mobEndure');
  const act={hit:new Map([[m,10]]),far:true};
  const before=[mobMagicDef(m,s).hard,monsterChaseTime(m,500,act,log)];
  const events=mobEvents(m,{act});
  const endure=rollMobInflict(m,true,()=>0,{events});
  castMobSelf(m,endure,log);
  const after=[mobMagicDef(m,s).hard,monsterChaseTime(m,500,act,log)];
  m._clock=10000;
  const expired=mobMagicDef(m,s).hard;
  m=setup('234',1,e=>e.buff==='mobSafetyWall');
  const wall=()=>mobBuff(m,'mobSafetyWall')?.v;
  const cast=()=>castMobSelf(m,m.inflict[0],log);
  cast();const hp=m.currentHp;
  normalWeaponDamage(p,s,m,p.statusEffects,DB,false,Math.random);
  const preview=wall();
  step();const normal=[wall(),hp-m.currentHp];
  runSkillEffect(DB.skills['배쉬'],p,s,m,1,null);
  const bash=[wall(),hp-m.currentHp];
  runSkillEffect(DB.skills['화이어 볼트'],p,s,m,1,null);
  const magic=[wall(),hp>m.currentHp];
  const arrow=blockMobMelee(m,true,log);
  const badge=mobStatusBadges(m);
  mobBuff(m,'mobSafetyWall').v=1;
  blockMobMelee(m,false,log);
  const broken=!wall();
  m=setup('100',1,e=>e.se==='hallucination'&&!e.chase);
  const h=m.inflict[0];m.inflict=[];
  const resisted=castMobInflict(p,s,m,h,DB,log,()=>0.2);
  const duration=castMobInflict(p,s,m,h,DB,log,()=>0.19);
  const start=p.hp;step();const loss=start-p.hp;
  tickPlayerBad(p,DB,log,true,orig,p._badAt+30000);
  const clear=!p.statusEffects.hallucination;
  Math.random=orig;G.autoHunt=false;updateUI();logJumpToBottom();
  return {counts,before,after,expired,preview,normal,bash,magic,arrow,badge,broken,resisted,duration,loss,clear,log:logText()};
 });
 console.log(r);
 assert.deepEqual(r.counts,[16,13,13]);
 assert.match(r.log,/환각.*상태가 풀렸습니다/);
 assert.deepEqual(r.after,[r.before[0]+1,500]);assert.equal(r.before[1],308);assert.equal(r.expired,r.before[0]);
 assert.equal(r.preview,11);assert.deepEqual(r.normal,[10,0]);assert.deepEqual(r.bash,[9,0]);
 assert.deepEqual(r.magic,[9,true]);assert.equal(r.arrow,false);assert.match(r.badge,/9회/);assert.ok(r.broken);
 assert.equal(r.resisted,0);assert.equal(r.duration,30);assert.ok(r.clear);assert.equal(r.loss,1);
 assert.match(r.log,/환각 [0-9]+ · 실제 [0-9]+/);
 assert.match(r.log,/근접 공격 차단 · 10회 남음/);
 assert.deepEqual(errors,[]);
 if(process.env.LOG_PROOF){await page.waitForSelector('.notif',{state:'detached'});await page.screenshot({path:process.env.LOG_PROOF+'/mob-wards.png'})}
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
