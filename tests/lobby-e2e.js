'use strict';
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const path=require('node:path');
const {pathToFileURL}=require('node:url');

(async()=>{
  const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH});
  try{
    const page=await browser.newPage({viewport:{width:390,height:844}});
    const errors=[];
    page.on('pageerror',e=>errors.push(e.message));
    await page.route('https://**/*',r=>r.abort());
    await page.goto(pathToFileURL(path.resolve(__dirname,'../index.html')).href);
    await page.waitForSelector('.char-slot');
    assert.equal(await page.locator('.char-slot').count(),6);
    await page.locator('.char-slot').nth(2).click();
    await page.click('#stage-go');
    await page.fill('#nn','밤하늘');
    assert.equal(await page.locator('#maker-doll .novice-m').count(),1);
    await page.click('#appearance [data-sex="f"]');
    assert.equal(await page.locator('#maker-doll .novice-f').count(),1);
    await page.click('#next-style');
    await page.click('#next-color');
    assert.equal(await page.innerText('#hair-style'),'숏컷');
    assert.equal(await page.innerText('#hair-color'),'밤색');
    await page.evaluate(()=>Promise.all([noviceAtlas.decode(),...faceSheets.map(s=>s.decode())]));
    const result=await page.evaluate(()=>{
      const heads=new Set();
      const bodies=new Set();
      for(const sex of ['m','f']){
        for(let style=0;style<noviceStyles[sex].length;style++){
          for(let color=0;color<noviceDyes.length;color++){
            const frame=noviceFrame(sex,style,color);
            const ctx=frame.getContext('2d');
            function signature(y,height){
              const bytes=ctx.getImageData(0,y,frame.width,height).data;
              return bytes.reduce((hash,v)=>Math.imul(hash^v,16777619),2166136261);
            }
            heads.add(signature(0,174));
            bodies.add(signature(190,290));
          }
        }
      }
      return [heads.size,bodies.size];
    });
    assert.deepEqual(result,[144,2]);
    assert.equal(await page.locator('#presets, #stat-controls input').count(),0);
    for(const [a,b] of [['str','int'],['agi','dex'],['vit','luk']]){
      const arrow=key=>page.locator('#raise-'+key);
      assert.match(await arrow(a).innerText(),/ 6$/);
      for(let i=0;i<3;i++) await arrow(b).click();
      assert(await arrow(b).isDisabled());
      assert.match(await arrow(a).innerText(),/ 3$/);
      for(let i=0;i<6;i++) await arrow(a).click();
      assert(await arrow(a).isDisabled());
      assert.match(await arrow(b).innerText(),/ 3$/);
    }
    await page.click('#stat-reset');
    for(let i=0;i<3;i++) await page.click('#raise-dex');
    assert.equal(await page.innerText('#raise-agi'),'AGI 3');
    assert(await page.isDisabled('#raise-dex'));
    await page.click('#modal-actions .ok');
    await page.reload();
    await page.waitForSelector('.char-slot');
    assert.equal(await page.innerText('#stage-name'),'밤하늘');
    assert.deepEqual(await page.evaluate(()=>[slots[2].look,slots[2].agi,slots[2].dex,slots[2].statPoints]),[{style:1,color:2,sex:'f'},3,9,0]);
    assert.equal(await page.locator('#stage-doll .novice-f').count(),1);
    assert.equal(await page.locator('.char-slot .novice-f').count(),1);
    await page.click('#stage-go');
    await page.waitForSelector('#app');
    await page.evaluate(()=>exitToLobby());
    assert.equal(await page.innerText('#stage-name'),'밤하늘');
    await page.evaluate(()=>{delete slots[2].look; saveSlots(); initLobby();});
    assert.equal(await page.locator('#stage-doll svg').count(),1);
    await page.locator('.char-slot').first().click();
    await page.click('#stage-go');
    await page.getByRole('button',{name:'취소',exact:true}).click();
    assert.equal(await page.evaluate(()=>slots[0]),null);
    assert.equal(await page.locator('#stage-doll .novice-sprite').count(),2);
    await page.click('#stage-go');
    await page.click('#modal-actions .ok');
    await page.reload();
    await page.waitForSelector('#stage-doll .novice-m');
    assert.equal(await page.evaluate(()=>slots[0].look.sex),'m');
    assert.deepEqual(await page.evaluate(()=>STAT_KEYS.map(k=>slots[0][k])),[6,6,6,6,6,6]);
    assert.deepEqual(errors,[]);
    console.log('PASS lobby');
  }finally{await browser.close();}
})();
