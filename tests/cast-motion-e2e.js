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
  const p=G.player, bolt='화이어 볼트',eye='독수리의 눈',shot='더블 스트레이핑',free='프리 캐스트';
  const saved=Math.random;Math.random=()=>0.25;
  function setup(name=bolt,distance=1,equip={},extra={},hurt=false){
   Object.assign(G,{autoHunt:true,combatRecord:null,combatWorld:null,cooldowns:{},skillTiers:null,pendingManualOverride:null});
   Object.assign(p,{job:equip.무기?'궁수':'세이지',baseLv:80,jobLv:45,agi:40,int:80,dex:1,str:40,vit:40,
    equip,inventory:{화살:50},skills:{...(name?{[name]:10}:{}),...extra},hotbar:name?{q:{type:'skill',name}}:{},statusEffects:{},options:{huntStyle:'immediate',hpPotPct:0,spPotPct:0}});
   const m=createCombatMonster('82',DB.monsters['82'],{hp:90000,maxHp:90000,currentHp:90000,distance,inflict:[],range:1,provoked:hurt,atkDelay:hurt?500:90000,atk:230,hit:999,flee:0,statusEffects:{}});
   G.battles=[m];const s=calcStats();p.hp=p.maxHp=s.maxHp;p.sp=100;p.maxSp=s.maxSp;
   $('game-log').replaceChildren();
   return m;
  }
  function step(){processTurn();clearTimeout(G.huntTimer);updateUI()}
  const log=()=>$('game-log').innerText;
  const out={};
  let m=setup(bolt,1,{}, {},true);step();
  out.hit=[!!G.combatWorld.cast,p.sp,p.maxHp-p.hp,log()];
  m=setup(bolt,1,{}, {},true);p.statusEffects.safetyWall={count:20,turns:50};step();
  out.wall=[!!G.combatWorld.cast,p.hp===p.maxHp];
  m=setup(bolt,1,{}, {},true);DB.skills['인듀어'].effect(p,{},m,10);step();
  out.endure=[!!G.combatWorld.cast,G.combatWorld.walkDelay,p.statusEffects.endure?.count];
  m=setup(bolt,1,{'갑옷':'오를레앙의 제복'}, {},true);step();
  out.protected=[!!G.combatWorld.cast,p.hp<p.maxHp,G.combatWorld.walkDelay,log()];
  m=setup('볼링 배쉬',1,{}, {},true);step();out.bowling=!!G.combatWorld.cast;
  m=setup(bolt,1,{악세1:'클립 [1] <휀>'},{},true);step();
  out.phen=[!!G.combatWorld.cast,log()];
  m=setup(bolt,1,{신발:'슈즈 [1] <에드가>'},{},true);step();
  out.eddga=[!!G.combatWorld.cast,G.combatWorld.walkDelay,p.hp<p.maxHp];
  out.free=[];
  for(const lv of [0,1,10]){
   m=setup(bolt,1,{},{[free]:lv});step();
   let ticks=0;
   while(G.combatWorld.cast&&ticks++<30)step();
   out.free.push([lv,ticks,p.sp,G.combatRecord.rawEvents.filter(e=>e.type==='skill_used').length,(log().match(/시전 중 평타/g)||[]).length]);
  }
  const bow={무기:'그레이트보우'};
  function fire(name,d,lv){
   const target=setup(name,d,bow,{[eye]:lv});step();
   return [p.inventory.화살,p.sp,target.currentHp,target.distance,log()];
  }
  out.short=fire('',6,0);out.long=fire('',6,1);out.skill=fire(shot,10,0);out.far=fire(shot,10,1);out.label=$('mon-list').innerText;
  m=setup(bolt,6,{갑옷:'오를레앙의 제복'},{[free]:10});m.statusEffects.stun=10;step();step();
  out.moved=[m.distance,log(),$('action-status').innerText];
  Math.random=saved;return out;
 });
 console.log(r);
 assert.equal(r.hit[0],false);assert.equal(r.hit[1],100);assert.ok(r.hit[2]>0);assert.match(r.hit[3],/시전 중단/);
 assert.ok(r.phen[0]);assert.match(r.phen[1],/휀/);assert.deepEqual(r.eddga,[false,0,true]);
 assert.deepEqual(r.wall,[true,true]);assert.ok(!r.endure[0]&&!r.endure[1]&&r.endure[2]<7);
 assert.ok(r.protected[0]&&r.protected[1]&&r.protected[2]>0);assert.ok(r.bowling);
 const [zero,one,ten]=r.free;assert.equal(zero[4],0);assert.ok(one[4]>0&&ten[4]>one[4]);
 for(const row of r.free){assert.deepEqual(row.slice(1,4),zero.slice(1,4));assert.equal(row[3],1)}
 assert.deepEqual(r.short.slice(0,3),[50,100,90000]);assert.equal(r.long[0],49);
 assert.deepEqual(r.skill.slice(0,3),[50,100,90000]);assert.equal(r.far[0],49);assert.ok(r.far[1]<100);
 assert.match(r.label,/내 활 사거리 6칸/);
 assert.ok(r.moved[0]<6);assert.match(r.moved[2],/피격 보호/);assert.match(r.moved[2],/프리 캐스트/);
 assert.deepEqual(errors,[]);
 if(process.env.LOG_PROOF){
  await page.waitForSelector('.notif',{state:'detached'});
  await page.screenshot({path:process.env.LOG_PROOF+'/cast-motion.png'});
 }
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
