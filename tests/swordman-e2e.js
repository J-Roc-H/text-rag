'use strict';
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const {pathToFileURL}=require('node:url');
const path=require('node:path');

async function checkJob(job,npc,answer,bodyClass,shots){
  const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH});
  try{
    const page=await browser.newPage({viewport:{width:960,height:690}});
    page.setDefaultTimeout(5000);
    const errors=[];
    page.on('pageerror',e=>errors.push(e.message));
    await page.route('https://**/*',r=>r.abort());
    await page.goto(pathToFileURL(path.resolve(__dirname,'../index.html')).href);
    for(const sex of ['m','f']){
      await page.locator('.char-slot.empty').first().click();
      await page.click('#stage-go');
      await page.fill('#nn',sex==='m'?'여울':'아침별');
      await page.click('#appearance [data-sex="'+sex+'"]');
      if(sex==='f') await page.click('#prev-style');
      await page.click('#modal-actions .ok');
      await page.waitForSelector('#app');
      const look=await page.evaluate(()=>G.player.look);
      await page.evaluate(name=>{G.player.jobLv=10;startJobChangeDialog(name);},npc);
      for(const label of ['다음 ▶',answer,'전직 완료!']){
        try{await page.getByText(label,{exact:true}).last().click();}
        catch(e){console.log(await page.locator('#modal-overlay').innerText(),errors);throw e;}
      }
      assert.deepEqual(await page.evaluate(()=>[G.player.job,G.player.jobLv,G.player.look]),[job,1,look]);
      await page.evaluate(()=>exitToLobby());
      await page.waitForSelector('#stage-doll .'+bodyClass);
      await page.reload();
      await page.waitForSelector('.char-slot .'+bodyClass);
      await page.locator('.char-slot:not(.empty)').last().click();
      await page.evaluate(([job,sex])=>Promise.all([skinSheet.decode(),noviceAtlas.decode(),outfits.get(job)[sex].sheet.decode()]),[job,sex]);
      assert.equal(await page.locator('#stage-doll .novice-'+sex).count(),1);
      assert.equal(await page.locator('#stage-doll .'+bodyClass).count(),1);
      assert.deepEqual(await page.evaluate(()=>slots[lobbyIndex].look),look);
      if(shots){
        await page.screenshot({path:path.join(shots,sex+'.png')});
      }
    }
    assert.equal(await page.locator('.char-slot .'+bodyClass).count(),2);
    assert.deepEqual(errors,[]);
    console.log('PASS',job);
  }finally{await browser.close();}
}
(async()=>{
  await checkJob('소드맨','모병관 브레이든','소드맨이 되겠습니다!','swordman-body',process.env.SWORD_SHOTS);
  await checkJob('마법사','마법사 길드장','마법사가 되겠습니다!','mage-body',process.env.MAGE_SHOTS);
  await checkJob('도둑','도둑 길드원','도둑 길드에 가입하겠습니다!','thief-body',process.env.THIEF_SHOTS);
  await checkJob('복사','성직자','복사가 되겠습니다!','acolyte-body',process.env.ACOLYTE_SHOTS);
  await checkJob('상인','상인 조합장','상인이 되겠습니다!','merchant-body',process.env.MERCHANT_SHOTS);
  await checkJob('궁수','궁수 길드장','궁수가 되겠습니다!','archer-body',process.env.ARCHER_SHOTS);
})();
