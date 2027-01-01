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
 const shot=async name=>{
  if(process.env.HIT_PROOF)await page.screenshot({path:process.env.HIT_PROOF+'/'+name+'.png'});
 };
 const result=await page.evaluate(()=>{
  closeModal();
  const p=G.player;
  G.currentMap='prt_fild08';
  Object.assign(p,{baseLv:80,job:'기사',jobLv:45,vit:50,dex:40,int:8,agi:10,luk:1,
   equip:{방패:'버클러 [1] <타라프로그>',갑옷:'메일 [1] <소드피쉬>'},hotbar:{},skills:{},statusEffects:{},
   options:{huntStyle:'immediate',hpPotPct:0,spPotPct:0}});
  const m=createCombatMonster('31',DB.monsters['31'],{hp:90000,maxHp:90000,currentHp:90000,hit:999,atk:300,range:1,inflict:[],distance:1,atkDelay:100000,statusEffects:{}});
  G.battles=[m];G.autoHunt=false;G.combatWorld=null;
  const s=calcStats();p.hp=p.maxHp=s.maxHp;p.sp=p.maxSp=s.maxSp;
  toggleHunt();
  const rand=Math.random;
  function strike(element,r){
   const hp=p.hp;
   m.element=element;m.attackMs=99999;
   Math.random=()=>r;
   processTurn();clearTimeout(G.huntTimer);
   const d=p.records.lastMatchup?.defense;
   if(!d) throw Error($('game-log').innerText);
   return {loss:hp-p.hp,...d.last};
  }
  try{
   const basic=strike('지속성',0.5);
   const weak=strike('풍속성',0.1);
   p.statusEffects.kyrie={count:2,absorbPerHit:30,turns:50};
   const fire=strike('화속성',0.1);
   const count=p.statusEffects.kyrie?.count;
   damageDetails(m);damageDetails(m);
   const stable=count===1&&p.statusEffects.kyrie?.count===count;
   toggleHunt();updateUI();
   return {basic,weak,fire,stable,d:p.records.lastMatchup.defense};
  }finally{Math.random=rand;}
 });
 console.log(JSON.stringify(result));
 for(const hit of [result.basic,result.weak,result.fire]){
  assert.equal(hit.end,hit.loss);
  assert.ok(hit.steps.some(x=>x.sources.includes('타라프로그 카드')));
  assert.equal(hit.steps.reduce((v,x)=>v+x.after-x.before,hit.start),hit.end);
 }
 assert.ok(result.stable);
 assert.equal(result.d.count,3);
 assert.equal(result.basic.start,300);
 assert.equal(result.basic.steps[0].label,'물리 방어력');
 assert.equal(result.fire.steps[0].label,'마법 방어력');
 assert.ok(result.fire.steps.some(x=>x.sources.includes('소드피쉬 카드')&&x.after<x.before));
 assert.ok(result.weak.steps.some(x=>x.sources.includes('소드피쉬 카드')&&x.after>x.before));
 assert.equal(result.d.start+result.d.rows.reduce((v,r)=>v+r.change,0),result.d.end);
 await page.click('.hunt-analysis-btn');
 await page.click('.hunt-analysis .defense-details summary');
 await page.waitForSelector('.notif',{state:'detached',timeout:10000});
 await shot('defense-analysis');
 assert.match(await page.innerText('.hunt-analysis'),/타라프로그 카드/);
 await page.click('#modal-actions .ok');await page.click('.hit-link button');
 await page.click('.hit-info .defense-details summary');
 await shot('defense-preview');
 const blocked=await page.evaluate(()=>{
  closeModal();
  const p=G.player,m=G.battles[0],s=calcStats(),a=defenseTrace(s,300);
  const first=monsterBasicDamage(p,s,m,300,a);
  const final=finishMonsterBasicDamage(p,s,m,0,a);
  G.huntSess={kills:0,exp:0,zeny:0};
  recordDefense(p,m,'일반 공격',a,final);
  return {first,final,html:huntAnalysisHtml(p.records.lastMatchup)};
 });
 assert.ok(blocked.first>0&&blocked.final===0);
 assert.match(blocked.html,/1회 차단/);
 assert.deepEqual(errors,[]);
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
