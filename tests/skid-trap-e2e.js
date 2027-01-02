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
 await page.click('.char-slot');await page.click('#stage-go');await page.fill('#nn','함정시험');
 await page.click('#modal-actions .ok');await page.waitForSelector('#app');
 const result=await page.evaluate(()=>{
  closeModal();
  const p=G.player, place='스키드 트랩', remove='리무브 트랩', spring='스프링 트랩', item='설치용 트랩';
  G.currentMap='prt_fild08';
  const read=()=>[p.sp,p.inventory[item]||0,!!G.combatWorld?.trap];
  function setup(distance,lv=5){
   Object.assign(G,{autoHunt:true,skillTiers:null,combatWorld:null,combatRecord:null,cooldowns:{},pendingManualOverride:null});
   Object.assign(p,{job:'헌터',baseLv:75,jobLv:45,skills:{[place]:lv,[remove]:1,[spring]:5,'팔콘 수련':1},
    equip:{},inventory:{[item]:2},hotbar:{},statusEffects:{},options:{huntStyle:'immediate',hpPotPct:0,spPotPct:0}});
   G.battles=[createCombatMonster('82',DB.monsters['82'],{hp:90000,currentHp:90000,flee:100,distance,range:1,statusEffects:{},inflict:[]})];
   const s=calcStats();p.hp=p.maxHp=s.maxHp;p.sp=100;p.maxSp=s.maxSp;
   $('game-log').replaceChildren();
   return G.battles[0];
  }
  function cast(name){useSkill(name);step()}
  function step(){processTurn();clearTimeout(G.huntTimer);updateUI()}
  const r={manual:[canAutoSkill(remove),canAutoSkill(spring)],hits:[]};
  for(let lv=1;lv<=5;lv++){
   const m=setup(25,lv), other=createCombatMonster('1',DB.monsters['1'],{currentHp:80,flee:90,distance:25});
   cast(place);G.battles.push(other);m.distance=G.combatWorld.trap.cell+1;springTrap(m);
   r.hits.push([m.distance,m.flee,other.distance,other.flee,...read()]);
  }
  r.hitLog=$('game-log').innerText;
  const boss=setup(25);boss.bossType=true;cast(place);boss.distance=4;springTrap(boss);r.immune=[boss.distance,$('game-log').innerText];
  setup(25);cast(remove);cast(spring);r.empty=read();
  cast(place);r.installed=read();
  saveLocal();saveLocal();r.saved=[p.inventory[item],slots[activeSlot].inventory[item]];
  G.battles[0].distance=25;G.cooldowns={};cast(place);r.duplicate=read();
  cast(remove);r.returned=read();saveLocal();r.savedAfter=slots[activeSlot].inventory[item];G.cooldowns={};cast(remove);r.twice=read();
  setup(25);cast(place);delete p.skills['팔콘 수련'];cast(spring);r.noFalcon=read();
  p.skills['팔콘 수련']=1;cast(spring);r.destroyed=read();
  setup(25);cast(place);G.combatWorld.trap.until=Date.now()-1;cast(remove);r.expired=read();
  setup(25);cast(place);finishCombatRecord('flee');finishCombatRecord('flee');r.end=read();
  setup(25);p.inventory={};cast(place);r.noItem=read();
  setup(25);G.battles=[];G.autoHunt=false;useSkill(place);r.noTarget=read();
  const m=setup(25);G.autoHunt=true;p.hotbar={q:{type:'skill',name:place}};renderHotbar();step();m.distance=4;springTrap(m);
  r.auto=[m.distance,m.flee,...read(),$('game-log').innerText];
  setup(25);G.autoHunt=true;cast(place);
  r.waiting=$('action-status').innerText;
  cast(remove);r.queued=read();
  return r;
 });
 console.log(result);
 assert.deepEqual(result.saved,[1,2]);assert.equal(result.savedAfter,2);
 assert.deepEqual(result.manual,[false,false]);
 assert.deepEqual(result.hits,[10,11,12,13,14].map(d=>[d,100,25,90,90,1,false]));
 assert.match(result.hitLog,/10칸 밀려났습니다/);
 assert.equal(result.immune[0],4);assert.match(result.immune[1],/밀려나지 않습니다/);
 for(const k of ['empty','noTarget'])assert.deepEqual(result[k],[100,2,false],k);
 for(const k of ['installed','duplicate','noFalcon'])assert.deepEqual(result[k],[90,1,true],k);
 for(const k of ['returned','twice','queued'])assert.deepEqual(result[k],[85,2,false],k);
 for(const k of ['expired','end'])assert.deepEqual(result[k],[90,2,false],k);
 assert.deepEqual(result.noItem,[100,0,false]);
 assert.deepEqual(result.destroyed,[80,1,false]);
 assert.deepEqual(result.auto.slice(0,5),[14,100,90,1,false]);
 assert.match(result.auto[5],/10칸 밀려났습니다/);
 assert.match(result.waiting,/스키드 트랩 대기/);
 assert.deepEqual(errors,[]);
 if(process.env.LOG_PROOF){
  await page.waitForSelector('.notif',{state:'detached'});
  await page.screenshot({path:process.env.LOG_PROOF+'/skid.png'});
 }
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
