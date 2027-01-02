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
    await page.route('https://**/*',r=>r.abort());
    await page.goto(pathToFileURL(path.resolve(__dirname,'../index.html')).href);
    await page.click('#stage-go');
    await page.fill('#nn','밤하늘');
    await page.click('#modal-actions .ok');
    await page.waitForSelector('#app');
    await page.waitForFunction(()=>[...spriteSheets].every(s=>s.naturalWidth));
    await page.evaluate(()=>closeModal());
    for(const width of [390,320,1280]){
      await page.setViewportSize({width,height:844});
      const shot=async (id,name)=>{
        const box=page.locator(id);
        await box.scrollIntoViewIfNeeded();
        if(process.env.PORTRAIT_PROOF) await box.screenshot({path:path.join(process.env.PORTRAIT_PROOF,width+name+'.png')});
      };
      await page.evaluate(w=>{
        const p=G.player;
        Object.assign(p,{name:w===320?'아주긴이름의모험가':'밤하늘',job:'하이위저드',look:{sex:'f',style:2,color:3,face:1},statPoints:15});
        document.documentElement.dataset.theme=w===320?'dark':'light';
        updateUI();openCharDetail('stats');
      },width);
      assert.equal(await page.locator('#stats-face').evaluate(el=>el.offsetWidth),32);
      assert(await page.locator('#stats-identity').innerText().then(s=>s.includes('하이위저드')));
      assert(await page.locator('#pts-row').innerText().then(s=>s.includes('15')));
      await shot('.cd-box','stats-live');
      await page.evaluate(()=>{
        const p=G.player,face=$('stats-face');
        const pixels=el=>Array.from(el.querySelectorAll('canvas'),c=>c.toDataURL()).join('|');
        if(!pixels(face)||pixels(face)!==pixels($('char-emoji')))throw Error('초상');
        if($('cd-body').scrollWidth>$('cd-body').clientWidth)throw Error('능력치 너비');
        p.statPoints=14;updateUI();
        if(!$('pts-row').textContent.includes('14')||!face.querySelector('canvas'))throw Error('포인트');
        closeCharDetail();showJobTreeModal();
        if(!$('jobtree-detail').querySelector('.job-preview'))throw Error('첫 선택');
        document.querySelector('[onclick*="_jobTreeTab=\'all\'"]').click();
        const panel=$('jobtree-detail');
        for(const [code,job] of Object.entries(DB.jobCode)){
          document.getElementById('jobnode-'+code).click();
          const preview=panel.querySelector('.job-preview');
          if(!preview||preview.offsetWidth!==48||preview.offsetHeight!==96||panel.scrollWidth>panel.clientWidth+1)throw Error('너비 '+job);
          if(preview.getBoundingClientRect().right>preview.nextElementSibling.getBoundingClientRect().left)throw Error('겹침 '+job);
          if(preview.querySelector('[data-outfit]')?.dataset.outfit!==(job==='노비스'?undefined:job))throw Error('옷 '+job);
          if(p.job!=='하이위저드')throw Error('직업 변경');
        }
        if(Object.keys(DB.jobCode).length!==40)throw Error('직업 수');
        document.getElementById('jobnode-JOB_SWD').click();
        if(!panel.innerText.includes('소드맨'))throw Error('선택');
      });
      await shot('#jobtree-detail','tree-live');
      await page.evaluate(()=>selectJobNode('JOB_HNOV'));
      await shot('#jobtree-detail','high-live');
      await page.evaluate(()=>closeModal());
      assert(!await page.locator('body').innerText().then(s=>s.includes('스크립트 오류')));
      console.log('PASS',width);
    }
    await page.evaluate(()=>{
      delete G.player.look;updateUI();showJobTreeModal();
      if(!$('stats-face').textContent||!$('jobtree-detail').innerText||document.querySelector('.job-preview'))throw Error('옛 저장');
    });
    assert.deepEqual(errors,[]);
  }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
