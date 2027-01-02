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
  const p=G.player,orig=Math.random;
  Math.random=()=>0.1;
  Object.assign(p,{job:'검사',baseLv:85,jobLv:50,agi:40,dex:80,str:30,equip:{},inventory:{},skills:{},hotbar:{},statusEffects:{},options:{huntStyle:'immediate',hpPotPct:0,spPotPct:0}});
  const s=calcStats();p.hp=p.maxHp=s.maxHp;p.sp=p.maxSp=s.maxSp;
  const logText=()=>$('game-log').innerText;
  const step=()=>{processTurn();clearTimeout(G.huntTimer);updateUI()};
  function setup(id,d,select){
   Object.assign(G,{autoHunt:true,combatWorld:null,combatRecord:null,skillTiers:null,cooldowns:{},pendingManualOverride:null});
   const base=DB.monsters[id];
   const m=createCombatMonster(id,base,{currentHp:90000,hp:90000,maxHp:90000,range:1,distance:d,provoked:true,atkDelay:500,hit:999,atk:10,statusEffects:{},inflict:base.inflict.filter(select).map(e=>({...e,rate:100}))});
   G.battles=[m];ensureCombatRecord();ensureCombatWorld();return m;
  }
  setLogFilter('lf-battle',document.querySelector('[data-lf="lf-battle"]'));
  $('game-log').replaceChildren();
  Math.random=()=>0.5;
  function runner(id,d,hp){
    const m=setup(id,d,e=>e.escape);
    m.currentHp=hp;
    return m;
  }
  const fly=runner(283,4,1800);
  const pick=(m,chase)=>rollMobInflict(m,chase,()=>0.5,{mobs:G.battles});
  const above=!pick(fly,true);
  fly.currentHp=1799;fly._clock=1000; // 추격 기술의 다음 판정 시점
  const chosen=pick(fly,true), low=chosen?.escape===7;
  if(!low) throw Error('베르제브브 HP 1% 구간 도주 누락');
  const archer={attackRange:12,aspdDelay:700};
  escapeMonster(fly,evaluateMonsterAi(fly),archer,G.combatWorld,log,chosen);
  const boss=fly.distance===11&&!fly._escape&&G.battles.includes(fly);
  const dog=runner(279,1,27000);
  const move=()=>escapeMonster(dog,evaluateMonsterAi(dog),{attackRange:1,aspdDelay:280},G.combatWorld,log,dog._escape?null:pick(dog,false));
  move();
  const partial=dog.distance===3&&dog._escape?.left===5;
  dog.statusEffects.ankle=3;
  move();
  const blocked=dog.distance===3&&!dog._escape&&!pick(dog,false);
  const santa=runner(204,1,90000), key=santa.entityId, hp=p.hp;
  step();
  for(let i=0;i<5&&santa._escape;i++) step();
  const escape=G.combatRecord.rawEvents.filter(e=>e.type==='monster_escape');
  const seven=escape.reduce((sum,e)=>sum+e.to-e.from,0)===7;
  const retained=santa.entityId===key&&G.battles.includes(santa)&&!santa._escape&&p.hp===hp;
  for(let i=0;i<8&&santa.distance>1;i++) step();
  const caught=santa.distance===1&&!monsterAlert(santa,evaluateMonsterAi(santa));
  const before=santa.currentHp;
  step();
  const repeat=santa.currentHp<before&&santa.distance>1;
  Math.random=orig;G.autoHunt=false;updateUI();logJumpToBottom();
  return {above,low,boss,partial,blocked,seven,retained,caught,repeat,log:logText()};
 });
 console.log(r);
 for(const [k,v] of Object.entries(r)) if(k!=='log') assert.equal(v,true,k);
 assert.match(r.log,/베르제브브 도주 완료.*4 → 11칸.*사거리 안/);
 assert.match(r.log,/헬 푸들 도주 중단.*이동 제한.*거리 3칸 유지/);
 assert.match(r.log,/추격.*안토니오/);
 assert.deepEqual(errors,[]);
 if(process.env.LOG_PROOF){await page.waitForSelector('.notif',{state:'detached'});await page.screenshot({path:process.env.LOG_PROOF+'/mob-escape.png'})}
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
