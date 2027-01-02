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
  setup('소드맨',[]);
  updateUI();
  for(let i=0;i<3;i++)processTurn();
  const hits=G.combatRecord.rawEvents.filter(x=>x.type==='damage_dealt');
  const run=gl.querySelector('.attack-run');
  const grouped=run?.querySelector('summary').textContent;
  const rows=run?.querySelectorAll('div').length;
  const sum=hits.reduce((a,b)=>a+b.amount,0);
  setLogFilter('lf-battle',document.querySelector('[data-lf="lf-battle"]'));
  if(!run.open||!run.querySelector('div').offsetHeight)throw Error('평타가 기본 화면에서 접힘');
  run.querySelector('summary').click();
  if(run.open)throw Error('평타 접기 실패');
  run.querySelector('summary').click();
  if(!run.open||!run.querySelector('div').offsetHeight) throw Error('개별 공격 펼치기 실패');
  setLogFilter('',document.querySelector('[data-lf=""]'));
  p.statusEffects={stun:{turns:5,max:5}};
  p._badAt=now;
  processTurn();processTurn();
  const blocked=gl.innerText.split('행동할 수 없습니다').length-1;
  p.hp=30;p.baseExp=2;
  p.statusEffects={bleeding:{max:120,turns:111}};
  p._badAt=p._lastStatusTickAt=now-1000;
  recordCombatEvent('damage_taken',{monster:'이전 공격자',amount:1});
  processTurn();
  const bleed=gl.innerText;
  const death=p.combatRecords.at(-1).incidents.find(x=>x.type==='death');
  gl.replaceChildren();
  logResetState();
  setup('소드맨',[],{freeze:{turns:5,max:5}},{provoked:true,atk:200,hit:500,atkDelay:500});
  p.hp=12;p.baseExp=2;
  processTurn();
  const summary=gl.innerText;
  Math.random=random;
  return {grouped,rows,sum,blocked,bleed,death,summary};
 });
 console.log(results);
 await page.click('[data-lf="lf-battle"]');
 assert.match(await page.innerText('#hp-text'),/^1\//);
 const battle=await page.innerText('#game-log');
 if(process.env.LOG_SCREEN){
  await page.waitForSelector('.notif',{state:'detached'});
  await page.screenshot({path:process.env.LOG_SCREEN});
 }
 assert.equal(results.rows,3);
 assert.ok(results.grouped.includes('3회 · 총 '+results.sum+' 피해'));
 assert.equal(results.blocked,1);
 assert.match(results.bleed,/출혈 · 500 피해/);
 assert.doesNotMatch(results.bleed,/이전 공격자/);
 assert.equal(results.death.action,'bleeding');
 for(const text of [battle,results.summary]){
  assert.match(text,/쓰러짐 · 마을 귀환/);
  assert.match(text,/마지막 피격 · 포링 · 187 피해\s+HP 12 → 0/);
  assert.match(text,/당시 상태 · 빙결/);
  assert.match(text,/경험치 손실 -2 EXP/);
 }
 assert.deepEqual(errors,[]);
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
