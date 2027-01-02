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
  const r={};
  function kill(skill,count=1,direct=false){
   setup('소드맨',skill?[skill]:[]);
   Object.assign(p,{baseExp:0,jobExp:0,totalKills:0,zeny:0,killCount:{},settings:{expRate:2,dropRate:1.5,cardRate:3},records:{totalExp:0,totalZeny:0,mapTime:{},playTime:0}});
   G.battles=Array.from({length:count},()=>createCombatMonster('1',DB.monsters['1'],{currentHp:1,hp:1,maxHp:1,distance:1,statusEffects:{},atkDelay:9999,inflict:[],zeny:[2,2],drops:{젤로피:70}}));
   ensureCombatRecord();
   if(direct){G.autoHunt=true;useSkill(skill);}
   processTurn();
   const done=p.combatRecords.at(-1);
   if(G.battles.length||G.combatRecord||done.endReason!=='victory')throw Error('전투 종료 '+skill);
   return [p.baseExp,p.jobExp,p.zeny,p.inventory.젤로피,p.totalKills,done.summary.kills,done.summary.exp,done.summary.jexp,done.summary.zeny];
  }
  try{
   r.hit=kill(null);r.manual=kill('배쉬',1,true);r.area=kill('매그넘 브레이크',3);
   const s=calcStats();
   s.itemEffects.events.onKill=[{kind:'killZeny',max:10,rate:100}];
   G.autoHunt=true;G.huntSess={kills:0,exp:0,zeny:0};
   ensureCombatRecord();const prev=p.zeny;
   awardKillReward(p,{...DB.monsters['1'],drops:{},zeny:[1,5]},p.settings,s);
   r.zeny=[p.zeny-prev,G.combatRecord.summary.zeny,G.huntSess.zeny];
   G.autoHunt=false;finishCombatRecord('victory');
   Math.random=()=>0;
   p.inventory={};
   rollDrops(p,{name:'시험',drops:{젤로피:0,사과:100}},{silent:true},calcStats());
   r.zero=[p.inventory.젤로피||0,p.inventory.사과];
   p.baseLv=99;p.jobLv=50;p.baseExp=999999999;p.jobExp=999999999;
   updateUI();r.cap=[$('exp-text').textContent,$('jexp-text').textContent];
   p.baseLv=30;p.jobLv=21;p.baseExp=baseExpNeed(p)-320;p.jobExp=jobExpNeed(p.job,p.jobLv)-120;
   updateUI();r.growth=[$('exp-text').textContent,$('jexp-text').textContent];
   Math.random=()=>0.999999;
   const z0=p.zeny;
   awardKillReward(p,{...DB.monsters['1'],drops:{},exp:0,jexp:0,zeny:[1,5]},p.settings,calcStats());
   r.high=p.zeny-z0;
   showCodexModal('normal');
   return r;
  }finally{Math.random=random}
 });
 console.log(results);
 const drop=page.locator('.codex-drops').first();
 await drop.locator('summary').click();
 const text=await drop.innerText();
 if(process.env.REWARD_SCREEN){
  await page.waitForSelector('.notif',{state:'detached'});
  await page.screenshot({path:process.env.REWARD_SCREEN});
 }
 assert.deepEqual(results.hit,[4,2,2,1,1,1,4,2,2]);
 assert.deepEqual(results.manual,results.hit);
 assert.deepEqual(results.area,results.hit.map(x=>x*3));
 assert.deepEqual(results.zeny,[9,9,9]);
 assert.deepEqual(results.zero,[0,1]);assert.equal(results.high,5);
 assert.deepEqual(results.cap,['MAX','MAX']);
 assert.match(results.growth[0],/320 남음/);assert.match(results.growth[1],/120 남음/);
 assert.match(text,/70% → 100%/);assert.match(text,/0.04% → 0.12%/);
 await page.evaluate(()=>{
  closeModal();
  const p=G.player;p.job=DB.jobCode.JOB_HWZ;p.baseLv=98;p.jobLv=69;p.rebirth=true;
  p.baseExp=0;p.jobExp=0;updateUI();
 });
 for(const id of ['#exp-text','#jexp-text']){
  const fits=await page.locator(id).evaluate(el=>el.parentElement.scrollWidth<=el.parentElement.clientWidth&&el.getBoundingClientRect().height<24);
  assert.ok(fits,id);
 }
 if(process.env.REWARD_SCREEN)await page.screenshot({path:process.env.REWARD_SCREEN.replace('rewards.png','growth.png')});
 assert.deepEqual(errors,[]);
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
