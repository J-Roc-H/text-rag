'use strict';
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const path=require('node:path');
const {pathToFileURL}=require('node:url');

(async()=>{
  const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH});
  try{
    const page=await browser.newPage({viewport:{width:360,height:740}});
    const errors=[];
    page.on('pageerror',e=>errors.push(e.message));
    await page.route('https://**/*',r=>r.abort());
    await page.goto(pathToFileURL(path.resolve(__dirname,'../index.html')).href);
    const saved=()=>page.evaluate(()=>JSON.parse(localStorage.rmc_v3)[0]);
    const apply=()=>page.click('#modal-actions .ok');
    page.setDefaultTimeout(7000);
    const barber=async()=>{
      await page.click('#ctx-npc');
      await page.locator('.ai-scene-name').filter({hasText:'이발사'}).click();
      await page.getByText('머리 모양과 색을 바꾼다').click();
    };
    await page.click('#stage-go');
    await page.click('#appearance button[data-sex="f"]');
    await page.click('#prev-style');
    assert.equal(await page.innerText('#hair-style'),'땋은머리');
    await apply();
    await page.reload();
    await page.waitForSelector('.char-slot');
    assert.equal(await page.locator('#stage-tools').getByText('머리 변경').count(),0);
    assert.equal((await saved()).look.style,5);
    await page.click('#stage-go');
    await page.evaluate(()=>{ closeModal(); openBarber(); });
    assert.equal(await page.locator('#hair-editor').count(),0);
    await page.evaluate(()=>{G.currentMap='리히타르젠';updateUI();});
    await barber();
    const before=await saved();
    await page.click('#style-options button:nth-child(4)');
    await page.click('#dye-options button:last-child');
    await page.click('#modal-actions button:first-child');
    assert.deepEqual((await saved()).look,before.look);
    assert.deepEqual(await page.evaluate(()=>G.player.look),before.look);
    await barber();
    await page.click('#style-options button:last-child');
    await page.click('#dye-options button:last-child');
    await page.evaluate(()=>{G.currentMap='프론테라';});
    await apply();
    assert.deepEqual(await page.evaluate(()=>G.player.look),before.look);
    await page.evaluate(()=>{G.currentMap='리히타르젠';});
    await barber();
    await page.click('#style-options button:nth-child(4)');
    await page.click('#dye-options button:last-child');
    await apply();
    const look={sex:'f',style:3,color:7};
    assert.deepEqual((await saved()).look,look);
    assert.equal((await saved()).zeny,before.zeny);
    await page.reload();
    for(const job of ['궁수','헌터']){
      await page.click('#stage-go');
      await page.evaluate(j=>{doJob(j);saveLocal();},job);
      await page.reload();
      assert.deepEqual((await saved()).look,look);
      await page.waitForSelector('#stage-doll [data-outfit="'+job+'"]');
    }
    await page.click('#stage-go');
    await page.evaluate(()=>closeModal());
    await barber();
    await page.evaluate(()=>Promise.all([...spriteSheets].map(s=>s.decode())));
    await page.click('#dye-options button:nth-child(6)');
    assert.equal(await page.innerText('#hair-summary'),'헌터 · 만두머리 · 보라');
    if(process.env.HAIR_CAPTURE) await page.screenshot({path:process.env.HAIR_CAPTURE});
    await apply();
    assert.equal((await saved()).look.color,5);
    await page.reload();
    await page.waitForSelector('.char-slot');
    assert.equal(await page.locator('.char-slot [data-color="5"]').count(),1);
    await page.evaluate(()=>Promise.all([...spriteSheets].map(s=>s.decode())));
    if(process.env.HAIR_CAPTURE){
      await page.setViewportSize({width:960,height:600});
      await page.evaluate(()=>{
        const grid=document.createElement('div');
        grid.id='proof';
        grid.style='position:fixed;inset:0;z-index:999999;background:#edf5fc;display:grid;grid-template-columns:repeat(6,1fr);text-align:center;color:#203449;font:bold 17px sans-serif';
        for(const sex of ['m','f']) noviceStyles[sex].forEach((label,style)=>{
          grid.innerHTML+='<div><div style="height:258px">'+lobbyDoll({sex,style,color:sex==='m'?0:5},'헌터')+'</div>'+label+'</div>';
        });
        document.body.append(grid);
        drawNovices(grid);
      });
      await page.locator('#proof').screenshot({path:process.env.HAIR_CAPTURE.replace('.png','-styles.png')});
      await page.evaluate(()=>document.getElementById('proof').remove());
    }
    assert.deepEqual(await page.evaluate(()=>{
      const root=document.createElement('div');
      let count=0;
      for(const job of ['노비스',...outfits.keys()]) for(const sex of ['m','f']){
        const heads=new Set(), bodies=new Set();
        for(let style=0;style<6;style++) for(let color=0;color<8;color++){
          root.innerHTML=lobbyDoll({sex,style,color},job);
          drawNovices(root);
          const canvas=root.querySelector('.novice-sprite');
          const pixels=canvas.getContext('2d').getImageData(0,0,240,178).data;
          let hash=0;
          for(const pixel of new Uint32Array(pixels.buffer)) hash=Math.imul(hash^pixel,16777619);
          heads.add(hash);
          const body=root.querySelector('[data-outfit]')||canvas;
          const bytes=body.getContext('2d').getImageData(0,190,240,290).data;
          hash=0;
          for(const pixel of new Uint32Array(bytes.buffer)) hash=Math.imul(hash^pixel,16777619);
          bodies.add(hash);
          count++;
        }
        if(heads.size!==48||bodies.size!==1) throw Error(job+sex);
      }
      delete slots[0].look;
      saveSlots();
      initLobby();
      return [count,slots[0].job];
    }),[1248,'헌터']);
    await page.click('#stage-go');
    await page.evaluate(()=>closeModal());
    await barber();
    await page.click('#appearance button:last-child');
    await apply();
    assert.equal((await saved()).look.sex,'f');
    for(const sex of ['m','f']){
      const count=await page.evaluate(sex=>new Set(noviceStyles[sex].map((_,style)=>
        lobbyDoll({sex,style,color:7},'세이지'))).size,sex);
      assert.equal(count,6);
    }
    assert.deepEqual(errors,[]);
    console.log('PASS hair');
  }finally{await browser.close();}
})();
