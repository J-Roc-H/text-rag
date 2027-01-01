'use strict';
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH});
 try{
  const page=await browser.newPage({viewport:{width:390,height:844}});
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  page.setDefaultTimeout(5000);
  await page.route('https://**/*',r=>r.abort());
  await page.goto(require('node:url').pathToFileURL(require('node:path').resolve(__dirname,'../index.html')).href);
  await page.click('#stage-go');await page.fill('#nn','사냥시험');
  await page.click('#modal-actions .ok');await page.waitForSelector('#app');
  await page.evaluate(()=>{closeModal();updateUI()});
  await page.click('#hunt-btn');
  await page.locator('.modal-body summary').first().click();
  assert(await page.evaluate(()=>!G.autoHunt));
  await page.locator('.modal-body summary').first().click();
  assert(await page.evaluate(()=>{
    const egg=createCombatMonster('494',DB.monsters['494'],{currentHp:10});
    const ai=evaluateMonsterAi(egg);
    const active={sourceId:'1',currentHp:10,provoked:true};
    return egg.name==='도둑벌레 알'&&!ai.canCounterattack&&!ai.canMove&&counterattackCount([active,active,egg])===2;
  }));
  assert(!(await page.locator('#modal-body').innerText()).includes('도둑벌레 알'));
  assert.match(await page.locator('#modal-body').innerText(),/한 대 \d+% · 피격 \d+%/);
  assert(await page.evaluate(()=>{
    const p=G.player,s=calcStats(),m=DB.monsters['46'];
    const before=JSON.stringify(p);
    const light={...s,hardDef:0,softDef:0,maxHp:500,hit:500,flee:500};
    const heavy={...light,hardDef:90};
    const report=companionJudgeMap(light,'mjolnir_08');
    report.js=report.js.filter(j=>j.m===m);
    const hint=huntMapHint(report,light);
    return hint.includes('아르고스') && hint.includes('⚠') && !hint.includes('내 명중')
      && estimatedMonsterBasicDamage(p,light,m)>estimatedMonsterBasicDamage(p,heavy,m)
      && JSON.stringify(p)===before;
  }));
  if(process.env.HUNT_MAP) await page.screenshot({path:process.env.HUNT_MAP});
  await page.locator('[onclick^="moveAndHunt"]').first().click();
  assert(await page.evaluate(()=>G.autoHunt));
  const results=await page.evaluate(()=>{
    clearTimeout(G.huntTimer);G.autoHunt=false;
    const p=G.player, base=Object.values(DB.monsters).find(m=>m.name==='포링');
    const original=Math.random;
    Math.random=()=>0.55;
    function fight(names,opts={}){
      G.combatWorld=null;G.combatRecord=null;G.cooldowns={};G.pendingManualOverride=null;
      Object.assign(p,{job:'마법사',baseLv:50,vit:10,int:1,agi:1,dex:1,sp:50,statusEffects:{},skillToggles:{},inventory:{},skills:{},hotbar:{},options:{huntStyle:'immediate',healHpPct:opts.threshold??60,hpPotPct:0}});
      names.forEach((name,i)=>{p.skills[name]=1;p.hotbar[HOTBAR_KEYS[i]]={name,type:'skill'}});
      p.statusEffects=opts.effects||{};p.skillToggles=opts.toggles||{};
      const t={...base,element:'무속성',elementLv:1,hp:90000,currentHp:90000,distance:1,atkDelay:5000,statusEffects:{},...opts.enemy};
      G.battles=[t];updateUI();p.hp=opts.hp??p.maxHp;p.sp=50;
      if(opts.manual) G.pendingManualOverride={type:'skill',name:opts.manual};
      const before=p.hp;processTurn();clearTimeout(G.huntTimer);
      return [p.sp,p.hp-before,G.combatWorld?.cast?.name||null];
    }
    try{
      return [
        fight(['응급치료','힐','해독','리커버리','큐어','몬스터 정보','턴 언데드']),
        fight(['응급치료'],{hp:10,threshold:0}),
        fight(['응급치료'],{hp:10,toggles:{응급치료:false}}),
        fight(['응급치료'],{hp:10}),
        fight(['힐'],{hp:10,enemy:{element:'불사속성'}}),
        fight(['블레싱'],{effects:{blessing:{turns:20,str:1,int:1,dex:1}}}),
        fight(['화이어 볼트','콜드 볼트'],{enemy:{element:'화속성',elementLv:4}}),
        fight(['몬스터 정보'],{manual:'몬스터 정보'})
      ];
    }finally{Math.random=original}
  });
  console.log(results);
  assert.deepEqual(results.slice(0,3).map(row=>row[0]),[50,50,50]);
  assert.deepEqual(results[3].slice(0,2),[47,5]);
  assert(results[4][0]<50&&results[4][1]>0);
  assert.equal(results[5][0],50);
  assert.equal(results[6][2],'콜드 볼트');
  assert.equal(results[7][0],40);
  await page.evaluate(()=>{window.__field=G.currentMap;window.__mob=G.battles[0];});
  const die=()=>page.evaluate(()=>{
    const p=G.player;p.skills={};p.hotbar={};p.hp=1;p.savedMap='프론테라';G.autoHunt=true;
    G.combatWorld=null;G.combatRecord=null;
    Object.assign(G.battles[0],{atkDelay:500,atk:9999,hit:999,element:'무속성'});
    const old=Math.random;Math.random=()=>0.5;
    try{processTurn();}finally{Math.random=old}
    const si=window.setInterval;let rest;window.setInterval=f=>{rest=f;return 0;};
    try{startRegenTimer();}finally{window.setInterval=si}
    rest(); // 복귀를 기다리는 사이에 자연 회복이 돌아도
    return p.hp;
  });
  assert.equal(await die(),0,'쓰러진 동안에는 회복하지 않는다');
  await page.waitForFunction(()=>G.player.hp===G.player.maxHp&&G.currentMap===window.__field&&G.autoHunt); // 저절로 사냥터로 돌아간다
  await page.evaluate(()=>{clearTimeout(G.huntTimer);G.player.totalKills=(G.player.totalKills||0)+1;G.battles=[window.__mob]; // 처치 없이 두 번 사망하면 자동 중지되므로 한 마리 처치 후 복귀 취소를 시험한다.
  });
  assert.equal(await die(),0);
  await page.getByRole('button',{name:/복귀 취소/}).click();
  await page.waitForFunction(()=>G.player.hp===G.player.maxHp&&mapKey(G.currentMap)===mapKey('프론테라'));
  assert(await page.evaluate(()=>!G.autoHunt&&mapKey(G.currentMap)===mapKey('프론테라')&&G.player.hp===G.player.maxHp));
  assert.match(await page.locator('#game-log').innerText(),/마지막 피격/);
  assert.deepEqual(errors,[]);
  console.log('OK - 이동·자동 스킬·수동 지정·마지막 피격·복귀 취소');
 }finally{await browser.close()}
})();
