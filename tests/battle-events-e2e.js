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
  const p=G.player,orig=Math.random,step=()=>{processTurn();clearTimeout(G.huntTimer)};
  Object.assign(p,{job:'검사',baseLv:60,jobLv:40,dex:40,str:30,skills:{'배쉬':1},equip:{},inventory:{},hotbar:{q:{type:'skill',name:'배쉬'}},statusEffects:{},options:{huntStyle:'immediate',hpPotPct:0,spPotPct:0}});
  const m=createCombatMonster('40',DB.monsters['40'],{hp:90000,maxHp:90000,currentHp:90000,flee:900,distance:1,inflict:[],atkDelay:90000,statusEffects:{}});
  G.battles=[m];G.combatWorld=null;G.cooldowns={};G.autoHunt=false;
  const s=calcStats();p.hp=p.maxHp=s.maxHp;p.maxSp=s.maxSp;p.sp=80;
  setLogFilter('lf-battle',document.querySelector('[data-lf="lf-battle"]'));
  Math.random=()=>0.8;toggleHunt();step();
  const first=[p.sp,m.currentHp];
  Math.random=()=>0.1;m.flee=0;G.cooldowns={};step();
  const second=[p.sp,m.currentHp];
  const skill=JSON.parse(JSON.stringify(p.records.lastMatchup?.skills?.[0]||{}));
  const drain=DB.monsters['40'].inflict.find(e=>e.drain);
  Object.assign(m,{currentHp:89800,inflict:[{...drain,rate:100,delay:0}],atkDelay:500,provoked:true,atk:1000});
  p.hotbar={};G.skillTiers=null;p.hp=5;
  p.statusEffects={freeze:{turns:5,max:5},redemptio:{turns:60}};
  step();
  const saved=[p.hp,m.currentHp,!!p.statusEffects.redemptio];
  p.options.showHuntAnalysis=false;
  p.hp=5;p.statusEffects={freeze:{turns:5,max:5},resurrectBuff:{hp:0.5,turns:60}};
  m.inflict=[];m.hit=9999;m.atk=9999;step();
  const revived=[p.hp,p.maxHp,G.battles.length];
  const rec=(p.combatRecords||[]).at(-1);
  Math.random=orig;G.autoHunt=false;updateUI();logJumpToBottom();
  return {first,second,skill,saved,revived,events:rec?.rawEvents.filter(e=>['skill_used','recovery'].includes(e.type)),analysis:p.records.lastMatchup?.recovery,log:$('game-log').innerText};
 });
 console.log(r);
 assert.deepEqual(r.first,[72,90000]);assert.equal(r.second[0],64);
 assert.equal(r.skill.casts,2);assert.equal(r.skill.misses,1);assert.equal(r.skill.sp,16);
 assert.equal(r.skill.damage,90000-r.second[1]);assert.equal(r.skill.targets,1);
 assert.deepEqual(r.saved,[1,90000,false]);assert.equal(r.revived[0],Math.floor(r.revived[1]/2));assert.equal(r.revived[2],0);
 assert.deepEqual(r.events.map(e=>e.type),['skill_used','skill_used','recovery','recovery','recovery']);
 assert.deepEqual(r.events.slice(2).map(e=>e.hp),[200,1,r.revived[0]]);
 assert.match(r.log,/배쉬.*플로라.*빗나/);assert.match(r.log,/블러드 드레인.*플로라 HP \+200/);
 assert.match(r.log,/희생.*HP 1/);assert.match(r.log,/리저렉션.*부활/);
 await page.evaluate(()=>{G.player.options.showHuntAnalysis=true;showHuntAnalysis()});
 const report=await page.innerText('.hunt-analysis');
 assert.match(report,/배쉬 · 2회 사용/);assert.match(report,/빗나감 1회/);assert.match(report,/총 SP 16 소모/);assert.match(report,/블러드 드레인/);
 assert.match(report,/리저렉션/);assert.match(report,/희생/);
 assert.ok(await page.locator('#modal-body').evaluate(el=>el.scrollWidth<=el.clientWidth));
 if(process.env.LOG_PROOF){
  await page.screenshot({path:process.env.LOG_PROOF+'/events.png'});
  await page.evaluate(()=>{closeModal();logJumpToBottom()});
  await page.waitForSelector('.notif',{state:'detached'});
  await page.screenshot({path:process.env.LOG_PROOF+'/events-log.png'});
 }
 const extra=await page.evaluate(()=>{
  closeModal();
  const p=G.player;
  G.autoHunt=true;G.huntSess={};G.combatRecord=null;ensureCombatRecord();
  p.hp=0;p.sp=7;p.statusEffects={resurrectBuff:{hp:0.1}};
  playerDown(p,{itemEffects:{combat:{fullRevive:true}}});clearTimeout(G.huntTimer);
  const e=p.combatRecords.at(-1).rawEvents.find(x=>x.type==='recovery');
  const report=huntAnalysisHtml(p.records.lastMatchup);
  G.autoHunt=false;
  return [e.hp===p.maxHp,e.sp===p.maxSp-7,report.includes('오시리스 카드'),report.includes('기록된 공격이 없습니다')];
 });
 assert.deepEqual(extra,[true,true,true,false]);
 assert.deepEqual(errors,[]);
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
