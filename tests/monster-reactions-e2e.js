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
  let m=setup('26',18,e=>e.emote&&e.mode===129&&!e.angry);
  step();const alert=()=>monsterAlert(m,evaluateMonsterAi(m));
  const calm=!alert();m.provoked=true;const back=alert();
  m=setup('96',1,e=>e.addMode);step();const angry=m._emotionMode;
  m=setup('80',18,e=>e.relocate);step();const cast=m._cast?.e.skill;step();const jumped=m.distance;
  m=setup('50',1,e=>e.stop);step();const tether=mobStopped(m);
  const hp=m.currentHp;step();const stillHits=m.currentHp<hp;
  m.distance=12;step();const locked=m.distance;
  m._clock=m._stopUntil;step();const released=m.distance;
  m=setup('33',1,e=>e.summon||e.emote);joinOpeningFollowers(m,1);
  const group=bossFollowers(m),kids=group.length;
  m.inflict=m.inflict.filter(e=>e.emote);step();const before=logText().includes('울음');
  for(const kid of group)G.battles.splice(G.battles.indexOf(kid),1);
  step();const after=logText().includes('울음');
  m=setup('137',4,e=>e.summon||e.recall);joinOpeningFollowers(m,4);
  const slaves=bossFollowers(m);slaves.forEach(x=>x.distance=9);recallFollowers(m);
  const together=slaves.length>0&&slaves.every(x=>x.distance===4);
  dismissBossFollowers(m);const left=bossFollowers(m).length;
  Math.random=orig;G.autoHunt=false;updateUI();logJumpToBottom();
  return {calm,back,angry,cast,jumped,tether,stillHits,locked,released,kids,before,after,together,left,log:logText()};
 });
 console.log(r);
 assert.ok(r.calm&&r.back&&(r.angry&4));assert.equal(r.cast,'궁신탄영');assert.equal(r.jumped,1);
 assert.ok(r.tether&&r.stillHits&&r.locked===12&&r.released<12);
 assert.equal(r.kids,2);assert.ok(!r.before&&r.after&&r.together);assert.equal(r.left,0);
 assert.equal((r.log.match(/소희의 스톱/g)||[]).length,2);
 assert.match(r.log,/식은땀 · 추격 중단/);assert.match(r.log,/스톱.*서로 이동 불가/);
 assert.deepEqual(errors,[]);
 if(process.env.LOG_PROOF){await page.waitForSelector('.notif',{state:'detached'});await page.screenshot({path:process.env.LOG_PROOF+'/mob-actions.png'})}
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
