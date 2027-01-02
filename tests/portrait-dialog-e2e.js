'use strict';
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const path=require('node:path');
const {pathToFileURL}=require('node:url');

(async()=>{
  const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH});
  try{
    const page=await browser.newPage();
    const errors=[];
    page.on('pageerror',e=>errors.push(e.message));
    page.on('dialog',async d=>{errors.push(d.message());await d.dismiss()});
    await page.route('https://**/*',r=>r.abort());
    await page.goto(pathToFileURL(path.resolve(__dirname,'../index.html')).href);
    await page.click('#stage-go');
    await page.fill('#nn','밤하늘');
    await page.click('#modal-actions .ok');
    await page.waitForSelector('#app');
    await page.waitForFunction(()=>[...spriteSheets].every(s=>s.naturalWidth));
    await page.evaluate(()=>{
      closeModal();
      const ch=JSON.parse(JSON.stringify(G.player));
      slots[0]={...ch,job:'기사',name:'푸른바람',lastSavedAt:'2026-11-03T04:00:00Z'};
      slots[1]={...ch,job:'마법사',look:{sex:'f',style:1,color:1}};
      slots[2]=null;
      slots[3]={...ch};delete slots[3].look;
      saveSlots();
    });
    for(const width of [390,320,1280]){
      await page.setViewportSize({width,height:844});
      const shot=async name=>{
        const box=page.locator('#modal-body');
        assert(await box.evaluate(el=>el.scrollWidth<=el.clientWidth+1));
        if(process.env.PORTRAIT_PROOF)await box.screenshot({path:path.join(process.env.PORTRAIT_PROOF,width+name+'.png')});
      };
      await page.evaluate(async w=>{
        document.documentElement.dataset.theme=w===320?'dark':'light';
        const ch={...slots[0],job:'하이위저드',name:w===320?'아주긴이름의모험가':'은빛달',look:{sex:'f',style:2,color:3},zeny:999999999,lastSavedAt:'2026-10-01T10:00:00Z'};
        await rmgPrepareImport(0,await encodePortableSave(buildPortablePackage(ch)));
      },width);
      const cmp=page.locator('#rmg-cmp');
      const jobs=()=>cmp.locator('[data-outfit]').evaluateAll(list=>list.map(el=>el.dataset.outfit));
      assert.deepEqual(await jobs(),['하이위저드','기사']);
      assert.match(await cmp.innerText(),/덮어써집니다[\s\S]*오래된 저장/);
      await shot('save');
      await page.selectOption('#rmg-slot','1');
      assert.deepEqual(await jobs(),['하이위저드','마법사']);
      for(const i of ['2','3']){
        await page.selectOption('#rmg-slot',i);
        assert.deepEqual(await jobs(),['하이위저드']);
      }
      await page.evaluate(async()=>{closeModal();await rmgPrepareImport(3,JSON.stringify(slots[3]))});
      assert.equal(await cmp.locator('canvas').count(),0);
      await page.evaluate(()=>{
        closeModal();
        const p=G.player;
        p.look={sex:'f',style:2,color:3};p.job='하이위저드';p.jobQuests??={};
        window.testNodes=[{speaker:'player',text:'전직하려면 어디로 가야 하나요?'},{speaker:'전직관',text:'먼저 길드로 가 보세요.'}];
        _dialogState={questId:'preview',nodes:window.testNodes,nodeIndex:0};
        renderDialogNode();
      });
      const head=page.locator('#modal-body .player-speaker .novice-sprite');
      assert.equal(await head.count(),1);
      assert.equal(await head.getAttribute('data-color'),'3');
      await page.click('#modal-actions .ok');
      assert.equal(await head.count(),0);
      await page.evaluate(()=>showDialogModal('tut_01','main'));
      assert.equal(await head.count(),0);
      await page.click('#modal-actions .ok');
      assert.equal(await head.count(),1);
      assert.equal(await page.locator('#modal-body [onclick^="handleDialogChoice"]').count(),2);
      await shot('dialog');
      await page.evaluate(()=>{
        _jobDialogState={questId:'preview',stepId:'intro',nodes:window.testNodes,nodeIndex:0};
        renderJobDialogNode();
      });
      assert.equal(await head.count(),1);
      await page.click('#modal-actions .ok');
      assert.equal(await head.count(),0);
      await page.evaluate(()=>openModal('보상',buildJobDialogHtml(window.testNodes[0],G.player),[]));
      assert.equal(await head.count(),1);
      await page.evaluate(()=>{delete G.player.look;renderDialogNode()});
      assert.equal(await head.count(),0);
      await page.evaluate(()=>closeModal());
      assert(!await page.locator('body').innerText().then(t=>t.includes('스크립트 오류')));
      console.log('PASS',width);
    }
    assert.deepEqual(errors,[]);
  }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
