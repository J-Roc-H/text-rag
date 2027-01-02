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
  const p=G.player,R='매직 로드',B='스펠 브레이커',C='캐스트 캔슬',F='화이어 볼트';
  const spells=Object.values(DB.monsters).flatMap(m=>m.inflict||[]);
  const bolt=spells.find(e=>e.skill==='파이어 볼트'&&e.hits===3&&e.cast);
  const ground=spells.find(e=>e.skill==='스톰 가스트'&&e.cast);
  const logText=()=>$('game-log').innerText;
  function setup(name,lv=5){
   Object.assign(G,{autoHunt:true,combatWorld:null,combatRecord:null,skillTiers:null,cooldowns:{},pendingManualOverride:null});
   Object.assign(p,{job:'세이지',baseLv:75,jobLv:45,int:75,agi:1,dex:1,equip:{},inventory:{},skills:{[name]:lv},
    hotbar:{q:{type:'skill',name}},statusEffects:{},options:{huntStyle:'immediate',hpPotPct:0,spPotPct:0}});
   const m=createCombatMonster('82',DB.monsters['82'],{hp:10000,maxHp:10000,currentHp:9000,distance:1,inflict:[],atkDelay:90000,statusEffects:{}});
   G.battles=[m];const s=calcStats();p.maxHp=s.maxHp;p.hp=p.maxHp-200;p.maxSp=s.maxSp;p.sp=100;
   $('game-log').replaceChildren();renderHotbar();return m;
  }
  function step(){processTurn();clearTimeout(G.huntTimer);updateUI()}
  function cast(m,left=2000,e=bolt){m._cast={e,left,hp:m.currentHp}}
  const out={sp:bolt.spellSp,single:bolt.singleMagic,ground:!!ground.singleMagic,cancels:[],breaks:[],rods:[]};
  for(let lv=1;lv<=5;lv++){
   let m=setup(C,lv);p.skills[F]=10;useSkill(F);step();
   if(!G.combatWorld.cast) throw Error(logText());
   if(lv%2) executeHotbar('q');else useSkill(C);
   out.cancels.push([p.sp,!!G.combatWorld.cast,m.currentHp]);
   m=setup(B,lv);cast(m);const before=p.hp;step();
   out.breaks.push([p.sp,!!m._cast,m.currentHp,p.hp-before]);
   if(lv===5)out.breakLog=logText();
   m=setup(R,lv);cast(m,300);const hp=p.hp;step();
   out.rods.push([p.sp,p.hp-hp]);if(lv===5)out.rodLog=logText();
  }
  let m=setup(C);executeHotbar('q');out.none=[p.sp,logText()];
  p.skills[F]=10;useSkill(F);step();p.sp=1;useSkill(C);out.preserve=[p.sp,G.combatWorld.cast?.name];
  m=setup(B);useSkill(B);out.noBreak=[p.sp,logText()];
  m=setup(B);cast(m,300);executeHotbar('q');step();out.late=[p.sp,logText()];
  m=setup(B);cast(m);executeHotbar('q');cast(m,2500,ground);step();out.swap=[p.sp,!!m._cast,logText()];
  m=setup(B);cast(m);m.bossType=true;
  const random=Math.random;Math.random=()=>0.9;step();Math.random=random;
  out.boss=[p.sp,!!m._cast,logText()];
  m=setup(R);cast(m,300,ground);useSkill(R);step();out.area=[p.sp,logText()];
  m=setup(R,1);cast(m,650);useSkill(R);step();out.expire=[p.sp,logText()];
  m=setup(R);cast(m,300);p.sp=p.maxSp-1;step();out.cap=[p.maxSp-p.sp,logText()];
  m=setup(R);step();out.idle=p.sp;
  m=setup(R);cast(m,300);const other=createCombatMonster('82',DB.monsters['82'],{hp:9000,currentHp:9000,distance:1,inflict:[],atkDelay:90000,statusEffects:{}});
  G.battles.push(other);cast(other,350);step();out.multi=p.sp;
  m=setup(B);m.atkDelay=400;cast(m);executeHotbar('q');step();out.manual=[p.sp,logText()];
  return out;
 });
 console.log('세이지 주문 대응',r.manual,r.rodLog);
 assert.deepEqual([r.sp,r.single,r.ground],[16,true,false]);
 assert.deepEqual(r.cancels,[71,77,83,89,95].map(x=>[x,false,9000]));
 assert.deepEqual(r.breaks,[90,94,98,102,106].map((x,i)=>[x,false,i===4?8800:9000,i===4?100:0]));
 assert.deepEqual(r.rods,[101,104,107,110,114].map(x=>[x,0]));
 assert.match(r.breakLog,/파이어 볼트 차단.*SP \+16/);assert.match(r.rodLog,/파이어 볼트 흡수/);
 assert.equal(r.none[0],100);assert.match(r.none[1],/시전 중인 주문이 없습니다/);
 assert.deepEqual(r.preserve,[1,'화이어 볼트']);
 assert.equal(r.noBreak[0],100);assert.equal(r.late[0],100);assert.match(r.late[1],/차단하기 전에/);
 assert.deepEqual(r.swap.slice(0,2),[100,true]);assert.deepEqual(r.boss.slice(0,2),[90,true]);
 assert.equal(r.area[0],98);assert.doesNotMatch(r.area[1],/피해 0 · SP/);
 assert.equal(r.expire[0],98);assert.match(r.expire[1],/흡수한 마법 없음/);
 assert.equal(r.cap[0],0);assert.match(r.cap[1],/SP \+3\b/);
 assert.equal(r.idle,100);assert.equal(r.multi,130);assert.equal(r.manual[0],106);
 assert.doesNotMatch(r.manual[1],/피격|일반 공격|피했습니다/);
 assert.deepEqual(errors,[]);
 if(process.env.LOG_PROOF){
  await page.waitForSelector('.notif',{state:'detached'});
  await page.screenshot({path:process.env.LOG_PROOF+'/sage-counter.png'});
 }
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
