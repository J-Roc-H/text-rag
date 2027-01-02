'use strict';
// 적 하나에 보상은 한 번: 스킬·평타·광역·수동 처치와, 「희생」으로 살아난 뒤 자동 사냥이 이어지는지 (2027-01-01)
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
 await page.click('.char-slot');await page.click('#stage-go');await page.fill('#nn','보상시험');
 await page.click('#modal-actions .ok');await page.waitForSelector('#app');
 const out=await page.evaluate(()=>{
  closeModal(); clearTimeout(G.huntTimer);
  let reserved=0; window.scheduleTickAspd=()=>{reserved++;};
  const p=G.player, src=Object.values(DB.monsters).find(m=>m.name==='포링');
  Object.assign(p,{job:'JOB_CRU',baseLv:80,jobLv:50}); p.skills={...p.skills,'그랜드 크로스':10,'배쉬':10}; p.skillToggles={}; p.hotbar={};
  for(const o of [p,p.stats||{}]) for(const k of ['str','vit','int','dex']) if(k in o) o[k]=60;
  const mk=(hp,x)=>({...JSON.parse(JSON.stringify(src)),emoji:'',entityId:'e'+Math.random(),distance:1,element:'무속성',elementLv:1,race:'무형',size:'중형',def:0,softDef:0,flee:1,hp,currentHp:hp,statusEffects:{},exp:100,jexp:0,zeny:[10,11],drops:{},atk:[1,1],isMvp:false,...x});
  // 시전이 있는 스킬은 시전이 끝나 터질 때까지 진행한다(그랜드 크로스 3초)
  const run=(hps,skill,auto=true)=>{
   G.autoHunt=auto; G.currentMap='prt_fild08'; G.battles=hps.map(h=>mk(h)); G.combatWorld=null; G.combatRecord=null; G.cooldowns={}; G.pendingManualOverride=null;
   p.statusEffects={}; p.hp=p.maxHp=1e6; p.sp=500; p.totalKills=0; p.killCount={};
   const exp=p.records?.totalExp??0, zeny=p.records?.totalZeny??0, real=Math.random; Math.random=()=>0.3;
   try{ if(!auto){ G.autoHunt=true; useSkill(skill); processTurn(); } else { if(skill) G.pendingManualOverride={type:'skill',name:skill}; let n=0; do processTurn(); while(G.combatWorld?.cast&&++n<50); } } finally { Math.random=real; }
   return [p.totalKills,p.killCount['포링']||0,p.records.totalExp-exp,p.records.totalZeny-zeny,G.battles.length];
  };
  const r={
   스킬_혼자:run([10],'그랜드 크로스'), 스킬_대상만:run([10,1e8],'그랜드 크로스'), 스킬_둘다:run([10,10],'그랜드 크로스'), 스킬_셋중둘:run([10,10,1e8],'그랜드 크로스'),
   단일스킬:run([10,1e8],'배쉬'), 평타:run([10,1e8],null), 평타_혼자:run([10],null), 수동:run([10,1e8],'배쉬',false)
  };
  G.autoHunt=true; G.battles=[mk(1e8)]; p.statusEffects={redemptio:{turns:9999}}; p.hp=0; reserved=0; playerDown(p,calcStats()); r.희생=[p.hp,reserved,G.battles.length];
  G.autoHunt=false; p.statusEffects={redemptio:{turns:9999}}; p.hp=0; reserved=0; playerDown(p,calcStats()); r.희생_자동끔=[p.hp,reserved,G.battles.length];
  G.battles=[]; return r;
 });
 console.log(JSON.stringify(out));
 const kill=(n,left)=>[n,n,n*100,n*10,left];
 assert.deepEqual(out,{스킬_혼자:kill(1,0),스킬_대상만:kill(1,1),스킬_둘다:kill(2,0),스킬_셋중둘:kill(2,1),단일스킬:kill(1,1),평타:kill(1,1),평타_혼자:kill(1,0),수동:kill(1,1),희생:[1,1,1],희생_자동끔:[1,0,1]});
 assert.deepEqual(errors,[]);
 console.log('OK - 적 하나에 보상 한 번, 희생 뒤 사냥 계속');
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exit(1);});
