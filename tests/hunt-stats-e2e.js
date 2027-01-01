'use strict';
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH});
 try{
  const page=await browser.newPage({viewport:{width:390,height:844}});
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  page.setDefaultTimeout(5000);
  await page.route('https://**/*',r=>r.abort());
  await page.goto(require('node:url').pathToFileURL(require('node:path').resolve(__dirname,'../index.html')).href);
  await page.click('#stage-go');await page.fill('#nn','사냥시험');
  await page.click('#modal-actions .ok');await page.waitForSelector('#app');
  await page.evaluate(()=>{closeModal();updateUI()});
  await page.click('#hunt-btn');
  await page.locator('.modal-body summary').first().click();
  const data=await page.evaluate(()=>{
   const p=G.player;
   const paths=Array.from(document.querySelectorAll('[onclick^="moveAndHunt"]'),b=>b.getAttribute('onclick').split("'")[1]);
   const home=G.currentMap,field=paths[0], other=paths[1]||'mjolnir_08';
   if(!field) throw Error('사냥터 없음');
   closeModal();showRecordModal();closeModal();
   G.autoHunt=true;
   const town=activeHuntStats();
   G.currentMap=field;
   G.silentMode=true;idleTrack(999,999);G.silentMode=false;
   G.autoHunt=false;idleTrack(888,888);G.autoHunt=true;
   const before=p.records.huntsByMap;
   idleTrack(250,12);idleTrack(390,30);
   const row=activeHuntStats();
   row.seconds=119;
   return {town,home,field,other,before:!!before};
  });
  assert.equal(data.town,null);assert.equal(data.before,false);
  await page.waitForFunction(()=>activeHuntStats()?.seconds>=120);
  const result=await page.evaluate(({home,field,other})=>{
   G.autoHunt=false;
   const p=G.player,key=mapKey(field),maps=p.records.huntsByMap;
   const r=maps[key];
   const elapsed=r.seconds;
   r.seconds=120;
   maps[mapKey(other)]={seconds:59,kills:4,exp:350,zeny:100};
   p.records.mapTime={[home]:240,[key]:120,[mapKey(other)]:59};
   Object.assign(p.records,{playTime:419,totalExp:990,totalZeny:142});
   p.totalKills=6;p.killCount={'도둑벌레':3,'포링':3};
   for(let i=0;i<6;i++){
    G.combatRecord=null;ensureCombatRecord();
    if(i===1||i===2)recordCombatEvent('kill',{monster:'도둑벌레'});
    finishCombatRecord(i===5?'death':'complete');
   }
   G.currentMap=home;showMapModal();
   return {r,elapsed,label:mapLabel(field),copy:document.querySelector('.hunt-history')?.innerText};
  },data);
  console.log(result);
  assert.equal(result.elapsed>=120,true);
  assert.deepEqual(result.r,{seconds:120,kills:2,exp:640,zeny:42});
  assert.match(result.copy,/최근 5전 · 2마리 처치 · 사망 1회/);
  assert.match(result.copy,/분당 320 EXP/);
  if(process.env.HUNT_PROOF)await page.screenshot({path:process.env.HUNT_PROOF+'/routes.png'});
  await page.evaluate(()=>{closeModal();showRecordModal()});
  const rows=await page.locator('.hunt-stats tbody tr').allInnerTexts();
  assert.ok(rows[0].includes(result.label)&&rows[0].includes('320')&&rows[0].includes('21'));
  assert.ok(rows[1].includes('1분 미만')&&!rows[1].includes('355'));
  if(process.env.HUNT_PROOF)await page.screenshot({path:process.env.HUNT_PROOF+'/rates.png'});
  assert.deepEqual(errors,[]);
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
