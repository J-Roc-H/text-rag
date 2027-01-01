// 퀘스트 목록 접기 회귀 시험 (빌드된 index.html 기준)
const assert=require('node:assert/strict'),http=require('node:http'),fs=require('node:fs'),path=require('node:path');
const {chromium}=require('playwright');
const html=fs.readFileSync(path.resolve(__dirname,'..','index.html'));
(async()=>{
  const srv=http.createServer((q,r)=>{r.setHeader('content-type','text/html; charset=utf-8');r.end(html);});
  await new Promise(r=>srv.listen(0,'127.0.0.1',r));
  const browser=await chromium.launch({headless:true});
  try{
    for(const [w,h] of [[375,812],[320,640],[1280,800]]){
      const page=await browser.newPage({viewport:{width:w,height:h}}),errors=[];
      page.on('pageerror',e=>errors.push(e.message));
      await page.goto(`http://127.0.0.1:${srv.address().port}/`);
      await page.locator('.char-slot.empty').first().click({position:{x:20,y:20}}); await page.locator('#stage-go').click();
      await page.getByRole('button',{name:'생성',exact:true}).click();
      const ids=await page.evaluate(()=>{const P=G.player,T=TUTORIAL_QUESTS,pick=f=>Object.keys(T).find(id=>P.quests[id]&&f(T[id]));
        const kill=pick(q=>q.type==='kill');P.quests[kill].state='active';P.quests[kill].count=1;
        const src=Object.keys(T).find(id=>(T[id].targets||[]).some(t=>t.questSource));P.quests[src]={state:'active'};
        showQuestModal();return {kill,src,total:T[kill].count};});
      // 처음에는 모두 한 줄로 접힌다
      const rows=await page.evaluate(()=>[...document.querySelectorAll('.qg-card')].map(c=>[c.offsetHeight,c.querySelector('.qg-body').offsetHeight,c.querySelector('.qg-head').getAttribute('aria-expanded')]));
      assert(rows.length>=10);rows.forEach(x=>{assert(x[0]>=44&&x[0]<=50,`${w}px 줄 높이 ${x}`);assert.equal(x[1],0);assert.equal(x[2],'false');});
      const head=id=>page.locator(`.qg-head[data-key="${id}"]`);
      assert.equal(await head(ids.kill).locator('em').innerText(),`1 / ${ids.total}`,'접힌 줄에 진행 수');
      if(process.env.SHOT_DIR)await page.screenshot({path:path.join(process.env.SHOT_DIR,`quest-${w}-접힘.png`)});
      // 아래쪽 카드를 눌러도 스크롤이 튀지 않고 그 카드만 열린다
      const last=page.locator('.qg-head').last();await last.scrollIntoViewIfNeeded();
      const top=()=>page.evaluate(()=>document.querySelector('.qg-wrap').scrollTop+document.querySelector('.modal-body').scrollTop);
      const t0=await top();await last.click();assert.equal(await top(),t0);assert.equal(await page.locator('.qg-card.open').count(),1);
      await last.click();assert.equal(await page.locator('.qg-card.open').count(),0);
      // 키보드로도 열리고, 창을 닫았다 열어도 유지된다
      await head(ids.kill).focus();await page.keyboard.press('Enter');
      await page.evaluate(()=>{closeModal();showQuestModal();});
      assert.equal(await head(ids.kill).getAttribute('aria-expanded'),'true');
      assert(await page.evaluate(()=>document.querySelector('.qg-card.open .qg-body').innerText.includes('지금 할 일')));
      if(process.env.SHOT_DIR)await page.screenshot({path:path.join(process.env.SHOT_DIR,`quest-${w}-펼침.png`)});
      // 현장 조사 퀘스트: 그 장소에서 조사 단추로 재료를 얻어 보고 단계까지 간다
      const done=await page.evaluate(id=>{const q=TUTORIAL_QUESTS[id];G.currentMap=q.targets.find(t=>t.questSource).questSource.map;(G.questCardOpen||={})[id]=true;showQuestModal();
        const b=()=>[...document.querySelectorAll('.qg-card.open button[onclick^=questGuideClaim]')].filter(e=>e.offsetWidth);const n=b().length;for(let i=0;i<9&&b().length;i++)b()[0].click();
        return {n,got:q.targets.filter(t=>t.questSource).every(t=>G.player.inventory[t.item]>=t.count)};},ids.src);
      assert(done.n>0,'조사 단추가 보인다');assert(done.got);
      assert.equal(await page.evaluate(()=>{const b=document.querySelector('.modal-box').getBoundingClientRect().right;return [...document.querySelectorAll('.qg-card *')].some(e=>e.offsetWidth&&e.getBoundingClientRect().right>b);}),false);
      assert.deepEqual(errors,[]);await page.close();
    }
    console.log('quest-fold e2e passed');
  }finally{await browser.close();srv.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
