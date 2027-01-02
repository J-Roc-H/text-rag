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
      await page.getByText('머리와 얼굴을 바꾼다').click();
    };
    await page.click('#stage-go');
    await page.click('#appearance button[data-sex="f"]');
    assert.equal(await page.locator('[data-face-id]').count(),3);
    await page.click('#prev-style');
    await page.click('[data-face-id="2"]');
    await page.click('[data-part="nose"]');
    await page.evaluate(()=>Promise.all(headSheets.map(s=>s.decode())));
    await page.click('#face-zoom');
    assert.equal(await page.innerText('#face-zoom'),'전신 보기');
    if(process.env.HAIR_CAPTURE){
      for(const [width,height] of [[960,720],[320,568],[360,740]]){
        await page.setViewportSize({width,height});
        await page.screenshot({path:process.env.HAIR_CAPTURE.replace('.png','-maker-'+width+'.png')});
      }
    }
    assert.equal(await page.innerText('#hair-style'),'긴 생머리');
    await apply();
    await page.reload();
    await page.waitForSelector('.char-slot');
    assert.equal(await page.locator('#stage-tools').getByText('머리 변경').count(),0);
    assert.deepEqual((await saved()).look,{sex:'f',style:8,color:1,face:2,nose:true});
    await page.click('#stage-go');
    await page.evaluate(()=>{ closeModal(); openBarber(); });
    assert.equal(await page.locator('#hair-editor').count(),0);
    await page.evaluate(()=>{G.currentMap='리히타르젠';updateUI();});
    await barber();
    const before=await saved();
    await page.click('[data-face-id="0"]');
    await page.click('[data-part="mouth"]');
    await page.click('#style-options button:nth-child(8)');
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
    await page.click('#style-options button:nth-child(8)');
    await page.click('#dye-options button:last-child');
    await page.click('[data-face-id="1"]');
    await page.click('[data-part="nose"]');
    await page.click('[data-part="mouth"]');
    await apply();
    const look={sex:'f',style:7,color:7,face:1,nose:false,mouth:true};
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
    assert.equal(await page.innerText('#hair-summary'),'헌터 · 바깥뻗침 · 보라');
    assert.equal(await page.innerText('#face-label'),'얼굴 · 순한 눈');
    assert.equal(await page.getAttribute('[data-part="mouth"]','aria-pressed'),'true');
    assert.equal(await page.getAttribute('[data-part="nose"]','aria-pressed'),'false');
    await page.click('#face-zoom');
    if(process.env.HAIR_CAPTURE) await page.screenshot({path:process.env.HAIR_CAPTURE});
    await page.setViewportSize({width:320,height:568});
    await page.click('#style-options button:last-child');
    assert.equal(await page.locator('#style-options canvas').count(),9);
    assert(await page.evaluate(()=>[...document.querySelectorAll('#style-options button')].every(b=>b.scrollWidth<=b.clientWidth)));
    assert.equal(await page.innerText('#hair-summary'),'헌터 · 긴 생머리 · 보라');
    assert(await page.evaluate(()=>['#hair-editor','#dye-options button:last-child','#modal-actions .ok'].every(selector=>{
      const r=document.querySelector(selector).getBoundingClientRect();
      return r.left>=0 && r.right<=innerWidth && r.top>=0 && r.bottom<=innerHeight;
    })));
    await page.setViewportSize({width:360,height:740});
    await apply();
    assert.equal((await saved()).look.color,5);
    await page.reload();
    await page.waitForSelector('.char-slot');
    assert.equal(await page.locator('.char-slot [data-color="5"]').count(),1);
    await page.evaluate(()=>Promise.all([...spriteSheets].map(s=>s.decode())));
    if(process.env.HAIR_CAPTURE){
      await page.setViewportSize({width:1350,height:600});
      await page.evaluate(()=>{
        const grid=document.createElement('div');
        grid.id='proof';
        grid.style='position:fixed;inset:0;z-index:999999;background:#edf5fc;display:grid;grid-template-columns:repeat(9,1fr);text-align:center;color:#203449;font:bold 17px sans-serif';
        for(const sex of ['m','f']) noviceStyles[sex].forEach((label,style)=>{
          grid.innerHTML+='<div><div style="height:258px">'+lobbyDoll({sex,style,color:sex==='m'?0:5},'헌터')+'</div>'+label+'</div>';
        });
        document.body.append(grid);
        drawNovices(grid);
      });
      await page.locator('#proof').screenshot({path:process.env.HAIR_CAPTURE.replace('.png','-styles.png')});
      await page.evaluate(()=>{
        const grid=document.getElementById('proof');
        grid.replaceChildren();
        grid.style.gridTemplateColumns='repeat(7,1fr)';
        grid.style.gridTemplateRows='repeat(4,1fr)';
        grid.style.alignItems='center';
        for(const sex of ['m','f']) for(const styled of [false,true]){
          for(let i=0;i<7;i++){
            const face=i<3?i:0, nose=i<3||i===4||i===6, mouth=i<3||i>=5;
            const look={face,nose,mouth};
            const box=document.createElement('div');
            const canvas=document.createElement('canvas');
            canvas.width=160;canvas.height=119;
            const ctx=canvas.getContext('2d');
            ctx.imageSmoothingQuality='high';
            const ref=styled?noviceFrame(sex,sex==='m'?7:1,sex==='m'?0:5,look):baldFrame(sex,look);
            ctx.drawImage(ref,0,4,240,178,0,0,160,119);
            box.append(canvas,document.createElement('br'),i<3?faceNames[face]:['둘 다 숨김','코만','입만','둘 다 표시'][i-3]);
            grid.append(box);
          }
        }
      });
      await page.locator('#proof').screenshot({path:process.env.HAIR_CAPTURE.replace('.png','-faces.png')});
      await page.setViewportSize({width:1296,height:560});
      await page.evaluate(()=>{
        const grid=document.getElementById('proof');
        grid.replaceChildren();
        grid.style.gridTemplateColumns='repeat(9,1fr)';
        grid.style.gridTemplateRows='repeat(3,1fr)';
        for(const sex of ['m','f']) noviceStyles[sex].forEach((label,style)=>{
          const box=document.createElement('div');
          const canvas=document.createElement('canvas');
          canvas.width=144;canvas.height=144;
          const ctx=canvas.getContext('2d');
          ctx.imageSmoothingEnabled=false;
          ctx.drawImage(noviceFrame(sex,style,sex==='m'?0:5,{nose:true,mouth:true}),0,0,240,210,0,9,144,126);
          box.append(canvas,document.createElement('br'),label);
          grid.append(box);
        });
        const title=document.createElement('b');
        title.textContent='머리색';
        grid.append(title);
        noviceDyes.forEach(([label],color)=>{
          const box=document.createElement('div');
          const canvas=document.createElement('canvas');
          canvas.width=144;canvas.height=144;
          const ctx=canvas.getContext('2d');
          ctx.imageSmoothingEnabled=false;
          ctx.drawImage(noviceFrame('f',4,color,{face:1}),0,0,240,210,0,9,144,126);
          box.append(canvas,document.createElement('br'),label);
          grid.append(box);
        });
      });
      await page.locator('#proof').screenshot({path:process.env.HAIR_CAPTURE.replace('.png','-dots.png')});
      await page.evaluate(()=>document.getElementById('proof').remove());
    }
    await page.evaluate(()=>{
      const pixels=c=>new Uint32Array(c.getContext('2d').getImageData(0,0,240,180).data.buffer);
      for(const sex of ['m','f']){
        const retired={sex,face:3,nose:true,mouth:false,style:8,color:7};
        if(lobbyDoll(retired)!==lobbyDoll({...retired,face:0})) throw Error('이전 얼굴 호환');
        const variants=new Set();
        for(let face=0;face<3;face++){
          const plain=pixels(baldFrame(sex,{face}));
          const nose=pixels(baldFrame(sex,{face,nose:true}));
          const mouth=pixels(baldFrame(sex,{face,mouth:true}));
          const both=pixels(baldFrame(sex,{face,nose:true,mouth:true}));
          for(let i=0;i<plain.length;i++){
            if(nose[i]!==plain[i] && mouth[i]!==plain[i]) throw Error('코와 입 겹침');
            if(both[i]!== (nose[i]!==plain[i]?nose[i]:mouth[i])) throw Error('독립 표시 실패');
          }
          for(const data of [plain,nose,mouth,both]){
            let hash=0;
            for(const pixel of data) hash=Math.imul(hash^pixel,16777619);
            variants.add(hash);
          }
        }
        if(variants.size!==12) throw Error('얼굴 변형 누락 '+sex);
        const reference=spriteCanvas();
        reference.getContext('2d').drawImage(baldFrame(sex),0,0);
        const face=pixels(reference);
        for(let style=0;style<noviceStyles[sex].length;style++) for(let color=0;color<noviceDyes.length;color++){
          const hair=pixels(hairLayer(sex,style,color));
          const result=pixels(noviceFrame(sex,style,color));
          for(let i=0;i<face.length;i++){
            const x=i%240,y=Math.floor(i/240);
            const dot=i-(x%3)-(y%3)*240;
            if(hair[i]!==hair[dot] || ![0,255].includes(hair[i]>>>24)) throw Error('도트 경계 '+[sex,style,color,x,y]);
            if(!hair[i] && face[i]!==result[i]) throw Error('얼굴 변경 '+[sex,style,color,x,y,face[i].toString(16),result[i].toString(16),hair[i].toString(16)]);
            if(x>=96 && x<=144 && y>=(sex==='m'?133:124) && y<155 && hair[i])
              throw Error('얼굴 침범 '+[sex,style,color,x,y,face[i].toString(16),result[i].toString(16),hair[i].toString(16)]);
          }
        }
      }
    });
    assert.deepEqual(await page.evaluate(()=>{
      const root=document.createElement('div');
      let count=0;
      for(const job of ['노비스',...outfits.keys()]) for(const sex of ['m','f']){
        const heads=new Set(), bodies=new Set();
        for(let style=0;style<noviceStyles[sex].length;style++) for(let color=0;color<8;color++){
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
        if(heads.size!==72||bodies.size!==1) throw Error(job+sex);
      }
      delete slots[0].look;
      saveSlots();
      initLobby();
      return [count,slots[0].job];
    }),[40*2*9*8,'헌터']);
    assert.equal(await page.evaluate(()=>{
      let checked=0;
      for(const [job,base] of rebirthOutfits) for(const sex of ['m','f']){
        const fit=outfits.get(job)[sex];
        const before=base==='노비스'?baldFrame(sex):jobBody(outfits.get(base)[sex],sex);
        const after=jobBody(fit,sex);
        const read=source=>{
          const ctx=spriteCanvas().getContext('2d');
          ctx.drawImage(source,0,0);
          return ctx.getImageData(0,160,240,320).data;
        };
        const a=read(before), b=read(after);
        let changed=0;
        for(let i=0;i<a.length;i+=4){
          if(a[i+3]!==b[i+3]) throw Error(job+sex+' 윤곽 변경');
          if(a[i]!==b[i]||a[i+1]!==b[i+1]||a[i+2]!==b[i+2]) changed++;
        }
        if(changed<500) throw Error(job+sex+' 의상 색 미적용');
        checked++;
      }
      return checked;
    }),40);
    await page.click('#stage-go');
    await page.evaluate(()=>closeModal());
    await barber();
    await page.click('#appearance button:last-child');
    await apply();
    assert.equal((await saved()).look.sex,'f');
    for(const job of ['세이지','로그','알케미스트','바드','댄서','몽크']) for(const sex of ['m','f']){
      assert.ok(await page.evaluate(([sex,job])=>{
        const wrap=document.createElement('div');
        wrap.innerHTML=lobbyDoll({sex,style:0,color:7},job);
        return wrap.querySelector('[data-outfit]')?.dataset.outfit===job &&
          outfits.get(job)[sex].sheet.naturalWidth===240;
      },[sex,job]));
      const count=await page.evaluate(([sex,job])=>new Set(noviceStyles[sex].map((_,style)=>
        lobbyDoll({sex,style,color:7},job))).size,[sex,job]);
      assert.equal(count,9);
    }
    assert.deepEqual(errors,[]);
    console.log('PASS hair');
  }finally{await browser.close();}
})();
