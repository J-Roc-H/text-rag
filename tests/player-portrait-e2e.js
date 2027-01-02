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
    for(const width of [1280,390,320]){
      await page.setViewportSize({width,height:844});
      const mobile=width<=700;
      await page.evaluate(()=>{closeCharDetail();updateUI()});
      const face=page.locator('#char-emoji');
      await face.waitFor({state:'visible'});
      assert.equal((await face.boundingBox()).width,mobile?22:60);
      const shot=async name=>{
        await page.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(()=>done()))));
        assert(!await page.locator('body').innerText().then(s=>s.includes('스크립트 오류')));
        if(process.env.PORTRAIT_PROOF) await page.screenshot({path:path.join(process.env.PORTRAIT_PROOF,width+name+'.png')});
      };
      await shot('base');
      await page.evaluate(()=>openCharDetail('equip'));
      const rect=await page.locator('#eq-doll-fig').boundingBox();
      assert.deepEqual([rect.width,rect.height],mobile?[64,128]:[84,168]);
      await shot('equip');
      if(mobile){
        await page.evaluate(()=>{
          closeCharDetail();
          Object.assign(G.player,{name:'아주긴이름의모험가',job:'어쌔신크로스',rebirth:true,zeny:999999999});
          updateUI();
        });
        await face.waitFor({state:'hidden'});
        assert(await page.evaluate(()=>$('char-name').parentElement.getBoundingClientRect().right<=document.querySelector('.zeny-row').getBoundingClientRect().left && document.documentElement.scrollWidth<=innerWidth));
        await shot('long');
        await page.evaluate(()=>{Object.assign(G.player,{name:'밤하늘',job:'노비스',rebirth:false,zeny:500});updateUI()});
        await face.waitFor({state:'visible'});
      }
    }
    await page.evaluate(()=>{
      const p=G.player;
      const pixels=el=>Array.from(el.querySelectorAll('canvas'),c=>c.toDataURL()).join('|');
      const check=()=>{
        const ref=document.createElement('div');
        ref.innerHTML=lobbyDoll(p.look,p.job,p.equip);
        drawNovices(ref);
        const expected=pixels(ref);
        if(!expected||pixels($('char-emoji'))!==expected||pixels($('eq-doll-fig'))!==expected) throw Error(p.job);
      };
      check();
      p.job='하이위저드';
      p.look={sex:'f',style:2,color:3,face:1,nose:true};
      updateUI();check();
      const first=$('char-emoji').firstChild;
      updateUI();
      if(first!==$('char-emoji').firstChild) throw Error('불필요한 재생성');
      p.statusEffects.orcish={turns:10};updateUI();
      if($('char-emoji').textContent!=='👹'||$('eq-doll-fig').textContent!=='👹') throw Error('변신');
      delete p.statusEffects.orcish;updateUI();check();
      document.documentElement.dataset.theme='dark';
      openCharDetail('equip');
    });
    if(process.env.PORTRAIT_PROOF) await page.screenshot({path:path.join(process.env.PORTRAIT_PROOF,'high-dark.png')});
    await page.evaluate(()=>{
      const p=G.player;
      p.mount={emoji:'🐾',type:'페코페코'};updateMountUI();
      if($('mount-overlay').style.display==='none'||$('mount-btn-row').style.display==='none') throw Error('탈것');
      delete p.look;updateUI();
      if(!$('char-emoji').textContent||$('char-emoji').textContent!==$('eq-doll-fig').textContent) throw Error('옛 저장');
    });
    assert.deepEqual(errors,[]);
    console.log('PASS player portraits');
  }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
