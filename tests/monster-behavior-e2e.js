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
 await page.click('.char-slot');await page.click('#stage-go');await page.fill('#nn','행동시험');
 await page.click('#modal-actions .ok');await page.waitForSelector('#app');
 const results=await page.evaluate(()=>{
  closeModal();
  const p=G.player, random=Math.random;
  Object.assign(p,{job:'궁수',baseLv:30,jobLv:21,str:10,agi:10,dex:30,int:6,vit:10,luk:1,
    equip:{무기:'그레이트보우'},inventory:{화살:100},skills:{},hotbar:{},statusEffects:{},
    options:{huntStyle:'immediate',hpPotPct:0,spPotPct:0}});
  function reset(mobs){
   Object.assign(G,{battles:mobs,currentMap:'prt_fild01',autoHunt:false,combatRecord:null,combatWorld:null,
     pendingManualOverride:null,cooldowns:{},itemCooldowns:{},skillTiers:null});
   p.hp=p.maxHp=calcStats().maxHp;
  }
  function mob(id,distance,hp=10000){
   return createCombatMonster(id,DB.monsters[id],{distance,currentHp:hp,maxHp:hp,hp,inflict:[],statusEffects:{},
     hit:999,atk:60,atkDelay:800});
  }
  function travel(ms){
   const m=mob('46',6),ai=evaluateMonsterAi(m);
   let attacks=0;
   for(let time=0;time<3600;time+=ms) attacks+=monsterSwings(m,m,monsterAttackTime(m,ai,ms));
   return [m.distance,attacks,m.attackMs];
  }
  try{
   Math.random=()=>0.5;
   const timing=[200,600,1200].map(travel);
   const lure=mob('1',1,1000), passive=mob('1',1), hydra=mob('41',7), far=mob('41',8);
   reset([lure,passive,hydra,far]);
   const hp=p.hp;
   processTurn();
   const first=[lure.provoked,passive.aiState,hydra.distance,hydra.aiState,far.distance,far.aiState,p.hp<hp,counterattackCount(G.battles)];
   passive.currentHp--;
   const group=counterattackCount(G.battles);
   passive.statusEffects.stun=4;
   const held=counterattackCount(G.battles);
   p.options.huntStyle='wait';
   reset([mob('1',1,500)]);
   processTurn();processTurn();
   const shortBow=[p.inventory.화살,$('game-log').innerText.includes('[접근]')];
   p.skills['독수리의 눈']=3; // 대기 중 8칸에서 합류한 적에게도 즉시 발사
   reset([mob('1',1,500)]);
   const counts=[];
   for(let i=0;i<2;i++){
    processTurn();
    // 세 번째 적이 합류한 즉시 한 마리를 처치할 수도 있다.
    counts.push([G.battles.length+G.combatRecord.summary.kills,p.inventory.화살]);
   }
   G.battles.splice(1);
   processTurn();
   counts.push([G.battles.length,p.inventory.화살]);
   reset([mob('1',1,500)]);
   G.currentMap='프론테라';
   processTurn();
   const fallback=p.inventory.화살;
   p.options.huntStyle='immediate';
   reset([mob('1',3),mob('46',5),mob('41',7)]);
   updateUI();
   return {shortBow,timing,first,group,held,counts,fallback};
  }finally{Math.random=random}
 });
 console.log(results);
 if(process.env.AI_SCREEN)await page.screenshot({path:process.env.AI_SCREEN});
 assert.deepEqual(errors,[]);
 assert.deepEqual(results.timing,Array(3).fill([1,2,500]));
 assert.deepEqual(results.first,[true,'idle',7,'engaged',8,'idle',true,2]);
 assert.equal(results.group,3);
 assert.equal(results.held,2);
 assert.deepEqual(results.shortBow,[99,true]);
 assert.deepEqual(results.counts,[[2,99],[3,98],[1,97]]);
 assert.equal(results.fallback,96);
 }finally{await browser.close()}
})();
