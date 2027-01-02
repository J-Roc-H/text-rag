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
 await page.click('.char-slot');await page.click('#stage-go');await page.fill('#nn','탐지시험');
 await page.click('#modal-actions .ok');await page.waitForSelector('#app');
 const r=await page.evaluate(()=>{
  closeModal();G.currentMap='prt_fild08';
  const p=G.player, D='디텍팅',S='사이트',H='하이딩',box='햇빛의 상자',out={};
  const logs=()=>$('game-log').innerText,info=()=>$('mon-list').innerText;
  const spell=(id,n)=>DB.monsters[id].inflict.find(e=>e.skill===n);
  function monster(id,distance){
   return createCombatMonster(id,DB.monsters[id],{hp:10000,currentHp:4000,maxHp:10000,distance,range:1,atkDelay:90000,statusEffects:{},inflict:[]});
  }
  function setup(distance=1,lv=4){
   Object.assign(G,{autoHunt:false,combatWorld:null,combatRecord:null,skillTiers:null,cooldowns:{},pendingManualOverride:null,itemCooldowns:{}});
   Object.assign(p,{job:'헌터',baseLv:75,jobLv:45,int:90,dex:150,agi:20,str:80,skills:{[D]:lv,'팔콘 수련':1,[S]:1,'배쉬':10},
    equip:{},inventory:{[box]:1},hotbar:{},statusEffects:{},options:{huntStyle:'immediate',hpPotPct:0,spPotPct:0}});
   const m=monster('13',distance);G.battles=[m];
   const s=calcStats();p.hp=p.maxHp=s.maxHp;p.sp=100;p.maxSp=s.maxSp;
   $('game-log').replaceChildren();renderHotbar();return m;
  }
  function hide(m){castMobSelf(m,spell('13',H),log);updateUI()}
  function cast(name){G.autoHunt=true;useSkill(name);step();G.autoHunt=false}
  function step(){processTurn();clearTimeout(G.huntTimer);updateUI()}
  let m=setup();m.inflict=[{...spell('13',H),rate:100}];m.atkDelay=500;G.autoHunt=true;
  step();step();out.live=[m.conceal?.skill,info(),logs()];
  const before=m.currentHp;step();out.noAttack=m.currentHp===before;
  m.inflict=[];m.conceal.until=0;step();out.expired=!m.conceal;
  m=setup(2);hide(m);useSkill('배쉬');out.block=[p.sp,m.currentHp,logs()];
  p.equip={'투구_상단':'햇 [1] <마야 퍼플>'};updateUI();out.card=[info(),!!m.conceal,!!calcStats().itemEffects.combat.intravision];
  p.equip={};updateUI();out.off=info();useItem(box);updateUI();out.box=[info(),!!m.conceal,p.statusEffects.intravision?.turns];
  p.statusEffects.intravision.turns=1;p._lastStatusTickAt=Date.now()-1100;procPlayerStatusTick(p);updateUI();out.boxExpired=info();
  cast(S);out.sight=[!!m.conceal,p.sp,p.statusEffects.sight?.turns];
  hide(m);step();out.pulse=!m.conceal;
  out.ranges=[];
  for(let lv=1;lv<=4;lv++){
   m=setup(2+2*lv,lv);hide(m);cast(D);const outside=p.sp;
   m.distance--;cast(D);out.ranges.push([outside,p.sp,!!m.conceal]);
  }
  m=setup(2);hide(m);delete p.skills['팔콘 수련'];cast(D);out.noFalcon=[p.sp,!!m.conceal];
  m=setup();m.currentHp=1;hide(m);const other=monster('1',1);other.currentHp=1;m.currentHp=1;G.battles.push(other);
  const random=Math.random;Math.random=()=>0.1;cast('배쉬');Math.random=random;
  out.mixed=[G.battles.length,G.battles[0]===m,!!m.conceal,logs()];
  m=setup(5);hide(m);p.hotbar={q:{type:'skill',name:D}};G.autoHunt=true;step();out.auto=[p.sp,!!m.conceal,logs()];step();out.noRepeat=p.sp;
  m=setup();m.atkDelay=500;castMobSelf(m,spell('67','클로킹'),log);step();out.cloak=[!m.conceal,logs()];
  m=setup(4);G.battles=[];useSkill(S);G.battles=[m];castMobSelf(m,spell('91','투명화'),log);out.far=!!m.conceal;m.distance=3;step();out.near=!m.conceal;
  m=setup(6);hide(m);p.equip={'투구_상단':'햇 [1] <마야 퍼플>'};G.autoHunt=true;updateUI();
  return out;
 });
 console.log(r.sight,r.far,r.near,r.ranges,r.live,r.card,r.mixed,r.auto);
 assert.equal(r.live[0],'하이딩');assert.doesNotMatch(r.live[1],/스모키|피해 계산|4000/);assert.match(r.live[1],/은신/);
 assert.ok(r.noAttack&&r.expired);assert.deepEqual(r.block.slice(0,2),[100,4000]);
 assert.ok(r.card[1]&&r.card[2]);assert.match(r.card[0],/스모키 2칸/);assert.doesNotMatch(r.card[0],/피해 계산/);
 assert.ok(r.far&&r.near);assert.doesNotMatch(r.off+r.boxExpired,/스모키/);assert.match(r.card[0],/위치 감지/);
 assert.match(r.box[0],/스모키 2칸/);assert.deepEqual(r.box.slice(1),[true,30]);
 assert.deepEqual(r.sight,[false,90,10]);assert.ok(r.pulse);
 assert.deepEqual(r.ranges,Array(4).fill([100,92,false]));assert.deepEqual(r.noFalcon,[100,true]);
 assert.deepEqual(r.mixed.slice(0,3),[1,true,true]);assert.deepEqual(r.auto.slice(0,2),[92,false]);assert.equal(r.noRepeat,92);
 assert.ok(r.cloak[0]);assert.deepEqual(errors,[]);
 if(process.env.LOG_PROOF){
  await page.waitForSelector('.notif',{state:'detached'});
  await page.screenshot({path:process.env.LOG_PROOF+'/conceal.png'});
 }
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
