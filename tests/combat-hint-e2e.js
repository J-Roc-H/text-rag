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
 await page.click('.char-slot');await page.click('#stage-go');await page.fill('#nn','전투시험');
 await page.click('#modal-actions .ok');await page.waitForSelector('#app');
 const results=await page.evaluate(()=>{
  closeModal();
  const p=G.player, random=Math.random;
  const now=Date.now();

  Math.random=()=>0.5;
  function setup(job,names,statusEffects={},extra={}){
   Object.assign(G,{autoHunt:false,cooldowns:{},combatWorld:null,combatRecord:null,skillTiers:null,pendingManualOverride:null});
   Object.assign(p,{job,baseLv:30,jobLv:21,agi:20,dex:30,vit:12,str:6,int:6,luk:6,
    equip:{},inventory:{},skills:Object.fromEntries(names.map(n=>[n,1])),statusEffects,
    hotbar:Object.fromEntries(names.map((name,i)=>['qwe'[i],{type:'skill',name}])),
    options:{huntStyle:'immediate',hpPotPct:0,spPotPct:0}});
   G.battles=[createCombatMonster('1',DB.monsters['1'],{hp:90000,currentHp:90000,maxHp:90000,distance:1,statusEffects:{},atkDelay:9000,inflict:[],...extra})];
   const s=calcStats();p.hp=p.maxHp=s.maxHp;p.sp=60;p.lastSpRegenTime=now;
  }
  const gl=$('game-log');
  gl.replaceChildren();
  logResetState();
  function step(){
   processTurn();clearTimeout(G.huntTimer);
   G.autoHunt=true;
   updateUI();updateActionStatus();
   G.autoHunt=false;
   return document.querySelector('.skill-hint')?.textContent||'';
  }
  const r={};
  setup('팔라딘',['쉴드 체인'],{},{flee:999});
  updateUI();
  r.shield=step();step();
  r.miss=gl.querySelector('.miss')?.textContent;
  r.repeat=gl.querySelector('.log-repeat')?.textContent;
  p.equip.방패='버클러';
  r.clear=step();
  setup('소드맨',['배쉬'],{silence:{turns:5,max:5}});
  r.silence=step();delete p.statusEffects.silence;r.unsilenced=step();
  setup('크리에이터',['애시드 데몬스트레이션'],{},{vit:40});
  p.inventory={'염산병':1};
  r.material=step();
  setup('프로페서',['화이어 볼트'],{},{element:'화속성',elementLv:4});
  r.immune=step();
  G.battles[0].entityId='other';G.autoHunt=true;updateActionStatus();G.autoHunt=false;
  r.other=!!document.querySelector('.skill-hint');
  setup('프로페서',['화이어 볼트','콜드 볼트'],{},{element:'화속성',elementLv:4});
  r.alternate=step();
  setup('마법사',['화이어 볼트'],{},{flee:999});
  p.skills['화이어 볼트']=10;p.sp=10;
  r.sp=step();
  G.autoHunt=true;renderHotbar();updateActionStatus();
  r.hotbar=getComputedStyle(document.querySelector('#hb-slot-q .hb-icon'),'::after').content;
  Math.random=random;
  return r;
 });
 console.log(results);
 await page.click('[data-lf="lf-battle"]');
 if(process.env.HINT_SCREEN){
  await page.waitForSelector('.notif',{state:'detached'});
  await page.screenshot({path:process.env.HINT_SCREEN});
 }
 assert.match(results.shield,/방패/);
 assert.match(results.miss,/포링에게 빗나감 · 평타 명중 \d+%/);
 assert.match(results.silence,/침묵/);
 assert.equal(results.unsilenced,'');
 assert.equal(results.repeat,'×2');
 assert.equal(results.clear,'');
 assert.match(results.material,/화염병 1개 부족/);
 assert.match(results.immune,/통하지 않음/);
 assert.equal(results.other,false);
 assert.equal(results.alternate,'');
 assert.match(results.sp,/SP 2 부족/);
 assert.match(results.hotbar,/SP 부족/);
 assert.deepEqual(errors,[]);
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
