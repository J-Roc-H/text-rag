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
 const box=page.locator('#combat-danger'),pot=page.locator('#danger-pot'),flee=page.locator('#danger-flee');
 const phases=await page.evaluate(()=>{
  closeModal();
  const p=G.player;
  Object.assign(p,{job:'소드맨',baseLv:33,jobLv:20,vit:20,agi:20,dex:20,skills:{},equip:{무기:'블레이드'},
   inventory:{주홍포션:3},options:{hpPotPct:0},statusEffects:{},hotbar:{}});
  G.currentMap='mjolnir_08';G.autoHunt=true;G.cooldowns={};G.itemCooldowns={};
  const s=calcStats();p.hp=p.maxHp=s.maxHp;
  const mob=()=>createCombatMonster('46',DB.monsters['46'],{currentHp:9000,maxHp:9000,hp:9000,atk:1,
    atkDelay:90000,distance:1,provoked:true,statusEffects:{},inflict:[]});
  G.battles=[mob(),mob(),createCombatMonster('494',DB.monsters['494'],{currentHp:10,distance:1})];
  const calm=combatDanger(p,s);
  G.battles[0].atk=p.maxHp;
  const strong=combatDanger(p,s);
  G.battles[0].atk=1;G.battles[2]=mob();
  const crowd=combatDanger(p,s);
  p.hp=Math.floor(p.maxHp*.22);
  G.battles[0].atk=Math.ceil(p.maxHp*.35);
  updateUI();
  return {calm,strong,crowd};
 });
 assert.equal(phases.calm,'');
 assert.match(phases.strong,/아르고스 평타/);
 assert.match(phases.crowd,/3마리 포위.*회피/);
 assert.match(await box.innerText(),/HP .* 남음/);
 assert.ok(await box.evaluate(e=>e.scrollWidth<=e.clientWidth));
 if(process.env.DANGER_PROOF){
  await page.click('[data-lf="lf-battle"]');
  await page.waitForTimeout(5200);
 }
 if(process.env.DANGER_PROOF)await page.screenshot({path:process.env.DANGER_PROOF+'/danger.png'});
 await page.click('#log-expand-btn');
 assert.ok(await box.isVisible());
 await pot.click();
 assert.match(await pot.innerText(),/예약됨/);
 assert.ok(await pot.isDisabled());
 const healed=await page.evaluate(()=>{
  const p=G.player,before=p.hp;
  G.battles[0].atk=1;
  processTurn();clearTimeout(G.huntTimer);
  return [p.hp>before,p.inventory.주홍포션,G.pendingManualOverride];
 });
 assert.deepEqual(healed,[true,2,null]);
 await page.evaluate(()=>{G.player.hp=1;G.itemCooldowns.주홍포션=Date.now()+60000;updateActionStatus()});
 assert.match(await pot.innerText(),/대기 중/);
 await page.evaluate(()=>{G.itemCooldowns={};updateActionStatus()});
 await pot.click();
 await flee.click();
 assert.deepEqual(await page.evaluate(()=>[G.autoHunt,G.battles.length,G.pendingManualOverride,G.cooldowns.__flee,G.player.inventory.주홍포션]),[false,0,null,30,2]);
 assert.ok(await box.isHidden());
 await page.evaluate(()=>{
  G.battles=[createCombatMonster('46',DB.monsters['46'],{currentHp:999,distance:1})];
  G.player.inventory={};updateUI();
 });
 assert.ok(await flee.isDisabled());
 assert.match(await flee.innerText(),/30턴/);
 assert.match(await pot.innerText(),/포션 없음/);
 await page.evaluate(()=>{G.cooldowns={};G.player.inventory={빨간포션:1};updateActionStatus()});
 await pot.click();
 assert.equal(await page.evaluate(()=>G.player.inventory.빨간포션||0),0);
 await page.evaluate(()=>{G.autoHunt=true;actionFlee()});
 assert.deepEqual(await page.evaluate(()=>[G.autoHunt,G.battles.length]),[true,0]);
 assert.deepEqual(errors,[]);
 }finally{await browser.close()}
})();
