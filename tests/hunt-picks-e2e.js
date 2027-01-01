'use strict';
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH});
 try{
 const page=await browser.newPage({viewport:{width:390,height:844}});
 page.setDefaultTimeout(5000);
 const errors=[];page.on('pageerror',e=>{errors.push(e.message);console.error(e.stack)});
 await page.route('https://**/*',r=>r.abort());
 await page.goto(require('node:url').pathToFileURL(require('node:path').resolve(__dirname,'../index.html')).href);
 await page.click('.char-slot');await page.click('#stage-go');await page.fill('#nn','직업시험');
 await page.click('#modal-actions .ok');await page.waitForSelector('#app');
 const data=await page.evaluate(()=>{
  closeModal();
  const p=G.player;
  Object.assign(p,{baseLv:33,job:'소드맨',jobLv:21,str:30,agi:6,vit:20,int:6,dex:12,luk:6,
    equip:{무기:'블레이드',갑옷:'맨틀',걸칠것:'머플러',신발:'슈즈',투구_상단:'햇'},
    skills:{'한손검 수련':10,'배쉬':10},inventory:{주홍포션:30},statusEffects:{}});
  companionNormalize(p);
  p.companions.pet=companionCreatePet('PORING',Date.now());
  G.currentMap=mapKey('프론테라');
  updateUI();
  const s=calcStats(),before=JSON.stringify(p),choices=companionBestHunt(s,p);
  const unchanged=before===JSON.stringify(p);
  const key=mapKey(choices.stable.map);
  p.combatRecords=[{map:key,endReason:'death',summary:{kills:0}}];
  const retry=companionBestHunt(s,p);
  const skipped=['stable','growth','challenge'].every(k=>!retry[k]||mapKey(retry[k].map)!==key);
  p.combatRecords=[{map:key,endReason:'win',summary:{kills:1}}];
  p.records??={playTime:0,totalExp:0,totalZeny:0,mapTime:{}};
  p.records.huntsByMap={[key]:{seconds:120,exp:600}};
  showCompanionModal();
  return {unchanged,skipped,label:mapLabel(key)};
 });
 assert.ok(data.unchanged&&data.skipped);
 assert.deepEqual(errors,[]);
 await page.getByText('🐾 어디서 사냥할까?',{exact:true}).last().click();
 const body=page.locator('#modal-body');
 const content=await body.innerText();
 assert.equal(await body.locator('.hunt-pick').count(),3);
 for(const part of [data.label,'최근 1전','분당 300 EXP','안정 사냥','성장 사냥','도전 사냥','평타 예상'])assert.ok(content.includes(part),content);
 const path=body.locator('.hunt-pick details').first();
 await path.locator('summary').click();
 assert.ok((await path.innerText()).includes(data.label));
 assert.ok((await path.innerText()).includes('프론테라'));
 const fits=()=>body.evaluate(el=>el.scrollWidth<=el.clientWidth+1);
 assert.ok(await fits());
 if(process.env.HIT_PROOF)await page.screenshot({path:process.env.HIT_PROOF+'/hunt-picks.png'});
 await page.getByText('이동 지도',{exact:true}).click();
 assert.doesNotMatch(await body.innerText(),/권장 Lv|몬스터 Lv.0\b/);
 await page.evaluate(()=>{G.currentMap='pay_dun00';showMapModal()});
 assert.match(await body.innerText(),/주요 몬스터 Lv/);
 assert.ok(await fits());
 if(process.env.HIT_PROOF)await page.screenshot({path:process.env.HIT_PROOF+'/map-risk.png'});
 await page.evaluate(()=>{Object.assign(G.player,{job:'궁수',equip:{무기:'각궁'},inventory:{}});showHuntPicks()});
 assert.match(await body.innerText(),/화살을 준비/);
 assert.deepEqual(errors,[]);
 }finally{await browser.close()}
})();
