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
  const read=()=>[p.sp,p.inventory[item]||0,!!G.combatWorld?.skidTrap];
  function setup(distance,lv=5){
   Object.assign(G,{autoHunt:false,combatWorld:null,combatRecord:null,cooldowns:{},pendingManualOverride:null});
   Object.assign(p,{job:'헌터',baseLv:75,jobLv:45,skills:{[place]:lv,[remove]:1,[spring]:5,'팔콘 수련':1},
    equip:{},inventory:{[item]:2},hotbar:{},statusEffects:{},options:{huntStyle:'immediate',hpPotPct:0,spPotPct:0}});
   G.battles=[createCombatMonster('82',DB.monsters['82'],{hp:90000,currentHp:90000,flee:100,distance,range:1,statusEffects:{},inflict:[]})];
   const s=calcStats();p.hp=p.maxHp=s.maxHp;p.sp=100;p.maxSp=s.maxSp;
   $('game-log').replaceChildren();
   return G.battles[0];
  }
  function step(){processTurn();clearTimeout(G.huntTimer);updateUI()}
  const r={manual:[canAutoSkill(remove),canAutoSkill(spring)],hits:[]};
  for(let lv=1;lv<=5;lv++){
   const m=setup(1,lv), other=createCombatMonster('1',DB.monsters['1'],{currentHp:80,flee:90,distance:1});
   G.battles.push(other);useSkill(place);
   r.hits.push([m.distance,m.flee,other.distance,other.flee,...read()]);
  }
  r.hitLog=$('game-log').innerText;
  const boss=setup(1);boss.bossType=true;useSkill(place);r.immune=[boss.distance,$('game-log').innerText];
  setup(6);useSkill(remove);useSkill(spring);r.empty=read();
  useSkill(place);r.installed=read();
  saveLocal();saveLocal();r.saved=[p.inventory[item],slots[activeSlot].inventory[item]];
  G.cooldowns={};useSkill(place);r.duplicate=read();
  useSkill(remove);r.returned=read();saveLocal();r.savedAfter=slots[activeSlot].inventory[item];G.cooldowns={};useSkill(remove);r.twice=read();
  setup(5);useSkill(place);delete p.skills['팔콘 수련'];useSkill(spring);r.noFalcon=read();
  p.skills['팔콘 수련']=1;useSkill(spring);r.destroyed=read();
  setup(6);useSkill(place);G.combatWorld.skidTrap.until=Date.now()-1;useSkill(remove);r.expired=read();
  setup(6);useSkill(place);finishCombatRecord('flee');finishCombatRecord('flee');r.end=read();
  setup(6);p.inventory={};useSkill(place);r.noItem=read();
  setup(6);G.battles=[];useSkill(place);r.noTarget=read();
  const m=setup(2);G.autoHunt=true;p.hotbar={q:{type:'skill',name:place}};renderHotbar();step();
  r.auto=[m.distance,m.flee,...read(),$('game-log').innerText];
  setup(25);G.autoHunt=true;useSkill(place);step();
  r.waiting=$('action-status').innerText;
  useSkill(remove);step();r.queued=read();
  return r;
 });
 console.log(result);
 assert.deepEqual(result.saved,[1,2]);assert.equal(result.savedAfter,2);
 assert.deepEqual(result.manual,[false,false]);
 assert.deepEqual(result.hits,[7,8,9,10,11].map(d=>[d,100,1,90,90,1,false]));
 assert.match(result.hitLog,/10칸 밀림 · 거리 1 → 11/);
 assert.equal(result.immune[0],1);assert.match(result.immune[1],/밀려나지 않음/);
 for(const k of ['empty','noTarget'])assert.deepEqual(result[k],[100,2,false],k);
 for(const k of ['installed','duplicate','noFalcon'])assert.deepEqual(result[k],[90,1,true],k);
 for(const k of ['returned','twice','queued'])assert.deepEqual(result[k],[85,2,false],k);
 for(const k of ['expired','end'])assert.deepEqual(result[k],[90,2,false],k);
 assert.deepEqual(result.noItem,[100,0,false]);
 assert.deepEqual(result.destroyed,[80,1,false]);
 assert.deepEqual(result.auto.slice(0,5),[11,100,90,1,false]);
 assert.match(result.auto[5],/10칸 밀림/);
 assert.match(result.waiting,/스키드 트랩 대기/);
 assert.deepEqual(errors,[]);
 if(process.env.LOG_PROOF){
  await page.waitForSelector('.notif',{state:'detached'});
  await page.screenshot({path:process.env.LOG_PROOF+'/skid.png'});
 }
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
