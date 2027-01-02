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
 await page.click('.char-slot');await page.click('#stage-go');await page.fill('#nn','화살시험');
 await page.click('#modal-actions .ok');await page.waitForSelector('#app');
 const results=await page.evaluate(()=>{
  closeModal();
  const p=G.player, original=Math.random;
  const shot='더블 스트레이핑';
  function turn(skill,inventory,mode='auto',weapon='그레이트보우'){
   Object.assign(G,{autoHunt:false,cooldowns:{},combatWorld:null,combatRecord:null,skillTiers:null,pendingManualOverride:null});
   Object.assign(p,{job:'궁수',baseLv:30,jobLv:21,agi:20,dex:30,vit:12,str:6,int:6,luk:6,
    equip:{무기:weapon},inventory,skills:skill?{[skill]:1}:{},statusEffects:{},hotbar:skill?{q:{type:'skill',name:skill}}:{},
    options:{huntStyle:'immediate',hpPotPct:0,spPotPct:0}});
   const t=createCombatMonster('1',DB.monsters['1'],{currentHp:90000,maxHp:90000,distance:1,statusEffects:{},atkDelay:9000});
   G.battles=[t];
   const s=calcStats();p.hp=p.maxHp=s.maxHp;p.sp=100;
   if(mode==='manual')G.pendingManualOverride={type:'skill',name:skill};
   if(mode==='pressed'){G.autoHunt=true;useSkill(skill);}
   processTurn();
   clearTimeout(G.huntTimer);
   return [100-p.sp,Object.values(p.inventory).reduce((a,b)=>a+b,0),t.currentHp<90000,!!t.statusEffects.poison];
  }
  try{
   Math.random=()=>0;
   const rows=[];
   for(const mode of ['auto','manual','pressed']){
    rows.push(turn(shot,{},mode),turn(shot,{화살:1,독화살:1},mode),turn(shot,{독화살:1},mode));
   }
   rows.push(turn('집중력 향상',{화살:1},'manual'),turn('팬타즈믹 애로우',{},'manual'),turn(shot,{화살:1},'manual','망고슈'));
   rows.push(turn(null,{화살:1,독화살:1}),turn(null,{독화살:1}),turn(null,{}));
   return rows;
  }finally{Math.random=original}
 });
 console.log(results);
 assert.deepEqual(errors,[]);
 for(let i=0;i<9;i+=3){
  assert.deepEqual(results[i],[0,0,false,false]);
  assert.deepEqual(results[i+1],[12,1,true,false]);
  assert.deepEqual(results[i+2],[12,0,true,true]);
 }
 assert.deepEqual(results.slice(9),[[25,1,false,false],[10,0,true,false],[0,1,false,false],
   [0,1,true,false],[0,0,true,true],[0,0,false,false]]);
 }finally{await browser.close()}
})();
