// 플레이 경험 개선 회귀 시험 — 원작 경험치표·옛 세이브 이관, 첫 10분, 요약 로그 (빌드된 index.html 기준)
const assert=require('node:assert/strict'),http=require('node:http'),fs=require('node:fs'),path=require('node:path');
const {chromium}=require('playwright');
const html=fs.readFileSync(path.resolve(__dirname,'..','index.html'));
(async()=>{
  const srv=http.createServer((q,r)=>{r.setHeader('content-type','text/html; charset=utf-8');r.end(html);});
  await new Promise(r=>srv.listen(0,'127.0.0.1',r));
  const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH});
  try{
    const page=await browser.newPage({viewport:{width:375,height:812}}),errors=[];
    page.on('pageerror',e=>errors.push(e.message));
    await page.goto(`http://127.0.0.1:${srv.address().port}/`);
    const shot=async n=>{if(process.env.SHOT_DIR)await page.screenshot({path:path.join(process.env.SHOT_DIR,n+'.png')});};
    const fits=()=>page.evaluate(()=>{const w=innerWidth,bad=[...document.querySelectorAll('.char-slot,.lobby-btn,.lobby-title,.modal-box,.modal-box *')].filter(e=>e.offsetWidth&&(e.getBoundingClientRect().right>w+1||e.getBoundingClientRect().left<-1));return {w:document.documentElement.scrollWidth,inner:w,bad:bad.length};});
    // 2단계 — 첫 화면과 생성 창이 휴대폰 폭에 들어온다
    await page.locator('.char-slot.empty').first().waitFor(); await shot('1-lobby');
    assert(await page.evaluate(()=>[...document.querySelectorAll('.char-slot')].every(c=>[...c.children].every(k=>k.getBoundingClientRect().bottom<=c.getBoundingClientRect().bottom))),'단추가 칸 밖으로 나오지 않는다');
    let f=await fits(); assert.equal(f.bad,0); assert(f.w<=375&&f.inner===375,JSON.stringify(f));
    await page.locator('.char-slot.empty').first().click({position:{x:20,y:20}}); await page.locator('#stage-go').click(); await shot('2-create');
    f=await fits(); assert.equal(f.bad,0);
    assert(await page.evaluate(()=>{const b=document.querySelector('#modal-actions .ok').getBoundingClientRect();return b.top>=0&&b.bottom<=innerHeight;}),'생성 단추가 첫 화면에 보인다');
    await page.getByRole('button',{name:'생성',exact:true}).click();
    // 만들면 바로 시작하고, 노인 안내가 첫 화면에 있다
    assert.equal(await page.evaluate(()=>G.player&&G.player.job),'노비스');
    const guide=page.locator('#action-status .as-alert',{hasText:'친절한 노인과 대화'});
    await guide.waitFor(); await shot('3-start'); await guide.click();
    assert.match(await page.locator('.modal-box').innerText(),/친절한 노인/); await shot('4-elder');
    await page.evaluate(()=>{closeModal();showNpcModal();});
    assert.match(await page.locator('.ai-scene-row').first().innerText(),/친절한 노인/);
    // 1단계 — 원작 값
    const exp=await page.evaluate(()=>{closeModal();return {
      b:[1,50,80].map(l=>baseExpNeed({baseLv:l})), h:baseExpNeed({baseLv:1,rebirth:true}),
      j:[['노비스',1],['소드맨',1],['기사',1],['노비스 하이',1],['소드맨 하이',1],['로드나이트',1]].map(a=>jobExpNeed(...a)),
      all:Object.values(DB.jobCode).filter(j=>!(jobExpNeed(j,1)<Infinity)),
      sum:Array.from({length:49},(_,i)=>jobExpNeed('소드맨',i+1)).reduce((a,b)=>a+b)};});
    assert.deepEqual(exp,{b:[9,115254,3681024],h:10,j:[10,30,144,11,60,288],all:[],sum:3753621});
    // 레벨업·방치 정산이 같은 표를 쓴다
    const lv=await page.evaluate(()=>{const p={job:'소드맨',jobLv:1,jobExp:0,skillPoints:0};gainJobExp(p,1000,true);return {lv:p.jobLv,sp:p.skillPoints,got:jobExpGained(p,1,0)};});
    assert(lv.lv>1&&lv.sp===lv.lv-1); assert.equal(lv.got,1000);
    // 옛 세이브: 레벨 그대로, 막대는 비율로, 한 번만
    const mig=await page.evaluate(()=>{const base=JSON.parse(JSON.stringify(slots[0]));
      const run=o=>{const p=Object.assign(JSON.parse(JSON.stringify(base)),o);delete p.expCanon;migrateSave(p);const once=[p.baseLv,p.jobLv,p.baseExp,p.jobExp];migrateSave(p);return {once,twice:[p.baseLv,p.jobLv,p.baseExp,p.jobExp]};};
      return [run({job:'소드맨',baseLv:50,jobLv:20,baseExp:LEGACY_BASE_EXP[50]/2,jobExp:500}),run({job:'기사',baseLv:99,jobLv:50,baseExp:7,jobExp:123456}),run({job:'소드맨',baseLv:10,jobLv:2,baseExp:1e9,jobExp:1e9}),run({job:'로드나이트',rebirth:true,baseLv:80,jobLv:60,baseExp:0,jobExp:0})];});
    mig.forEach(m=>assert.deepEqual(m.once,m.twice));
    assert.deepEqual(mig[0].once.slice(0,3),[50,20,57627]);
    assert.equal(mig[0].once[3],await page.evaluate(()=>Math.floor(jobExpNeed('소드맨',20)/2)));
    assert.deepEqual(mig[1].once,[99,50,7,123456]);
    assert.deepEqual(mig[2].once.slice(0,2),[10,2]);
    // 3단계 — 실제 사냥 경로로 돌려 탭마다 보이는 줄을 센다
    const logs=await page.evaluate(()=>{
      clearTimeout(G.huntTimer); document.getElementById('game-log').innerHTML='';
      Object.assign(G.player,{str:60,agi:60,dex:60,vit:60}); G.currentMap='prt_fild08'; G.autoHunt=true;
      const k0=G.player.totalKills||0; let n=0;
      while((G.player.totalKills||0)-k0<30&&n++<6000){ if(!G.battles.length)spawnMonsters();else processTurn(); clearTimeout(G.huntTimer); }
      const vis=()=>[...document.querySelectorAll('#game-log .le')].filter(e=>e.offsetHeight>0).map(e=>({c:e.className,t:e.textContent}));
      const out={kills:G.player.totalKills-k0,all:vis()};
      for(const k of ['lf-summary','lf-battle','lf-loot','lf-sys']){document.querySelector(`[data-lf="${k}"]`).click();out[k]=vis();}
      document.querySelector('[data-lf="lf-summary"]').click(); return out;});
    assert(logs.kills>=30); await shot('5-log');
    assert.equal(logs.all.filter(x=>x.c.includes('kill-sum')).length,logs.kills);
    assert(logs.all.some(x=>/dmg-dealt|crit/.test(x.c)));
    assert(!logs['lf-summary'].some(x=>/lg-detail/.test(x.c)));
    console.log(`처치 ${logs.kills}: 요약 ${logs['lf-summary'].length}줄, 전투 ${logs['lf-battle'].length}줄, 보상 ${logs['lf-loot'].length}줄`);
    console.log(logs['lf-summary'].filter(x=>!x.c.includes('kill-sum')).map(x=>x.c+' | '+x.t).slice(0,25).join('\n'));
    assert(logs['lf-summary'].length<=logs.kills*2.5);
    assert(logs['lf-battle'].some(x=>/dmg-dealt|crit/.test(x.c))&&logs['lf-battle'].some(x=>/처치!/.test(x.t)));
    assert(logs['lf-sys'].some(x=>/EXP \+/.test(x.t)));
    assert(!logs['lf-battle'].some(x=>x.c.includes('kill-sum')));
    // MVP전은 요약에서도 공방이 보이고, 공방이 200줄을 넘어도 요약은 밀려나지 않는다
    const cap=await page.evaluate(()=>{document.getElementById('game-log').innerHTML='';log('남을 줄','kill-sum');G.battles=[{name:'x',isMvp:false}];for(let i=0;i<300;i++)log('때림 '+i,'dmg-dealt');for(let i=0;i<9;i++)log('같은 판정','dmg-dealt');
      const r={same:document.querySelector('#game-log .log-repeat')?.textContent,keep:!!document.querySelector('.kill-sum'),d:document.querySelectorAll('.lg-detail').length};G.battles=[{name:'x',isMvp:true}];log('보스 때림','dmg-dealt');r.mvp=document.getElementById('game-log').lastChild.offsetHeight>0;G.battles=[];G.autoHunt=false;
      logState.following=false;logState.newCount=0;log('숨김','system lg-detail');r.n0=logState.newCount;log('보임','system');r.n1=logState.newCount;return r;});
    assert.deepEqual(cap,{same:'×9',keep:true,d:200,mvp:true,n0:0,n1:1});
    assert.deepEqual(errors,[]);
    console.log('play-experience e2e passed');
  }finally{await browser.close();srv.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
