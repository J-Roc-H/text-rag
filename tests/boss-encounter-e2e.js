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
  if(process.env.BOSS_PROOF)await page.screenshot({path:process.env.BOSS_PROOF+'/'+name+'.png'});
 };
 const place=await page.evaluate(()=>{
  closeModal();
  const p=G.player;
  const map=Object.keys(DB.maps).find(id=>String(DB.maps[id].hasMvp)==='197');
  if(!map) throw Error('마야 출현 맵 없음');
  G.currentMap=map;
  Object.assign(p,{baseLv:80,job:'기사',jobLv:48,vit:45,str:75,dex:55,equip:{},hotbar:{},skills:{},inventory:{},statusEffects:{},records:{totalExp:0,totalZeny:0,playTime:0,mapTime:{}},options:{hpPotPct:0,spPotPct:0}});
  const s=calcStats();p.hp=p.maxHp=s.maxHp;p.sp=p.maxSp=s.maxSp;
  recordBossSighting(p,'197',map);updateUI();return map;
 });
 console.log(place);
 await page.click('#ctx-boss');
 await shot('boss-ready');
 const queue=()=>page.evaluate(()=>{
  document.querySelector('#modal-actions .danger').click();
  clearTimeout(G.huntTimer);
  return getBossRecord(G.player,197).charges;
 });
 assert.equal(await queue(),1);
 await page.click('#ctx-boss');
 assert.equal(await page.evaluate(()=>G.pendingBossEncounter),null);
 await page.click('#ctx-boss');assert.equal(await queue(),1);
 const n=await page.evaluate(()=>{
  spawnMonsters();updateUI();
  const boss=G.battles[0],r=getBossRecord(G.player,197);
  return [r.charges,bossFollowers(boss).length,!!combatTarget().isMvp];
 });
 assert.deepEqual(n,[0,10,true]);
 await page.locator('.boss-focus button').click();
 assert.equal(await page.evaluate(()=>!!combatTarget().isMvp),false);
 await page.locator('.boss-focus button').click();
 assert.equal(await page.evaluate(()=>combatTarget().isMvp),true);
 await page.waitForSelector('.notif',{state:'detached'});
 await page.evaluate(()=>logJumpToBottom());
 await shot('boss-fight');
 const result=await page.evaluate(()=>{
  const p=G.player,old=Math.random,r={};
  const boss=G.battles[0];
  const other=createCombatMonster('1',DB.monsters['1'],{currentHp:9999,distance:5,statusEffects:{}});
  Math.random=()=>0;
  try{
   G.battles=[boss,other];
   castMobSelf(boss,boss.inflict.find(e=>e.summon&&!e.when),log);
   r.spawn=bossFollowers(boss).map(m=>m.sourceId).sort();
   r.noSteal=bossFollowers(boss).every(m=>m.isSlave&&m.masterId===boss.entityId&&stealChance({dex:999},m,10)===0);
   G.battles.splice(G.battles.indexOf(other),1);
   boss.currentHp=1;
   Math.random=()=>0.1; // 마야가 5%로 순간이동하지 않는 처치 경로. 이탈은 monster-field-warp에서 별도 검증
   const kills=p.totalKills||0;
   processTurn();clearTimeout(G.huntTimer);updateUI();
   Math.random=()=>0;
   r.victory=[G.battles.length,(p.totalKills||0)-kills,getBossRecord(p,197).defeats,p.combatRecords.at(-1)?.summary.kills,$('ctx-boss').textContent];
   const rec=getBossRecord(p,197);
   rec.respawnAt=Date.now()-1;updateBossAction(p);
   r.expired=$('ctx-boss').style.display;
   G.autoHunt=false;G.battles=[];G.combatWorld=null;G.combatRecord=null;
   spawnBossEncounter('323',1);
   const wave=G.battles[0];
   G.battles=[wave,other];
   r.waveBefore=bossFollowers(wave).length;
   castMobSelf(wave,wave.inflict.find(e=>e.summon&&!e.when),log);
   r.wave=bossFollowers(wave).length;
   bossFollowers(wave)[0].currentHp=0;
   dismissBossFollowers(wave);
   r.left=G.battles.map(m=>m.name);
   return r;
  }finally{Math.random=old}
 });
 console.log(result);
 assert.equal(result.noSteal,true);
 assert.deepEqual(result.spawn,['s1477','s1477','s1477','s1477','s1477']);
 assert.deepEqual(result.victory.slice(0,4),[0,1,1,1]);assert.match(result.victory[4],/마야.*분/);
 assert.equal(result.expired,'none');assert.equal(result.waveBefore,0);
 assert.equal(result.wave,6);assert.equal(result.left.length,3);
 assert.deepEqual(errors,[]);
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
