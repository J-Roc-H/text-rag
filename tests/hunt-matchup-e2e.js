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
 await page.evaluate(()=>{
  closeModal();
  const p=G.player;
  const weapon='망고슈',card='히드라 카드',other='고블린 카드';
  const id=Object.keys(DB.monsters).find(n=>DB.monsters[n].name==='오크 워리어');
  const m=DB.monsters[id];
  G.battles=[createCombatMonster(id,m,{currentHp:m.hp,statusEffects:{}})];
  const key=buildEquipKey(weapon,DB.items[weapon].slots,[card.slice(0,-3),other.slice(0,-3)],3);
  Object.assign(p,{baseLv:40,job:'도둑',jobLv:30,str:35,dex:32,agi:22,equip:{무기:key},skills:{},statusEffects:{flameLauncher:{secs:60}},killCount:{[m.name]:2},seenCount:{[m.name]:2}});
  renderMonsters();
 });
 const fixed=await page.innerText('.matchup');
 assert.match(fixed,/화속성 \+50%.*히드라 카드 \+20%.*단검 크기 -25%/);
 assert.ok(!fixed.includes('고블린'));
 await page.evaluate(()=>{
   const p=G.player, m=G.battles[0];
   G.currentMap='prt_fild08';
   p.hp=p.maxHp=calcStats().maxHp;
   p.hotbar={};p.options={huntStyle:'immediate',hpPotPct:0,spPotPct:0};
   Object.assign(m,{currentHp:1000,hp:1000,distance:1,inflict:[],atkDelay:9000});
   p.statusEffects.flameLauncher.turns=60;
   G.autoHunt=false;
   $('game-log').replaceChildren();logResetState();
   setLogFilter('lf-battle',document.querySelector('[data-lf="lf-battle"]'));
   toggleHunt();
   const rand=Math.random;
   try{Math.random=()=>0.5;processTurn();processTurn();}
   finally{Math.random=rand;clearTimeout(G.huntTimer);}
   updateUI();logJumpToBottom();
 });
 await page.waitForSelector('.notif',{state:'detached'});
 await shot('hunt-matchup');
 assert.match(await page.innerText('#game-log'),/전투시험이 .*오크 워리어에게 일반 공격.*피해/);
 await page.click('#hunt-btn');
 await page.click('.hunt-analysis-btn');
 const report=await page.innerText('.hunt-analysis');
 console.log(report);
 assert.match(report,/히드라 카드\s+1마리 · 2회 적용/);
 assert.match(report,/고블린 카드\s+적용 대상 없음/);
 assert.match(report,/화속성\s+유리 2회/);
 assert.match(report,/단검\s+불리 2회/);
 await shot('hunt-analysis');
 const check=await page.evaluate(()=>{
   closeModal();
   const p=G.player,t=G.battles[0];
   toggleHunt();clearTimeout(G.huntTimer);
   const s=calcStats();
   const hit=normalWeaponDamage(p,s,t,p.statusEffects,DB,false);
   const count=()=>p.records.lastMatchup.hits;
   G.silentMode=true;
   trackBasicMatchup(p,s,t,hit);
   G.silentMode=false;
   const silent=count();
   trackBasicMatchup(p,s,{...t},hit);
   const resumed=count(), targets=p.records.lastMatchup.effects.find(e=>e.name==='히드라 카드').targets;
   toggleHunt();G.battles=[];showRecordModal();
   return {silent,resumed,targets};
 });
 assert.deepEqual(check,{silent:2,resumed:3,targets:2});
 assert.match(await page.textContent('.hunt-analysis'),/2마리 · 3회 적용/);
 assert.deepEqual(errors,[]);
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
