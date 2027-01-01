'use strict';
// 호문쿨루스: 제조 → 소환 → 전투 → 쓰러짐·부활 → 돌보기 → 진화 → 방치 정산이 실제 게임에서 이어지는지 본다
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH});
 try{
 const page=await browser.newPage({viewport:{width:390,height:844}});
 page.setDefaultTimeout(5000);
 const errors=[];page.on('pageerror',e=>errors.push(e.message));page.on('dialog',d=>d.accept());
 await page.route('https://**/*',r=>r.abort());
 await page.goto(require('node:url').pathToFileURL(require('node:path').resolve(__dirname,'../index.html')).href);
 await page.click('.char-slot');await page.click('#stage-go');await page.fill('#nn','생명시험');
 await page.click('#modal-actions .ok');await page.waitForSelector('#app');
 const r=await page.evaluate(()=>{
  closeModal();
  const p=G.player, rand=Math.random, now=Date.now, out={};
  let clock=now(), logs=[]; Date.now=()=>clock;
  const real=log; log=function(m){ logs.push(String(m)); return real.apply(this,arguments); };
  let seed=7; const seeded=()=>((seed=(seed*1664525+1013904223)>>>0)/4294967296);
  Math.random=seeded;
  const OWN={'파머시':10,'러닝 포션':10,'생명 윤리':1,'안식':1,'콜 호문클루스':1,'리저렉션 호문클루스':5};
  function setup(mobs=1,mob={},extra={}){
   Object.assign(G,{autoHunt:true,battles:[],combatWorld:null,combatRecord:null,skillTiers:null,cooldowns:{},itemCooldowns:{},pendingManualOverride:null,currentMap:'프론테라 남쪽 평원 1'});
   Object.assign(p,{job:'알케미스트',baseLv:80,jobLv:50,baseExp:0,skills:{...OWN},equip:{무기:'액스'},hotbar:{},int:40,dex:60,agi:15,str:40,luk:30,vit:50,zeny:100000,statusEffects:{},
    options:{huntStyle:'immediate',hpPotPct:0,spPotPct:0,healHpPct:60}},extra);
   for(let i=0;i<mobs;i++) G.battles.push(createCombatMonster('1',DB.monsters['1'],{hp:900000,currentHp:900000,maxHp:900000,atk:60,hit:200,def:0,softDef:0,flee:0,atkDelay:1000,inflict:[],distance:1,element:'무속성',elementLv:1,...mob}));
   const s=calcStats(); p.maxHp=s.maxHp; p.maxSp=s.maxSp; p.hp=p.maxHp; p.sp=p.maxSp; p._lastStatusTickAt=clock; p.lastSpRegenTime=clock;
   logs=[]; return G.battles[0];
  }
  const step=(n=1,ms)=>{ for(let i=0;i<n;i++){ clock+=ms||calcStats().aspdDelay; processTurn(); clearTimeout(G.huntTimer); } };
  const born=(kind,lv=1,patch={})=>{ const h=p.companions.homun=homunCreate(kind,clock); if(lv>1) homunGainExp(p,DB.homunculus.exp.slice(0,lv-1).reduce((a,b)=>a+b,0)+1); return Object.assign(h,patch); };

  // 1. 재료를 사서 엠브리오를 만들고 부른다
  setup(); G.battles=[]; G.autoHunt=false;
  out.sells=DB.shops[DB.npcs['연금술 재료 상인'].shopId].slice();
  p.companions.homun=null; p.inventory={'이그드라실의 이슬':1,'생명의 씨앗':1,유리관:1,약사발:1,'일반 포션 제조 메뉴얼':1};
  Math.random=()=>0; svcShowCraftHub('파머시'); out.listed=document.getElementById('modal-body').innerText.includes('엠브리오');
  svcCraftOpen('pharmacy_embryo'); document.querySelector('[data-craft="1"]').click(); out.made=[p.inventory.엠브리오,p.inventory.유리관||0,p.inventory['일반 포션 제조 메뉴얼']];
  closeModal();
  p.inventory={}; useSkill('콜 호문클루스'); out.noEmbryo=[p.companions.homun,logs.pop()];
  p.inventory={엠브리오:2}; const sp=p.sp; Math.random=seeded; useSkill('콜 호문클루스');
  out.call=[p.companions.homun.kind in DB.homunculus.kinds,p.inventory.엠브리오,sp-p.sp]; useSkill('콜 호문클루스'); out.again=p.inventory.엠브리오;
  const seen={}; for(let i=0;i<400;i++){ p.companions.homun=null; p.inventory.엠브리오=1; homunCall(p,clock); seen[p.companions.homun.kind]=(seen[p.companions.homun.kind]||0)+1; } out.kinds=seen;

  // 2. 먼저 맞지 않은 선공 몬스터는 호문쿨루스를 노리고, 주인이 때린 적은 주인을 노린다
  const agg=Object.entries(DB.monsters).find(([id,m])=>!m.isMvp&&evaluateMonsterAi(createCombatMonster(id,m,{})).canCounterattack&&monsterAlert({...createCombatMonster(id,m,{})},evaluateMonsterAi(createCombatMonster(id,m,{}))));
  setup(0); born('AMISTR',60);
  for(let i=0;i<2;i++) G.battles.push(createCombatMonster(agg[0],agg[1],{hp:9e5,currentHp:9e5,maxHp:9e5,atk:80,hit:300,flee:0,def:0,softDef:0,atkDelay:1000,inflict:[],distance:1}));
  G.battles.push({...G.battles[0]}); p.hp=p.maxHp; out.crowd=[combatDanger(p,calcStats()).includes('포위'),G.battles.every(m=>m.aimAt==null)];   // 표시는 표적을 정하지 않는다
  G.battles.forEach(m=>m.aimAt='player'); out.crowd.push(combatDanger(p,calcStats()).includes('포위')); G.battles.forEach(m=>m.aimAt=null); G.battles.pop();
  step(6); out.aims=G.battles.map(m=>m.aimAt); out.hurt=(G.combatRecord.rawEvents||[]).filter(e=>e.type==='homun_hurt').length;
  out.homunHits=(G.combatRecord.rawEvents||[]).filter(e=>e.type==='damage_dealt'&&e.action==='homun').length;
  // 네 종류 모두 때린다
  out.damage={}; for(const k of Object.keys(DB.homunculus.kinds)){ setup(); born(k,50); step(20); out.damage[k]=Math.round(G.battles[0].homunDmg); }

  // 3. 기술 16종
  const use=(kind,skills,steps=10,patch={},mob={},extra={})=>{ setup(1,mob,extra); const h=born(kind,70,{skills,evolved:true,intimacy:95000,...patch}); h.sp=homunStats(h).maxSp; return h; };
  let h=use('LIF',{HLIF_HEAL:5}); p.inventory={'레드 슬림 포션':2}; p.hp=Math.floor(p.maxHp/2); const hp0=p.hp; homunSupport(p,h,Math.random); out.heal=[p.hp-hp0,homunHealAmount(h,homunStats(h),5),p.inventory['레드 슬림 포션']];
  h=use('LIF',{HLIF_AVOID:5}); homunSupport(p,h,Math.random); out.avoid=homunSearchMul(p);
  h=use('LIF',{HLIF_BRAIN:5}); out.brain=[homunStats(h).maxSp,Math.floor(h.maxSp*1.05)];
  h=use('LIF',{HLIF_CHANGE:3}); h.sp=100; h.hp=5; h.maxSp=200; homunSupport(p,h,Math.random); const ch=homunStats(h); out.change=[h.hp===ch.maxHp,h.buffs.HLIF_CHANGE.lv]; clock+=300000; homunPass(p,clock); out.changeEnd=[h.hp,h.sp];
  h=use('AMISTR',{HAMI_CASTLE:5}); G.battles[0].aimAt='player'; h.auto={}; homunSupport(p,h,Math.random); out.castle=G.battles[0].aimAt;
  h=use('AMISTR',{HAMI_DEFENCE:5}); const vit0=calcStats().vit, def0=homunStats(h).def; homunSupport(p,h,Math.random); out.defence=[calcStats().vit-vit0,homunStats(h).def-def0];
  h=use('AMISTR',{HAMI_SKIN:5}); out.skin=[homunStats(h).maxHp,Math.floor(h.maxHp*1.1)];
  h=use('AMISTR',{HAMI_BLOODLUST:3}); h.maxSp=200; h.sp=150; h.hp=100; homunSupport(p,h,Math.random); out.lust=homunStats(h).atkPct;
  h=use('FILIR',{HFLI_MOON:5}); homunPass(p,clock); homunTurn(p,2000,Math.random); homunTurn(p,2000,Math.random); setup.x=0; ensureCombatRecord(); ensureCombatWorld(); homunTurn(p,3000,Math.random); out.moon=(G.combatRecord.rawEvents||[]).filter(e=>e.skill==='문라이트').length;
  h=use('FILIR',{HFLI_FLEET:5,HFLI_SPEED:5}); h.maxSp=300; h.sp=300; const d0=homunStats(h); homunSupport(p,h,Math.random); homunSupport(p,h,Math.random); const d1=homunStats(h); out.fleet=[d1.delay<d0.delay,d1.atkPct,d1.flee-d0.flee];
  h=use('FILIR',{HFLI_SBR44:3}); ensureCombatRecord(); ensureCombatWorld(); homunUse(p,'HFLI_SBR44',()=>0); out.sbr=[Math.round(G.battles[0].homunDmg),h.intimacy];
  h=use('VANILMIRTH',{HVAN_CAPRICE:5}); ensureCombatRecord(); ensureCombatWorld(); homunTurn(p,3000,Math.random); out.caprice=(G.combatRecord.rawEvents||[]).filter(e=>e.skill==='카프리스').length;
  h=use('VANILMIRTH',{HVAN_CHAOTIC:5}); h.maxSp=200; p.hp=Math.floor(p.maxHp/3); h.hp=10; out.chaotic=0; for(let i=0;i<20;i++){ h.sp=100; const a=p.hp+h.hp; homunSupport(p,h,Math.random); if(p.hp+h.hp>a) out.chaotic++; }
  h=use('VANILMIRTH',{HVAN_INSTRUCT:5}); out.learn=[homunStats(h).int-Math.floor(h.stat.int/10),homunStats(h).str-Math.floor(h.stat.str/10)];
  h=use('VANILMIRTH',{HVAN_EXPLOSION:3}); ensureCombatRecord(); ensureCombatWorld(); const boom=homunStats(h).maxHp*2; homunUse(p,'HVAN_EXPLOSION'); out.boom=[Math.round(G.battles[0].homunDmg),boom,h.state];

  // 4. 쓰러지면 자동사냥은 계속되고, 부활을 스스로 쓴다
  setup(1,{atk:9999,hit:999}); h=born('FILIR',20,{autoRevive:false}); G.battles[0].aimAt='homun'; p.sp=p.maxSp; for(let i=0;i<20&&h.state==='active';i++) step();
  out.fall=[h.state,p.hp>0,G.battles.length,G.autoHunt]; G.battles[0].atk=1; h.autoRevive=true; step(12); out.revive=[h.state,h.hp>0];
  // 안식: HP 80% 미만이면 거절, 쉬는 동안 배고픔이 멈춘다
  setup(0); G.autoHunt=false; h=born('LIF',10); h.hp=1; useSkill('안식'); const no=h.state; h.hp=homunStats(h).maxHp; useSkill('안식'); const hunger=h.hunger; homunAdvance(p,clock+9e6); out.rest=[no,h.state,h.hunger===hunger];
  p.inventory={엠브리오:1}; useSkill('콜 호문클루스'); out.wake=[h.state,p.inventory.엠브리오];

  // 5. 함께 잡은 보상: 직업 경험치는 호문쿨루스 몫만큼 사라지고, 둘이 때렸으면 25% 더한다
  setup(); h=born('LIF',50); out.share=[homunShareExp(p,{currentHp:0,maxHp:100,homunDmg:40},1000,1000),homunShareExp(p,{currentHp:0,maxHp:100,homunDmg:0},1000,1000),homunShareExp(p,{currentHp:0,maxHp:100,homunDmg:100},1000,1000)];

  // 6. 저장을 거쳐도 그대로
  const copy=JSON.parse(JSON.stringify(p)); normalizeSave(copy); out.saved=JSON.stringify(copy.companions.homun)===JSON.stringify(p.companions.homun);
  // 7. 진화
  h.intimacy=91100; p.inventory={'현자의 돌':1}; const str=h.stat.str; out.evolve=[homunEvolve(p,()=>0),h.evolved,h.intimacy,h.stat.str-str,p.inventory['현자의 돌']||0];
  Math.random=rand; Date.now=now; log=real; G.battles=[]; G.autoHunt=false; updateUI(); return out;
 });
 if(process.env.SHOW) console.log(JSON.stringify(r,null,1));
 assert.deepEqual(r.sells,['유리관','이그드라실의 이슬','생명의 씨앗']);
 assert(r.listed,'제조 목록에 엠브리오가 있어야 한다');
 assert.deepEqual(r.made,[1,0,1]); assert.equal(r.noEmbryo[0],null); assert.match(r.noEmbryo[1],/엠브리오 1개가 필요/);
 assert.deepEqual(r.call,[true,1,10]); assert.equal(r.again,1,'이미 곁에 있으면 엠브리오를 쓰지 않는다');
 assert.equal(Object.keys(r.kinds).length,4); for(const n of Object.values(r.kinds)) assert(n>60&&n<140,JSON.stringify(r.kinds));
 assert.deepEqual(r.aims,['player','homun']); assert(r.hurt>0&&r.homunHits>0);
 for(const [k,n] of Object.entries(r.damage)) assert(n>0,k);
 assert.deepEqual(r.heal,[r.heal[1],r.heal[1],1]); assert.equal(r.avoid,0.5); assert.equal(r.brain[0],r.brain[1]);
 assert.deepEqual(r.change,[true,3]); assert.deepEqual(r.changeEnd,[10,10]); assert.equal(r.castle,'homun');
 assert.deepEqual(r.defence,[10,10]); assert.equal(r.skin[0],r.skin[1]); assert.equal(r.lust,150);
 assert(r.moon>0); assert.deepEqual(r.fleet,[true,130,60]); assert.deepEqual(r.sbr,[285000,100]); assert(r.caprice>0); assert(r.chaotic>5);
 assert.deepEqual(r.learn,[5,4]); assert.deepEqual(r.boom,[r.boom[1],r.boom[1],'dead']);
 assert.deepEqual(r.fall,['dead',true,1,true]); assert.deepEqual(r.revive,['active',true]);
 assert.deepEqual(r.rest,['active','rest',true]); assert.deepEqual(r.wake,['active',1]);
 assert.deepEqual(r.share,[{exp:1250,jexp:750},{exp:1000,jexp:1000},{exp:1000,jexp:0}]);
 assert(r.saved); assert.deepEqual(r.evolve,[true,true,1000,10,0]);

 // 방치: 접속 중과 같은 전투를 돌리고 결산에 한 줄이 남는다
 const away=await page.evaluate(()=>{
  const p=G.player; closeModal(); p.skills={...p.skills}; p.equip={무기:'액스'}; p.inventory={가렛:500,빨간포션:0};
  const h=p.companions.homun=homunCreate('FILIR',Date.now()-4*3600e3); G.currentMap='prt_fild08'; G.battles=[]; G.combatWorld=null; G.huntRest=null; G.autoHunt=true;
  p.hp=p.maxHp; const t0=performance.now(); processOfflineTicks(4*3600e3,false); const ms=performance.now()-t0; G.autoHunt=false; clearTimeout(G.huntTimer);
  const ok={lv:h.lv,ms,fed:500-(p.inventory.가렛||0),hunger:h.hunger,intimacy:h.intimacy};
  return ok;
 });
 if(process.env.SHOW) console.log(JSON.stringify(away));
 assert(away.lv>1); assert(away.fed>=20&&away.fed<=25,JSON.stringify(away)); assert(away.intimacy>2100); assert(away.ms<9000);
 await page.waitForSelector('.away-sum'); assert.match(await page.innerText('.away-sum'),/필리르: Lv 1→\d+ · 가렛 \d+개 먹음/);
 const shot=async n=>{ if(process.env.HOMUN_PROOF) await page.screenshot({path:`${process.env.HOMUN_PROOF}/${n}.png`}); };
 await shot('away');
 await page.evaluate(()=>{ closeModal(); const h=G.player.companions.homun; h.points=2; homunSyncButton(); showHomunModal(); });
 for(const [w,t] of [[390,'phone'],[1280,'pc']]){
  await page.setViewportSize({width:w,height:844}); await shot('window-'+t);
  assert(await page.evaluate(()=>{ const b=document.getElementById('modal-body'); return b.scrollWidth<=b.clientWidth+1; }),t+' 가로 넘침');
 }
 await page.click('.hm-btns button:has-text("배우기")'); assert.equal(await page.evaluate(()=>G.player.companions.homun.skills.HFLI_MOON),1);
 await page.click('.hm-btns button:has-text("자동 켬")'); assert.equal(await page.evaluate(()=>G.player.companions.homun.auto.HFLI_MOON),false);
 assert.deepEqual(r.crowd,[false,true,true]);
 // 조언: 친밀도가 낮으면 숫자만, 높으면 권유까지. 세 이야기가 돌아가며 나오고, 꺼 두어도 직접 물으면 답한다
 const talk=await page.evaluate(()=>{
  const p=G.player,h=p.companions.homun,s=calcStats(),out=[],real=log; log=function(m){ out.push(String(m)); return real.apply(this,arguments); };
  p.skills['파머시']=10; p.skills['러닝 포션']=10; p.inventory={가렛:1,빨간허브:20,빈포션병:20,약사발:20,'일반 포션 제조 메뉴얼':1};
  p.combatRecords=[{startedTick:0,endedTick:5,rawEvents:[{type:'kill',monster:'포링'},{type:'damage_taken',monster:'포링',amount:10}]}];
  h.points=0; p.companions.advice={on:true,quietUntil:0,lastSaid:{}}; let t=Date.now(); const counts=[];
  for(let i=0;i<3;i++){ homunAdvice(p,s,false,t); t+=60000; homunAdvice(p,s,false,t); counts.push(out.length); t+=9*60000; }
  const keys=Object.keys(p.companions.advice.lastSaid).sort(), few=homunSelfAdvice(p,h), low=out.find(x=>x.includes(few[0])), kinds={};
  h.intimacy=95000; p.companions.advice.on=false; out.length=0; const asked=homunAdvice(p,s,true); const high=out.find(x=>x.includes(few[2]));
  for(const k of Object.keys(DB.homunculus.kinds)){ h.kind=k; kinds[k]=homunBattleAdvice(p,s,h); } h.kind='FILIR';
  p.companions.advice.on=true; log=real; return {counts,keys,low:!!low&&!low.includes(few[1]),asked,high:!!high,kinds,trade:homunTradeAdvice(p,s)};
 });
 if(process.env.SHOW) console.log(JSON.stringify(talk,null,1));
 assert.deepEqual(talk.counts,[1,2,3]); assert(talk.low&&talk.asked&&talk.high);
 assert.deepEqual(talk.keys,talk.trade?['homun:battle','homun:self','homun:trade']:['homun:battle','homun:self']);
 for(const [k,v] of Object.entries(talk.kinds)) assert(v&&v.length===3&&!/NaN|undefined/.test(v.join()),k);
 await page.setViewportSize({width:390,height:844}); await page.evaluate(()=>{ showHomunModal(); document.getElementById('modal-body').scrollTop=9999; }); await shot('window-bottom');
 assert.deepEqual(errors,[]);
 console.log('homunculus-e2e: OK');
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exit(1);});
