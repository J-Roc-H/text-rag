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
 const first=await page.evaluate(()=>{
  closeModal();G.currentMap='prt_fild08';
  const p=G.player;
  Object.assign(p,{job:'마법사',skills:{'화이어 볼트':3},hotbar:{q:{type:'skill',name:'화이어 볼트'}},int:90,dex:1,agi:1,hp:10000,sp:500,statusEffects:{}});
  p.options={huntStyle:'immediate'};
  const base=Object.values(DB.monsters).find(m=>m.name==='포링');
  G.battles=[{...base,hp:90000,currentHp:90000,distance:1,atk:1,atkDelay:1000,hit:999,statusEffects:{}}];
  G.autoHunt=true; renderHotbar();
  window.stepTurn=()=>{
    processTurn();clearTimeout(G.huntTimer);updateUI();
    return {hp:G.battles[0].currentHp,sp:p.sp,left:G.combatWorld.cast?.left,delay:G.combatWorld.delayMs,ms:calcStats().aspdDelay};
  };
  return stepTurn();
 });
 console.log(first);assert.ok(first.left>0);assert.equal(first.hp,90000);
 assert.match(await page.innerText('#action-status'),/시전 중/);
 if(process.env.PROOF_PATH) await page.screenshot({path:process.env.PROOF_PATH});
 let turn=first;
 for(let i=0;i<10&&turn.left;i++) turn=await page.evaluate(()=>stepTurn());
 console.log(turn);
 assert.equal(turn.sp,first.sp-16);assert.ok(turn.hp<first.hp);assert.equal(turn.delay,1400);
 const next=await page.evaluate(()=>stepTurn());
 assert.equal(next.sp,turn.sp);assert.equal(next.left,undefined);assert.ok(next.delay>0);
 const cancelled=await page.evaluate(()=>{
   const start=stepTurn(); G.player.statusEffects.silence={turns:3};
   return [start,stepTurn()];
 });
 assert.ok(cancelled[0].left>0);assert.equal(cancelled[1].left,undefined);assert.equal(cancelled[1].sp,cancelled[0].sp);
 assert.deepEqual(errors,[]);console.log('OK - 시전·피해·SP·후딜레이·침묵');
 }finally{await browser.close()}
})();
