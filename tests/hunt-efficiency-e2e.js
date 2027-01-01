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
 const shot=async name=>{
  if(process.env.HIT_PROOF)await page.screenshot({path:process.env.HIT_PROOF+'/'+name+'.png'});
 };
 const result=await page.evaluate(()=>{
  closeModal();
  const p=G.player;
  G.currentMap='prt_fild08';
  Object.assign(p,{baseLv:75,job:'기사',jobLv:42,vit:50,dex:40,agi:60,luk:70,str:40,
    equip:{},skills:{},statusEffects:{},hotbar:{},options:{huntStyle:'immediate',hpPotPct:0,spPotPct:0}});
  const s=calcStats();
  p.hp=p.maxHp=s.maxHp;p.sp=p.maxSp=s.maxSp;
  const make=()=>createCombatMonster('31',DB.monsters['31'],{hp:90000,currentHp:90000,maxHp:90000,hit:s.flee-20,flee:s.hit+10,
    atk:130,luk:0,range:1,distance:1,atkDelay:100000,inflict:[],statusEffects:{}});
  G.autoHunt=false;G.battles=[make()];G.combatWorld=null;G.combatRecord=null;
  const rand=Math.random;
  let time=100;
  Object.defineProperty(performance,'now',{configurable:true,value:()=>time});
  const step=r=>{
    Math.random=()=>r;
    G.battles[0].attackMs=99999;
    processTurn();clearTimeout(G.huntTimer);
    time+=s.aspdDelay+10;
  };
  try{
    toggleHunt();
    step(.9);
    const a=p.records.lastMatchup;
    const miss=huntAnalysisHtml(a);
    step(.5);step(.18);step(.02);
    p.statusEffects.stun={turns:5,max:5};p._badAt=Date.now();
    step(.5);delete p.statusEffects.stun;
    step(.5);
    toggleHunt();time+=60000;toggleHunt();
    step(.5);step(.9);
    finishCombatRecord('win');time+=20000;
    G.battles=[make()];step(.5);
    const e={...a.efficiency};
    G.silentMode=true;
    try{step(.5);}finally{G.silentMode=false;}
    const offlineIgnored=JSON.stringify(e)===JSON.stringify(a.efficiency);
    toggleHunt();updateUI();
    return {miss,e,offlineIgnored,delay:s.aspdDelay,crit:s.crit,hit:weaponRates(s,G.battles[0]).hitChance};
  }finally{delete performance.now;Math.random=rand;clearTimeout(G.huntTimer);}
 });
 const {e,delay,crit,hit}=result;
 console.log({e,delay,crit,hit});
 assert.ok(result.offlineIgnored);
 assert.match(result.miss,/0\/1.*0%/);
 assert.match(result.miss,/같은 교전에서 평타 2회 필요/);
 assert.deepEqual([e.turns,e.attempts,e.hits,e.crits],[9,8,6,2]);
 assert.deepEqual([e.checks,e.dodges,e.perfect],[7,2,1]);
 assert.equal(e.intervals,5);
 assert.equal(e.elapsed,(delay+10)*6);
 assert.equal(e.baseMs,delay*5);
 assert.equal(e.critSum,8*crit);
 assert.ok(Math.abs(e.hitSum-8*hit)<1e-6);
 assert.equal(e.dodgeSum,7*40);
 await page.click('.hunt-analysis-btn');
 await page.waitForSelector('.notif',{state:'detached',timeout:10000});
 const table=page.locator('.hunt-efficiency');
 assert.match(await table.innerText(),/75%/);
 assert.match(await table.innerText(),/28.6%/);
 assert.ok(await table.evaluate(el=>el.scrollWidth<=el.parentElement.clientWidth));
 await shot('hunt-efficiency');
 await page.click('#modal-actions .ok');
 await page.evaluate(()=>{
  const p=G.player;
  finishCombatRecord('win');G.battles=[{...G.battles[0],attackMs:0}];
  p.agi=99;p.dex=99;p.skills={'더블 어택':10};p.equip={무기:'망고슈'};
  G.huntSess=null;
  toggleHunt();
 });
 await page.waitForFunction(()=>G.huntSess?.analysis?.efficiency?.intervals>=2,null,{timeout:10000});
 const live=await page.evaluate(()=>{
  toggleHunt();
  const {efficiency:e}=G.huntSess.analysis;
  const s=calcStats(), rates=weaponRates(s,G.battles[0]);
  return {e,crit:rates.crit,double:rates.double};
 });
 console.log(live);
 assert.equal(live.double,.5);
 assert.equal(live.e.critSum,live.e.attempts*live.crit*.5);
 assert.ok(live.e.elapsed>=live.e.baseMs-10);
 assert.deepEqual(errors,[]);
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
