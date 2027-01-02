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
 const log=page.locator('#game-log');
 await page.evaluate(()=>{
  closeModal();
  const p=G.player;
  G.currentMap='prt_fild08';
  Object.assign(p,{job:'마법사',baseLv:75,jobLv:45,int:90,dex:1,skills:{'화이어 볼트':2},
   hotbar:{q:{type:'skill',name:'화이어 볼트'}},statusEffects:{},options:{huntStyle:'immediate',hpPotPct:0,spPotPct:0}});
  G.battles=[createCombatMonster('1',DB.monsters['1'],{currentHp:10,hp:10,distance:1,statusEffects:{},drops:{젤로피:100}})];
  const s=calcStats();
  p.hp=p.maxHp=s.maxHp;p.sp=p.maxSp=s.maxSp;
  $('game-log').replaceChildren();
  toggleHunt();
  for(let i=0;i<10&&G.battles.length;i++){
   processTurn();clearTimeout(G.huntTimer);
  }
  updateUI();
 });
 assert.equal(await page.innerText('.lf-chip.active'),'전체');
 const full=await log.innerText();
 console.log(full);
 assert.match(full,/시전[\s\S]*화이어 볼트[\s\S]*피해[\s\S]*-12\sSP[\s\S]*처치[\s\S]*EXP[\s\S]*젤로피/);
 assert.equal(full.match(/젤로피/g).length,1);
 if(process.env.LOG_PROOF){
  await page.waitForSelector('.notif',{state:'detached'});
  await page.evaluate(()=>logJumpToBottom());
  await page.screenshot({path:process.env.LOG_PROOF+'/battle-visibility.png'});
 }
 await page.click('[data-lf="lf-summary"]');
 assert.ok(await page.isVisible('#log-scope'));
 assert.doesNotMatch(await log.innerText(),/화이어 볼트/);
 assert.match(await log.innerText(),/젤로피/);
 await page.click('[data-lf="lf-battle"]');
 assert.ok(!await page.isVisible('#log-scope'));
 assert.match(await log.innerText(),/화이어 볼트[\s\S]*-12\sSP/);
 await page.click('[data-lf=""]');
 assert.match(await log.innerText(),/시전/);
 assert.deepEqual(errors,[]);
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
