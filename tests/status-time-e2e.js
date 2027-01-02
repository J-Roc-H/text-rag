'use strict';
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH});
 try{
 const page=await browser.newPage({hasTouch:true,viewport:{width:390,height:844}});
 page.setDefaultTimeout(5000);
 const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.route('https://**/*',r=>r.abort());
 await page.goto(require('node:url').pathToFileURL(require('node:path').resolve(__dirname,'../index.html')).href);
 await page.click('.char-slot');await page.click('#stage-go');await page.fill('#nn','상태시험');
 await page.click('#modal-actions .ok');await page.waitForSelector('#app');
 const results=await page.evaluate(()=>{
  closeModal();
  const p=G.player, clock=Date.now, random=Math.random;
  let now=1800000000000;
  Date.now=()=>now; Math.random=()=>0.5;
  const enemy=()=>createCombatMonster('1',DB.monsters['1'],{currentHp:90000,maxHp:90000,hp:90000,def:0,softDef:0,
    mdef:0,vit:0,int:0,element:'무속성',inflict:[],distance:1,hit:999,atk:30,atkDelay:5000,statusEffects:{}});
  Object.assign(p,{baseLv:30,job:'마법사',int:30,dex:20,skills:{},hotbar:{},inventory:{},equip:{},options:{huntStyle:'immediate',hpPotPct:0,spPotPct:0}});
  function elapsed(step){
   G.battles=[enemy()];
   Object.assign(p,{_lastStatusTickAt:now,sp:100,statusEffects:{blessing:{turns:9},maximizePower:{turns:9,spDrainPerTurn:2},fireWall:{turns:4,matk:100}}});
   for(let i=0;i<8000;i+=step){now+=step;procPlayerStatusTick(p);}
   return [p.statusEffects.blessing.turns,p.sp,90000-G.battles[0].currentHp,!!p.statusEffects.fireWall];
  }
  try{
   const times=[200,800,1600,2000].map(elapsed);
   const t=enemy();G.battles=[t];G.cooldowns={};G.combatWorld=null;
   p.statusEffects={};p.sp=100;p.skills={'마법력 증폭':1,'렉스 에테르나':1,'배쉬':1,'화이어 볼':1};
   const cast=name=>{if(G.combatWorld)G.combatWorld.delayMs=0;G.pendingManualOverride={type:'skill',name};processTurn();for(let i=0;i<12&&G.combatWorld?.cast;i++)processTurn();}; // 앞 스킬의 대기는 지난 것으로 본다
   cast('마법력 증폭');
   for(let i=0;i<12&&G.combatWorld?.cast;i++)processTurn();
   cast('렉스 에테르나');
   const ready=!!p.statusEffects.ampMagic&&!!p.statusEffects.lexAeterna;
   const dummy=enemy();
   DB.skills['배쉬'].effect(p,calcStats(),dummy,1);
   const baseline=dummy.maxHp-dummy.currentHp;
   const before=t.currentHp;
   cast('배쉬');
   const physical=[!!p.statusEffects.ampMagic,!!p.statusEffects.lexAeterna,before-t.currentHp];
   cast('화이어 볼');
   const spent=!p.statusEffects.ampMagic;
   p.statusEffects={safetyWall:{count:1,turns:8}};
   t.atkDelay=1000;t.attackMs=999;
   processTurn();
   const blocked=!p.statusEffects.safetyWall;
   p.statusEffects={safetyWall:{count:3,turns:1}};
   now+=1000;procPlayerStatusTick(p);
   const expired=!p.statusEffects.safetyWall;
   G.battles=[];p.statusEffects={safetyWall:{turns:8,count:3},spiritSphere:3,blessing:{turns:32},poison:{turns:4}};
   updateUI();
   return {times,ready,physical,baseline,spent,blocked,expired};
  }finally{Date.now=clock;Math.random=random}
 });
 console.log(results);
 const wall=page.locator('[data-effect="safetyWall"]');
 await wall.tap();
 await page.evaluate(()=>renderStatusHUD());
 for(const [width,height] of [[390,844],[320,568]]){
  await page.setViewportSize({width,height});
  const info=wall.locator('.buff-label');
  assert.match(await info.innerText(),/3회 · 8초 남음/);
  const rect=await info.boundingBox();
  assert(rect&&rect.x>=0&&rect.x+rect.width<=width&&rect.y>=0&&rect.y+rect.height<=height);
  assert(await info.evaluate(el=>{
   const r=el.getBoundingClientRect();
   const hud=document.querySelector('#buff-hud'), prev=el.style.pointerEvents;
   el.style.pointerEvents='auto';
   const visible=hud.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2));
   el.style.pointerEvents=prev;
   return visible;
  }));
  if(process.env.STATUS_SCREEN){
   await page.waitForFunction(()=>!document.querySelector('#notif-area .notif,.dmg-float'));
   await page.screenshot({path:process.env.STATUS_SCREEN+width+'.png'});
  }
 }
 assert.equal(await page.locator('.buff-icon.expiring').count(),1);
 assert.equal(await page.locator('[data-effect="spiritSphere"] .buff-turns').innerText(),'×3');
 assert.deepEqual(results.times,Array(4).fill([1,84,400,false]));
 assert(results.ready&&results.spent&&results.blocked&&results.expired);
 assert.deepEqual(results.physical.slice(0,2),[true,false]);
 assert.equal(results.physical[2],results.baseline*2);
 assert.deepEqual(errors,[]);
 }finally{await browser.close()}
})();
