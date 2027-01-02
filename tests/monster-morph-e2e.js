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
  Math.random=()=>0.01;
  const setupMorph=id=>{
    const m=setup(id,1,e=>e.morph);
    m.hp=m.maxHp=DB.monsters[id].hp;
    m.currentHp=Math.floor(m.hp*0.09);
    return m;
  };
  const soil=setupMorph(251);
  step();
  const casting=soil._cast?.left===5000;
  if(soil._cast) soil._cast.left=1;
  step();
  const split=G.battles.length===2&&soil.currentHp<soil.hp&&G.battles[1].currentHp===soil.hp&&!G.battles[1].isSlave&&soil._skillCd['변신']>soil._clock;
  const cube=setupMorph(165);
  cube.focused=true;
  const key=cube.entityId;
  step();
  const entity=G.combatWorld.entities[key];
  const becameLude=cube.sourceId==='515'&&cube.entityId===key&&cube.focused&&cube.currentHp===3214&&cube.drops===DB.monsters[515].drops&&entity.sourceId==='515'&&entity.name==='루드'&&!cube._skillCd;
  const lude=setupMorph(515);
  step();
  const becameCube=lude.sourceId==='165'&&lude.currentHp===4559&&G.battles.length===1;
  const boss=setupMorph(168);
  const seq=[0.9,0.1];
  boss.statusEffects.quagmire=3;boss._origLv=boss.lv;boss.lv-=6;
  lastSkillMatchup.set(boss,{});
  castMobSelf(boss,boss.inflict[0],log,()=>seq.shift());
  const child=G.battles[1];
  const independent=boss.sourceId==='165'&&child?.sourceId==='515'&&!child.isSlave&&child.entityId!==boss.entityId&&boss.statusEffects.quagmire===3&&boss.lv===DB.monsters[165].lv-6&&!lastSkillMatchup.has(boss);
  const record=G.combatRecord.rawEvents;
  const noKill=record.filter(e=>e.type==='monster_morph').length===1&&!record.some(e=>e.type==='kill');
  Math.random=orig;G.autoHunt=false;updateUI();logJumpToBottom();
  return {casting,split,becameLude,becameCube,independent,noKill,log:logText()};
 });
 console.log(r);
 for(const [k,v] of Object.entries(r)) if(k!=='log') assert.equal(v,true,k);
 assert.match(r.log,/디스가이즈 → 큐브.*HP.*루드 1마리 추가 등장/);
 assert.match(r.log,/식양 본체 HP.*유지.*식양 1마리 추가 등장/);
 assert.deepEqual(errors,[]);
 if(process.env.LOG_PROOF){await page.waitForSelector('.notif',{state:'detached'});await page.screenshot({path:process.env.LOG_PROOF+'/mob-morph.png'})}
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
