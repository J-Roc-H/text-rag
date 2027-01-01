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
 await page.click('.char-slot');await page.click('#stage-go');await page.fill('#nn','전직시험');
 await page.click('#modal-actions .ok');await page.waitForSelector('#app');
 const result=await page.evaluate(()=>{
  closeModal();
  const p=G.player,rand=Math.random;
  Math.random=()=>0.2;
  function setup(job,weapon,name,lv,extra={}){
   Object.assign(G,{autoHunt:false,battles:[],combatWorld:null,combatRecord:null,skillTiers:null,cooldowns:{},pendingManualOverride:null});
   Object.assign(p,{job,baseLv:70,jobLv:40,skills:{[name]:lv},equip:{무기:weapon},hotbar:{q:{type:'skill',name}},
    int:40,dex:40,agi:15,str:30,luk:30,vit:20,inventory:{화살:10},statusEffects:{},
    options:{huntStyle:'immediate',hpPotPct:0,spPotPct:0}});
   const mob=createCombatMonster('1',DB.monsters['1'],{hp:90000,currentHp:90000,maxHp:90000,atkDelay:50000,inflict:[],distance:1,statusEffects:{},...extra});
   G.battles=[mob];
   const s=calcStats();
   p.hp=p.maxHp=s.maxHp;p.sp=100;p.lastSpRegenTime=Date.now();
   return mob;
  }
  function step(){processTurn();clearTimeout(G.huntTimer);}
  const r={};
  for(const [job,weapon,name] of [['나이트','스피어','피어스'],['어쌔신','쥬르','소닉 블로우']]){
   setup(job,'나이프',name,10);
   useSkill(name);
   const manual=p.sp;
   step();
   const auto=p.sp;
   const m=setup(job,weapon,name,10);
   step();
   r[name]=[manual,auto,p.sp,m.currentHp<90000];
  }
  const sonic=DB.skills['소닉 블로우'];
  function strike(accel){
   const target=setup('어쌔신','쥬르','소닉 블로우',10,{def:0,softDef:0});
   p.skills['소닉 가속']=accel;
   const stats=calcStats();
   sonic.effect(p,stats,target,10);
   return 90000-target.currentHp;
  }
  r.sonic=[strike(0),strike(1)];
  const rates={hit:100};
  Math.random=()=>0.4;
  const evasive={flee:150,statusEffects:{}};
  r.hit=[meleeSkillHits(rates,evasive),meleeSkillHits(rates,evasive,50)];
  Math.random=()=>0;
  const hammer=setup('블랙스미스','액스','해머폴',5);
  const far={...hammer,distance:4,statusEffects:{}};
  G.battles.push(far);
  step();
  r.hammer=[p.sp,hammer.currentHp,!!hammer.statusEffects.stun,!!far.statusEffects.stun];
  setup('프리스트','스태프','턴 언데드',10);
  step();
  r.notUndead=[p.sp,!!G.combatWorld.cast];
  const undead=setup('프리스트','스태프','턴 언데드',10,{element:'불사속성',bossType:'보스형',elementLv:1});
  const fail=elemDmg(DB,'성속성',undead,70+calcStats().int+100);
  step();step();
  r.undead=[p.sp,90000-undead.currentHp===fail,G.combatWorld.delayMs];
  const falcon=setup('헌터','그레이트보우','블리츠 비트',5);
  p.skills['팔콘 수련']=1;p.skills['스틸 크로우']=10;
  const other={...falcon,distance:2,statusEffects:{}};
  G.battles.push(other);
  for(let i=0;i<6&&p.sp===100;i++)step();
  const s=calcStats();
  const expected=(140+2*Math.floor(s.int/2)+2*Math.floor(s.dex/10))*5;
  r.blitz=[p.sp,p.inventory.화살,90000-falcon.currentHp===expected,falcon.currentHp===other.currentHp];
  setup('헌터','그레이트보우','블리츠 비트',5);
  p.skills['팔콘 수련']=1;p.hotbar={};p.jobLv=9;
  G.battles.push({...G.battles[0],distance:2,statusEffects:{}});
  step();
  r.passive=[p.sp,p.inventory.화살,...G.combatRecord.rawEvents.filter(e=>e.action==='falcon').map(e=>e.amount)];
  const wizard=setup('위저드','스태프','유피텔 썬더',10);
  step();
  const time=G.combatWorld.cast?.left;
  for(let i=0;i<10&&G.combatWorld.cast;i++)step();
  r.wind=[time>0,p.sp,wizard.currentHp<90000,G.combatWorld.delayMs,wizard.distance>1];
  Math.random=rand;
  return r;
 });
 console.log(result);
 assert.deepEqual(result.피어스,[100,100,93,true]);
 assert.deepEqual(result['소닉 블로우'],[100,100,66,true]);
 assert.ok(Math.abs(result.sonic[1]-result.sonic[0]*1.1)<2);
 assert.deepEqual(result.hit,[false,true]);
 assert.deepEqual(result.hammer,[90,90000,true,false]);
 assert.deepEqual(result.notUndead,[100,false]);
 assert.deepEqual(result.undead,[80,true,3000]);
 assert.deepEqual(result.blitz,[78,10,true,true]);
 assert.equal(result.passive.length,4);
 assert.deepEqual(result.passive.slice(0,2),[100,9]);
 assert.equal(result.passive[2],result.passive[3]);
 assert.deepEqual(result.wind,[true,53,true,0,true]);
 assert.deepEqual(errors,[]);
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
