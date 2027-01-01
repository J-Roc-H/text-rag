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
 await page.click('.char-slot');await page.click('#stage-go');await page.fill('#nn','전승시험');
 await page.click('#modal-actions .ok');await page.waitForSelector('#app');
 const shot=async name=>{
  if(process.env.HB_SCREEN)await page.screenshot({path:process.env.HB_SCREEN+'/'+name+'.png'});
 };
 await page.evaluate(()=>{
  closeModal();
  const p=G.player;
  Object.assign(p,{job:DB.jobCode.JOB_HWZ,jobLv:55,skills:{'마법력 증폭':5,'화이어 볼트':3,'죽은척하기':1},hotbar:{},skillToggles:{}});
  renderHotbar();showSkillModal();selectSkill('마법력 증폭');
 });
 const mode=page.locator('.hb-mode');
 await shot('tree');
 await mode.getByText('자동 등록').click();
 assert.match(await mode.innerText(),/Q · 자동 사용/);
 await page.evaluate(()=>closeModal());
 const q=page.locator('#hb-slot-q');
 await q.dispatchEvent('pointerdown');
 await page.locator('#hb-content-skill').waitFor();
 await q.dispatchEvent('pointerup');
 await shot('bar');
 await mode.getByText('수동으로 변경').click();
 assert.match(await mode.innerText(),/직접 사용만/);
 assert.equal(await page.evaluate(()=>G.player.skillToggles['마법력 증폭']),false);
 await page.locator('#hb-content-skill .hb-list-row').filter({hasText:'죽은척하기'}).click();
 await page.evaluate(()=>openHotbarModal('q'));
 assert.equal(await mode.locator('button').count(),0);
 await page.evaluate(()=>{closeModal();showSkillModal()});
 await page.getByText('1차 직업',{exact:true}).click();
 await page.locator('[id="sknode-화이어 볼트"]').click();
 await mode.getByText('수동 등록').click();
 assert.match(await mode.innerText(),/W · 직접 사용만/);
 await mode.getByText('자동으로 변경').click();
 assert.match(await mode.innerText(),/W · 자동 사용/);
 assert.deepEqual(await page.evaluate(()=>Object.values(G.player.hotbar).map(slot=>slot.name)),['죽은척하기','화이어 볼트']);
 await page.evaluate(()=>{closeModal();showCombatOptionModal()});
 await page.locator('#opt-healHpPct').evaluate(el=>el.scrollIntoView({block:'center'}));
 await shot('opts');
 assert.deepEqual(errors,[]);
 console.log('hotbar ok');
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
