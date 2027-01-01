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
 const data=await page.evaluate(()=>{
  closeModal();
  const p=G.player;
  const map=G.currentMap='prt_fild08', key=mapKey(map);
  const weapon='+3 망고슈 [4] <히드라>';
  Object.assign(p,{baseLv:60,job:'도둑',jobLv:30,agi:40,luk:65,dex:35,str:40,vit:40,statPoints:200,
    inventory:{[weapon]:1},equip:{무기:'나이프'},hotbar:{},skills:{},statusEffects:{},options:{huntStyle:'immediate',hpPotPct:0,spPotPct:0}});
  const s=calcStats();
  p.hp=p.maxHp=s.maxHp;p.sp=p.maxSp=s.maxSp;
  G.autoHunt=false;G.combatWorld=null;G.combatRecord=null;
  const m=createCombatMonster('31',DB.monsters['31'],{currentHp:90000,hp:90000,maxHp:90000,distance:1,atkDelay:100000,
    hit:s.flee-20,flee:s.hit+10,luk:0,atk:60,inflict:[],statusEffects:{}});
  G.battles=[m];
  const old=Math.random;
  let now=100;
  Object.defineProperty(performance,'now',{configurable:true,value:()=>now});
  const step=(r,delay)=>{
    now+=delay;Math.random=()=>r;m.attackMs=99999;
    processTurn();clearTimeout(G.huntTimer);
  };
  const time=n=>{for(let i=0;i<n;i++)countHuntSecond();};
  const kills=n=>{for(let i=0;i<n;i++)idleTrack(150,25);};
  try{
    toggleHunt();
    for(const r of [.4,.8,.9,.18,.45])step(r,800);
    kills(10);time(60);
    toggleHunt();time(10);toggleHunt();
    kills(10);time(60);
    const pair=p.records.huntBuilds[key];
    if(pair.previous) throw Error('같은 장비 재개로 비교가 분리됨');
    equipItem(weapon);closeModal();
    time(2); // 첫 공격 전 추가 조정은 기존 비교 기준을 지우지 않는다.
    addStat('dex',10);
    for(const r of [.45,.72,.9,.18,.45])step(r,700);
    time(59);kills(15);
    const short=huntComparisonHtml(pair);
    time(1);
    const before=JSON.stringify(pair);
    G.silentMode=true;time(120);kills(20);G.silentMode=false;
    G.currentMap='mjolnir_08';time(15);kills(3);
    G.currentMap=map;
    const isolated=before===JSON.stringify(pair);
    toggleHunt();saveLocal();loadSlots();
    return {pair,short,isolated,saved:slots[activeSlot].records.huntBuilds[key]};
  }finally{Math.random=old;delete performance.now;clearTimeout(G.huntTimer);}
 });
 console.log(data.pair);
 assert.ok(data.isolated);
 assert.deepEqual(data.saved,data.pair);
 const {current:b,previous:a}=data.pair;
 assert.deepEqual([a.seconds,a.kills,a.exp,b.seconds,b.kills,b.exp],[120,20,3000,60,15,2250]);
 assert.deepEqual([a.intervals,b.intervals,a.elapsed,b.elapsed],[4,4,3200,2800]);
 assert.match(data.short,/1분부터/);
 await page.click('.hunt-analysis-btn');
 await page.click('.hunt-compare summary');
 const comparison=page.locator('.hunt-compare');
 const text=await comparison.innerText();
 console.log(text);
 assert.match(text,/DEX 35 → 45/);
 assert.ok(text.includes('나이프 → +3 망고슈 [4] <히드라>'));
 assert.match(text,/1,500\s+2,250\s+\+50%/);
 assert.match(text,/0.8초\s+0.7초\s+-0.1초/);
 assert.match(text,/\+20%p/);
 assert.ok(await comparison.evaluate(el=>el.scrollWidth<=el.clientWidth));
 await page.waitForSelector('.notif',{state:'detached',timeout:10000});
 assert.equal(await page.locator('.hunt-session').evaluate(el=>el.open),false);
 await shot('hunt-compare');
 await page.click('.hunt-session summary');
 assert.equal(await comparison.evaluate(el=>el.open),false);
 assert.ok(await page.locator('.hunt-efficiency').isVisible());
 const hidden=await page.evaluate(()=>{
   closeModal();G.player.options.showHuntAnalysis=false;showRecordModal();
   return !document.querySelector('.hunt-compare');
 });
 assert.ok(hidden);
 assert.deepEqual(errors,[]);
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
