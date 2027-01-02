'use strict';
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const path=require('node:path');
const fs=require('node:fs');
const os=require('node:os');
const {execFileSync}=require('node:child_process');
const {pathToFileURL}=require('node:url');

(async()=>{
  const root=path.resolve(__dirname,'..');
  const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH});
  const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'textrag-head-'));
  try{
    const page=await browser.newPage({viewport:{width:320,height:740}});
    const errors=[];
    page.on('pageerror',e=>errors.push(e.message));
    await page.route('https://**/*',r=>r.abort());
    // 시험용 표식은 임시 폴더에만 만든다. 배포본과 캐릭터 원본은 바꾸지 않는다.
    const folder=path.join(tmp,'source','headgear');
    fs.mkdirSync(folder,{recursive:true});
    fs.mkdirSync(path.join(tmp,'source','data'));
    fs.copyFileSync(path.join(root,'source/data/db-items.json'),path.join(tmp,'source/data/db-items.json'));
    for(const [file,y,color] of [['햇',4,'red'],['햇.f',4,'yellow'],['안대',100,'lime'],['마스크',130,'blue']]){
      const png=await page.evaluate(([y,c])=>{
        const el=document.createElement('canvas');el.width=240;el.height=480;
        const ctx=el.getContext('2d');ctx.fillStyle=c;ctx.fillRect(110,y,20,12);ctx.fillRect(100,80,8,8);
        return el.toDataURL().split(',')[1];
      },[y,color]);
      fs.writeFileSync(path.join(folder,file+'.png'),Buffer.from(png,'base64'));
    }
    const catalog=execFileSync('python',['-B','-X','utf8','-c',
      'import build,sys;build.BASE=sys.argv[1];print(build.headgear_catalog())',tmp],{cwd:root,encoding:'utf8'}).trim();
    assert.equal(JSON.parse(catalog).length,4);
    const html=fs.readFileSync(path.join(root,'index.html'),'utf8');
    const fixture=html.replace(/const headgearCatalog=.*?;\r?$/m,()=> 'const headgearCatalog='+catalog+';');
    assert.notEqual(fixture===html,true);
    const file=path.join(tmp,'fixture.html');
    fs.writeFileSync(file,fixture);
    await page.goto(pathToFileURL(file).href);
    await page.click('#stage-go');
    await page.fill('#nn','밤하늘');
    await page.waitForFunction(()=>[...spriteSheets,...headgearImages.values()].every(i=>i.naturalWidth));
    await page.evaluate(async()=>{
      window.checkGear=(selector,top='255,0,0')=>{
        const canvas=document.querySelector(selector+' canvas.novice-sprite');
        if(!canvas)throw Error(selector);
        const ctx=canvas.getContext('2d'), at=(x,y)=>ctx.getImageData(x,y,1,1).data.slice(0,3).join();
        for(const [x,y,want] of [[115,7,top],[115,102,'0,255,0'],[115,133,'0,0,255'],[102,82,top]]){
          if(at(x,y)!==want)throw Error(selector+' '+y+' '+at(x,y));
        }
      };
      checkGear('#maker-doll');
      $('headgear-toggle').click();
      if($('maker-doll').querySelector('canvas').dataset.gear)throw Error('숨김');
      $('headgear-toggle').click();checkGear('#maker-doll');
    });
    await page.click('#modal-actions .ok');
    await page.waitForSelector('#app');
    await page.evaluate(async()=>{
      closeModal();
      const p=G.player, keys=['투구_상단','투구_중단','투구_하단'];
      const checkAll=()=>['#char-emoji','#stats-face','#eq-doll-fig'].forEach(s=>checkGear(s));
      checkAll();
      const data=()=>$('char-emoji').querySelector('canvas.novice-sprite').getContext('2d').getImageData(0,0,240,480).data;
      const original=data();
      const same=()=>{const now=data();return original.every((v,i)=>v===now[i])};
      for(const slot of keys){
        const item=p.equip[slot];
        unequipItem(slot);closeModal();
        if(same()||$('char-emoji').querySelector('canvas').dataset.gear.split(',').length!==2)throw Error('해제 '+slot);
        equipItem(item);closeModal();
        checkAll();
        if(!same())throw Error('재장착 '+slot);
      }
      p.equip['투구_상단']='+7 햇 [1] <윌로우 카드>';updateUI();checkAll();
      p.job='하이위저드';updateUI();checkAll();
      showJobTreeModal();selectJobNode('JOB_SWD');checkGear('#jobtree-detail');closeModal();
      openModal('대화',buildJobDialogHtml({speaker:'player',text:'안녕'},p),[]);
      checkGear('.player-speaker');closeModal();
      G.currentMap=DB.npcs['이발사'].map;openBarber();checkGear('#maker-doll');closeModal();
      const ch=JSON.parse(JSON.stringify(p));
      slots[0]=ch;slots[1]={...ch,look:{...ch.look,sex:'f'}};saveSlots();
      await rmgPrepareImport(0,JSON.stringify(slots[1]));
      await Promise.all([...headgearImages.values()].map(i=>i.decode()));
      drawNovices(document);
      checkGear('#rmg-cmp tr:first-child td:nth-child(2)','255,255,0');
      checkGear('#rmg-cmp tr:first-child td:nth-child(3)');
      closeModal();initLobby();
      checkGear('.char-slot:nth-child(1)');
      checkGear('.char-slot:nth-child(2)','255,255,0');
      const root=document.createElement('div');
      root.id='test-headgear';
      document.body.append(root);
      for(const job of Object.values(DB.jobCode))for(const sex of ['m','f']){
        root.innerHTML=lobbyDoll({...p.look,sex},job,p.equip);
        drawNovices(root);
        checkGear('#test-headgear',sex==='f'?'255,255,0':'255,0,0');
      }
      root.innerHTML=lobbyDoll(p.look,'노비스',{});drawNovices(root);
      const pixels=c=>c.getContext('2d').getImageData(0,0,240,480).data;
      const bare=pixels(root.querySelector('canvas'));
      const saved=pixels(noviceFrame(p.look.sex,p.look.style,p.look.color,p.look));
      if(!bare.every((v,i)=>v===saved[i]))throw Error('머리 캐시 변경');
    });
    assert.deepEqual(errors,[]);
    console.log('PASS headgear');
  }finally{
    await browser.close();
    if(path.dirname(tmp)===path.resolve(os.tmpdir())&&path.basename(tmp).startsWith('textrag-head-'))fs.rmSync(tmp,{recursive:true,force:true});
  }
})().catch(e=>{console.error(e);process.exitCode=1});
