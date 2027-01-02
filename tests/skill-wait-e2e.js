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
 await page.click('.char-slot');await page.click('#stage-go');await page.fill('#nn','스킬시험');
 await page.click('#modal-actions .ok');await page.waitForSelector('#app');
 const results=await page.evaluate(()=>{
  closeModal();
  const p=G.player, clock=Date.now, random=Math.random;
  let now=clock();
  Date.now=()=>now;
  Math.random=()=>0.5;
  function setup(job,names,statusEffects={},extra={}){
   Object.assign(G,{autoHunt:false,cooldowns:{},combatWorld:null,combatRecord:null,skillTiers:null,pendingManualOverride:null});
   Object.assign(p,{job,baseLv:30,jobLv:21,agi:20,dex:30,vit:12,str:6,int:6,luk:6,
    equip:{},inventory:{},skills:Object.fromEntries(names.map(n=>[n,1])),statusEffects,
    hotbar:Object.fromEntries(names.map((name,i)=>['qwe'[i],{type:'skill',name}])),
    options:{huntStyle:'immediate',hpPotPct:0,spPotPct:0}});
   G.battles=[createCombatMonster('1',DB.monsters['1'],{currentHp:90000,maxHp:90000,distance:1,statusEffects:{},atkDelay:9000,inflict:[],...extra})];
   const s=calcStats();p.hp=p.maxHp=s.maxHp;p.sp=60;p.lastSpRegenTime=now;
  }
  function turn(){processTurn();clearTimeout(G.huntTimer);return 60-p.sp;}
  setup('소드맨',['배쉬']);
  const first=turn();
  const interval=calcStats().aspdDelay;
  now+=interval-200;
  useSkill('배쉬');
  renderHotbar();
  const early=60-p.sp;
  now+=200;
  p.lastSpRegenTime=now; // 자연 회복과 사용 비용을 분리한다.
  const ready=turn();
  setup('프리스트',['리커버리'],{poison:10});
  turn();
  now+=1800;
  const fixed=G.combatWorld.delayMs;
  setup('도둑',['스틸'],{},{_stolen:true});
  const stolen=turn();
  setup('프리스트',['슬로우 포이즌','리커버리']);
  const healthy=turn();
  setup('프리스트',['블레싱','리커버리'],{poison:10});
  turn();
  const cured=!p.statusEffects.poison&&G.combatWorld.delayMs===2000;
  setup('프리스트',['블레싱','리커버리','힐'],{poison:10});
  p.hp=Math.floor(p.maxHp/3);
  turn();
  const healed=G.combatWorld.delayMs===1000&&!!p.statusEffects.poison;
  Date.now=clock;Math.random=random;
  setup('소드맨',['배쉬']);
  G.cooldowns.__flee=30;
  p.hotbar.w={type:'action',name:'도망'};
  G.battles[0].hp=90000;
  useSkill('배쉬');updateUI();
  return {fixed,first,early,ready,stolen,healthy,cured,healed};
 });
 console.log(results);
 if(process.env.SKILL_SCREEN)await page.screenshot({path:process.env.SKILL_SCREEN});
 assert.deepEqual(results,{fixed:2000,first:8,early:8,ready:16,stolen:0,healthy:0,cured:true,healed:true});
 await page.waitForSelector('#hb-slot-q .hb-cd-ov',{state:'detached'});
 assert.equal(await page.textContent('#hb-slot-w .hb-cd-ov'),'30턴');
 assert.deepEqual(errors,[]);
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
