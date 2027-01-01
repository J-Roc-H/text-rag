// 게임 화면 UI 회귀 시험 — 창 제목줄, 휴대폰 로그 공간·핫바, 글자 크기, 알림 (빌드된 index.html 기준)
const assert=require('node:assert/strict'),http=require('node:http'),fs=require('node:fs'),path=require('node:path');
const {chromium}=require('playwright');
const LOG_MIN=345; // 개편 전 301px, 개편 후 364px (375×812)
const html=fs.readFileSync(path.resolve(__dirname,'..','index.html'));
(async()=>{
  const srv=http.createServer((q,r)=>{r.setHeader('content-type','text/html; charset=utf-8');r.end(html);});
  await new Promise(r=>srv.listen(0,'127.0.0.1',r));
  const browser=await chromium.launch({headless:true});
  try{
    for(const [w,h] of [[375,812],[320,640],[1280,800]]){
      const mobile=w<=700,page=await browser.newPage({viewport:{width:w,height:h}}),errors=[];
      page.on('pageerror',e=>errors.push(e.message));
      await page.goto(`http://127.0.0.1:${srv.address().port}/`);
      await page.locator('.char-slot.empty').first().click({position:{x:20,y:20}}); await page.locator('#stage-go').click();
      await page.getByRole('button',{name:'생성',exact:true}).click();
      const at=`${w}px`;
      // 로그 탭은 한 줄
      const chips=await page.evaluate(()=>[...document.querySelectorAll('.lf-chip')].filter(e=>e.offsetWidth).map(e=>{const r=document.createRange();r.selectNodeContents(e);return [e.textContent,new Set([...r.getClientRects()].map(x=>Math.round(x.top/12))).size,e.offsetHeight];}));
      chips.forEach(x=>assert(x[2]<=38,`${at} 탭 줄바꿈 ${x}`));
      // 창: ✕는 오른쪽 끝, 제목과 같은 높이
      for(const f of ['showInvModal','showMapModal','showSkillModal','showQuestModal','showMoreMenu']){
        const m=await page.evaluate(f=>{window[f]?window[f]():(0,eval)(f+'()');const b=document.querySelector('.modal-box').getBoundingClientRect(),x=document.querySelector('.modal-close').getBoundingClientRect(),t=document.querySelector('.modal-title-txt').getBoundingClientRect();
          const o={gap:b.right-x.right,dy:Math.abs((x.top+x.bottom)/2-(t.top+t.bottom)/2),hit:Math.min(x.width,x.height),over:[...document.querySelectorAll('.modal-box button')].some(e=>e.offsetWidth&&e.getBoundingClientRect().right>innerWidth+1)};closeModal();return o;},f);
        assert(m.gap<=4&&m.dy<=2&&m.hit>=44&&!m.over,`${at} ${f} ${JSON.stringify(m)}`);
      }
      // 핫바: 휴대폰은 등록한 칸 + 추가 칸 하나, PC는 12칸
      const hb=await page.evaluate(()=>{const p=G.player,v=()=>[...document.querySelectorAll('.hotbar-slot')].filter(e=>e.offsetWidth).length,o={};p.skills['배쉬']=1;p.skillPoints=1;p.hotbar={};updateUI();o.none=v();
        p.hotbar={w:{type:'skill',name:'배쉬'}};updateUI();o.one=v();document.querySelector('.hb-add').click();o.add=document.getElementById('modal-overlay').classList.contains('open');closeModal();
        p.hotbar=Object.fromEntries(HOTBAR_KEYS.map(k=>[k,{type:'skill',name:'배쉬'}]));updateUI();o.full=v();p.hotbar={};updateUI();return o;});
      assert.deepEqual(hb,mobile?{none:1,one:2,add:true,full:12}:{none:12,one:12,add:true,full:12},at);
      // 알림: 3개까지, 같은 문구는 합침, 휴대폰에서는 체력·제니를 가리지 않음
      const nt=await page.evaluate(()=>{document.getElementById('notif-area').innerHTML='';for(let i=0;i<6;i++)notify('알림'+i);const n=document.querySelectorAll('.notif').length;notify('같음');notify('같음');
        return {n,last:document.getElementById('notif-area').lastChild.textContent,total:document.querySelectorAll('.notif').length,top:document.querySelector('.notif').getBoundingClientRect().top,lp:document.getElementById('left-panel').getBoundingClientRect().bottom};});
      assert.equal(nt.n,3);assert.equal(nt.total,3);assert.equal(nt.last,'같음 ×2');if(mobile)assert(nt.top>nt.lp);
      // 글자 11px 미만 없음, 능력치 단추 크기
      const small=await page.evaluate(()=>{openCharDetail('stats');const o=[...document.querySelectorAll('#app *')].filter(e=>e.offsetWidth&&[...e.childNodes].some(n=>n.nodeType===3&&n.textContent.trim())&&parseFloat(getComputedStyle(e).fontSize)<11).map(e=>e.className+':'+e.textContent.slice(0,20));
        const b=[...document.querySelectorAll('#char-detail .stat-plus')].filter(e=>e.offsetWidth).map(e=>[e.offsetWidth,e.offsetHeight]);closeCharDetail();return {o,b};});
      assert.deepEqual(small.o,[],at);assert(small.b.length>=6);small.b.forEach(b=>assert(b[1]>=(mobile?40:32),`${at} ${b}`));
      assert(new Set(small.b.map(b=>b[1])).size===1,'+1과 최대의 높이가 같다');
      // 휴대폰 사냥 화면의 로그 높이: 적 한 마리, 스킬 하나 등록 (개편 전 같은 조건의 값보다 커야 한다)
      if(h===812){const r=await page.evaluate(()=>{G.currentMap='prt_fild08';toggleHunt();clearTimeout(G.huntTimer);if(!G.battles.length)spawnMonsters();G.battles=[G.battles[0]];G.player.hotbar={q:{type:'skill',name:'배쉬'}};updateUI();const v=document.getElementById('log-viewport').offsetHeight;G.autoHunt=false;G.battles=[];return v;});
        console.log('로그 높이',r);assert(r>=LOG_MIN,String(r));}
      // 휴대폰 적 안내: 피해 계산을 누르는 자리는 44px, 이름이 길고 HP가 큰 보스도 체력 막대가 보인다
      if(mobile){const c=await page.evaluate(()=>{const [id,d]=Object.entries(DB.monsters).filter(e=>e[1].hp>1e6).sort((a,b)=>b[1].name.length-a[1].name.length)[0];
          G.battles=[createCombatMonster(id,d,{currentHp:d.hp,distance:9,provoked:true,isMvp:true})];updateUI();document.getElementById('notif-area').innerHTML='';
          const b=document.querySelector('.hit-link button'),r=b.getBoundingClientRect(),x=r.left+r.width/2;let hit=0;for(let y=r.top-30;y<r.bottom+40;y++)if(document.elementFromPoint(x,y)===b)hit++;
          const o={hit,track:document.querySelector('.mon-hp-track').offsetWidth,name:document.querySelector('.mon-name').offsetWidth};G.battles=[];updateUI();return o;});
        console.log(at,'보스 카드',JSON.stringify(c));assert(c.hit>=42&&c.track>=20&&c.name>=40,`${at} ${JSON.stringify(c)}`);}
      // PC 전투 칸: 몬스터 정보가 잘리지 않는다
      if(!mobile){const cut=await page.evaluate(()=>{G.currentMap='prt_fild08';spawnMonsters();updateUI();const box=document.getElementById('mon-list').getBoundingClientRect().right,o=[...document.querySelectorAll('.mon-card *')].filter(e=>e.offsetWidth&&(e.getBoundingClientRect().right>box+1||(getComputedStyle(e).overflow==='hidden'&&e.scrollWidth>e.clientWidth+1))).map(e=>e.className+':'+e.textContent.slice(0,30));const n=document.querySelectorAll('.mon-card').length;G.battles=[];updateUI();return {n,o};});
        assert(cut.n>0);assert.deepEqual(cut.o,[],at);}
      // 어두운 화면 스킬 카드: 고른 뒤에도 바탕이 어둡다
      const lum=await page.evaluate(()=>{document.documentElement.setAttribute('data-theme','dark');showSkillModal();const o=[...document.querySelectorAll('.sk-node')].map(e=>Math.max(...getComputedStyle(e).backgroundColor.match(/\d+/g).slice(0,3).map(Number)));closeModal();document.documentElement.removeAttribute('data-theme');return o;});
      assert(lum.length>0);lum.forEach(v=>assert(v<90,`${at} 스킬 카드 바탕 ${v}`));
      assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false,at+' 가로 넘침');
      assert.deepEqual(errors,[]);await page.close();
    }
    console.log('ui-polish e2e passed');
  }finally{await browser.close();srv.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
