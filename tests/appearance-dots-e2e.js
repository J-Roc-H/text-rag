'use strict';
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const {pathToFileURL}=require('node:url');
const path=require('node:path');

(async()=>{
  const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH});
  try{
    for(const [sex,last] of [['m',14],['f',29]]){
      const page=await browser.newPage({viewport:{width:360,height:740}});
      const errors=[];
      page.on('pageerror',e=>errors.push(e.message));
      await page.route('https://**/*',route=>route.abort());
      await page.goto(pathToFileURL(path.resolve(__dirname,'../index.html')).href);
      await page.click('#stage-go');
      await page.click('#appearance [data-sex="'+sex+'"]');
      await page.evaluate(()=>Promise.all(headSheets.map(s=>s.decode())));
      assert.equal(await page.locator('#style-select').inputValue(),'9');
      assert.equal(await page.locator('[data-face-id],[data-part]').count(),0);
      const ids=sex==='m'?[9,10,11,12,13,14]:[9,11,12,13,14,15,16,17,18,19,20,21,23,24,26,27,28,29];
      assert.deepEqual(await page.locator('#style-select option').evaluateAll(nodes=>nodes.map(n=>+n.value)),ids);
      await page.click('#prev-style');
      assert.equal(await page.locator('#style-select').inputValue(),String(last));
      await page.click('#next-style');
      assert.equal(await page.locator('#style-select').inputValue(),'9');
      await page.evaluate(sex=>{
        for(let style=0;style<noviceStyles[sex].length;style++){
          const legacy={sex,style,face:2,nose:true,mouth:true,color:2};
          const before=JSON.stringify(legacy);
          const expected={sex,style:activeStyle(sex,style),face:4,color:2};
          if(lobbyDoll(legacy)!==lobbyDoll(expected)||JSON.stringify(legacy)!==before) throw Error('기존 외형 표시');
        }
      },sex);
      await page.selectOption('#style-select',String(last));
      await page.fill('#nn','새머리');
      const apply=()=>page.click('#modal-actions .ok');
      const saved=()=>page.evaluate(()=>JSON.parse(localStorage.rmc_v3)[0].look);
      await apply();
      await page.reload();
      assert.deepEqual(await saved(),{sex,style:last,color:1,face:4});
      await page.click('#stage-go');
      await page.evaluate(()=>{closeModal();G.currentMap='리히타르젠';updateUI();openBarber();});
      await page.click('[data-style-id="11"]');
      await page.click('#dye-options button:nth-child(7)');
      assert.equal(await page.locator('[data-face-id],[data-part]').count(),0);
      assert.deepEqual(await page.locator('[data-style-id]').evaluateAll(nodes=>nodes.map(n=>+n.dataset.styleId)),ids);
      await apply();
      const look={sex,style:11,color:6,face:4};
      assert.deepEqual(await saved(),look);
      for(const job of ['궁수','헌터']){
        await page.evaluate(j=>{doJob(j);saveLocal();},job);
        await page.reload();
        await page.waitForSelector('#stage-doll [data-outfit="'+job+'"]');
        assert.deepEqual(await saved(),look);
        await page.click('#stage-go');
        await page.evaluate(()=>closeModal());
      }
      assert.deepEqual(errors,[]);
      await page.close();
    }
    console.log('PASS appearance dots');
  }finally{await browser.close();}
})();
