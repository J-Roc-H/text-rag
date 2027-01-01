'use strict';
// 알케미스트 스킬·물약과 장비 파괴·수리가 실제 전투에서 작동하는지 본다
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH});
 try{
 const page=await browser.newPage({viewport:{width:390,height:844}});
 page.setDefaultTimeout(5000);
 const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.route('https://**/*',r=>r.abort());
 await page.goto(require('node:url').pathToFileURL(require('node:path').resolve(__dirname,'../index.html')).href);
 await page.click('.char-slot');await page.click('#stage-go');await page.fill('#nn','연금시험');
 await page.click('#modal-actions .ok');await page.waitForSelector('#app');
 const r=await page.evaluate(()=>{
  closeModal();
  const p=G.player, rand=Math.random, now=Date.now, out={};
  let clock=now(), logs=[];
  Date.now=()=>clock; Math.random=()=>0.5;
  const real=log; log=function(m){ logs.push(String(m)); return real.apply(this,arguments); };
  function setup(skills,extra={},mobs=1,mob={}){
   Object.assign(G,{autoHunt:false,battles:[],combatWorld:null,combatRecord:null,skillTiers:null,cooldowns:{},itemCooldowns:{},pendingManualOverride:null,currentMap:'프론테라 남쪽 평원'});
   Object.assign(p,{job:'알케미스트',baseLv:80,jobLv:50,skills,equip:{무기:'액스'},brokenGear:[],hotbar:Object.fromEntries(Object.keys(skills).map((name,i)=>['qwertyui'[i],{type:'skill',name}])),
    int:40,dex:60,agi:15,str:40,luk:30,vit:50,zeny:100000,inventory:{},statusEffects:{},options:{huntStyle:'immediate',hpPotPct:0,spPotPct:0,healHpPct:0}},extra);
   for(let i=0;i<mobs;i++) G.battles.push(createCombatMonster('1',DB.monsters['1'],{hp:900000,currentHp:900000,maxHp:900000,atkDelay:1e9,inflict:[],distance:1,element:'무속성',elementLv:1,def:0,softDef:0,statusEffects:{},...mob}));
   const s=calcStats(); p.maxHp=s.maxHp; p.maxSp=s.maxSp; p.hp=p.maxHp; p.sp=p.maxSp; p._lastStatusTickAt=clock; p.lastSpRegenTime=clock;
   logs=[]; return G.battles[0];
  }
  const step=(n=1,ms=1000)=>{ for(let i=0;i<n;i++){ clock+=ms; processTurn(); clearTimeout(G.huntTimer); } };
  const dealt=skill=>(G.combatRecord?.rawEvents||[]).filter(e=>e.type==='damage_dealt'&&e.skill===skill).map(e=>e.amount);

  // 1. 레지스트 물약
  setup({}); out.resist={};
  for(const [item,up,down] of [['레지스트 파이어포션','화속성','수속성'],['레지스트 콜드포션','수속성','풍속성'],['레지스트 썬더포션','풍속성','지속성'],['레지스트 어스포션','지속성','화속성']]){
   setup({}); p.inventory[item]=1; useItem(item,true);
   const hit=e=>incomingDamage(1000,{element:e,elementMatrix:DB.elementMatrix,kind:'magic'},calcStats());
   out.resist[item]=[hit(up),hit(down),Object.values(p.statusEffects)[0].turns,p.inventory[item]||0];
  }
  // 2. 포션 피쳐
  setup({'포션 피쳐':5,'러닝 포션':10}); p.hp=1; p.sp=1; p.inventory={노란포션:1,파란포션:1};
  const st=calcStats(); castPotionPitcher(3); out.pitchHp=[p.hp-1,Math.floor(205*2*(1+st.vit*0.02))]; out.pitchSp0=p.sp;
  p.sp=1; const hp=p.hp; G.cooldowns={}; castPotionPitcher(5); out.pitchSp=[p.sp,Math.min(p.maxSp,Math.floor(50*2*(1+st.int*0.02))),p.hp-hp];
  // 3. 식물: 자동 사냥이 소환하고, 마릿수를 넘기지 않고, 시간이 지나면 사라진다
  setup({'바이오 캐니벌라이즈':5}); p.inventory={식인식물병:5}; step(12);
  out.plant=[dealt('바이오 캐니벌라이즈').length,dealt('바이오 캐니벌라이즈')[0],p.inventory.식인식물병,p.statusEffects.bioCannon.units.length];
  p.hotbar={}; step(60); out.plantGone=!p.statusEffects.bioCannon;
  setup({'바이오 캐니벌라이즈':1}); p.inventory={식인식물병:9}; step(40); out.plantMany=[p.statusEffects.bioCannon.units.length,p.inventory.식인식물병];
  setup({'바이오 캐니벌라이즈':5},{},1,{hp:400,currentHp:400,maxHp:400}); summonPlant(p,5); p.totalKills=0; p.equip={}; p.str=1; const exp=p.records?.totalExp||0; step(2); out.plantKill=[p.totalKills,G.battles.length,p.records.totalExp>exp];
  // 4. 데몬스트레이션·스피어 마인
  setup({'데몬스트레이션':5},{},2); p.inventory={화염병:3}; step(8); const demo=dealt('데몬스트레이션'); out.demo=[demo.length,p.inventory.화염병,Math.min(...demo)>0,!!G.combatWorld.demonstration];
  setup({'스피어 마인':5},{},2); G.battles[1].distance=7; p.inventory={기뢰병:1}; for(let i=0;i<9&&p.inventory.기뢰병;i++) step(1,500); out.mine=[dealt('스피어 마인'),G.battles[0].distance>1,p.inventory.기뢰병||0];
  // 5. 장비 파괴와 케미컬 프로텍션
  const gear=()=>({무기:'블레이드',갑옷:'코튼셔츠',방패:'버클러',투구_상단:'캡'}), brk=part=>breakGear(p,calcStats(),part,100,log,()=>0);
  out.types=Object.entries(gear()).map(([k,v])=>DB.items[v]?.type===k);
  setup({},{equip:gear()}); out.breaks=['무기','갑옷','방패','투구'].map(x=>brk(x)); out.bare=[Object.keys(p.equip).length,p.brokenGear.length];
  const cp={'케미컬 프로텍션 웨폰':'무기','케미컬 프로텍션 아머':'갑옷','케미컬 프로텍션 쉴드':'방패','케미컬 프로텍션 헬름':'투구'};
  out.cp=Object.entries(cp).map(([skill,part])=>{ setup({[skill]:5},{equip:gear()}); G.battles=[]; p.inventory={코팅약:2}; useSkill(skill); return [brk(part),p.inventory.코팅약,DB.skills[skill].buffKey in p.statusEffects&&p.statusEffects[DB.skills[skill].buffKey].turns]; });
  setup({'케미컬 프로텍션 쉴드':5}); G.battles=[]; p.inventory={코팅약:2}; useSkill('케미컬 프로텍션 쉴드'); out.cpNone=[p.inventory.코팅약,p.sp===p.maxSp];
  setup({},{equip:{무기:'액스'}}); out.axe=brk('무기'); setup({},{equip:{무기:'브로드소드'}}); out.sturdy=brk('무기');
  // 몬스터가 실제로 부순다
  const armor={skill:'갑옷 파괴 공격',kind:'hit',break:'갑옷',breakChance:100,rate:100,delay:5};
  setup({},{equip:gear()},1,{atkDelay:500,hit:999,atk:10,inflict:[armor]}); step(1); out.mobArmor=[p.equip.갑옷||null,p.brokenGear.map(g=>g.key)];
  const stance={skill:'무기 파괴 태세',kind:'only',breaker:true,chance:100,secs:30,rate:100,delay:30};
  setup({},{equip:gear()},1,{atkDelay:500,hit:999,atk:10,inflict:[stance]}); step(3); out.mobWeapon=[p.equip.무기||null,p.brokenGear.map(g=>g.key)];
  // 저장을 거쳐도 남는다
  const copy=JSON.parse(JSON.stringify(p)); normalizeSave(copy); out.saved=copy.brokenGear;
  // 6. 수리
  setup({},{equip:{}}); p.brokenGear=[{slot:'무기',key:'블레이드'}]; G.battles=[]; G.autoHunt=true; spawnMonsters(); clearTimeout(G.huntTimer); out.auto=[p.equip.무기,p.brokenGear.length,p.zeny,G.autoHunt];
  setup({},{equip:{},zeny:10}); p.brokenGear=[{slot:'무기',key:'블레이드'}]; G.battles=[]; G.autoHunt=true; spawnMonsters(); clearTimeout(G.huntTimer); out.poor=[p.brokenGear.length,p.zeny,G.autoHunt,G.battles.length>0];
  setup({'무기 수리':1},{equip:{무기:'액스'}}); p.brokenGear=[{slot:'갑옷',key:'코튼셔츠'}]; p.inventory={강철:1}; G.battles=[]; G.autoHunt=false; useSkill('무기 수리'); out.skill=[p.equip.갑옷,p.inventory.강철||0,p.zeny,p.maxSp-p.sp];
  setup({},{equip:{무기:'액스'}}); p.brokenGear=[{slot:'무기',key:'블레이드'}]; repairByZeny(p,0); out.bag=[p.equip.무기,p.inventory.블레이드];
  setup({},{equip:{}}); p.brokenGear=[{slot:'무기',key:'블레이드'}]; G.battles=[];
  Math.random=rand; Date.now=now; log=real; updateUI(); return out;
 });
 console.log(JSON.stringify(r));
 for(const [k,v] of Object.entries(r.resist)) assert.deepEqual(v,[800,1150,1200,0],k);
 assert.equal(r.pitchHp[0],r.pitchHp[1]); assert.deepEqual([r.pitchSp[0],r.pitchSp[2]],[r.pitchSp[1],0]);
 assert(r.plant[0]>=5&&r.plant[1]>=467&&r.plant[1]<=621); assert.deepEqual(r.plant.slice(2),[4,1]); assert(r.plantGone); assert.deepEqual(r.plantMany,[5,4]); assert.deepEqual(r.plantKill,[1,0,true]);
 assert(r.demo[0]>=6); assert.deepEqual(r.demo.slice(1),[2,true,true]); assert.deepEqual(r.mine,[[4000],true,0]);
 assert(r.types.every(Boolean)); assert.deepEqual(r.breaks,['블레이드','코튼셔츠','버클러','캡']); assert.deepEqual(r.bare,[0,4]);
 for(const x of r.cp) assert.deepEqual(x,['',1,600]); assert.deepEqual(r.cpNone,[2,true]); assert.equal(r.axe+r.sturdy,'');
 assert.deepEqual(r.mobArmor,[null,['코튼셔츠']]); assert.deepEqual(r.mobWeapon,[null,['블레이드']]); assert.deepEqual(r.saved,[{slot:'무기',key:'블레이드'}]);
 assert.deepEqual(r.auto,['블레이드',0,95000,true]); assert.deepEqual(r.poor,[1,10,true,true]); assert.deepEqual(r.skill,['코튼셔츠',0,100000,30]); assert.deepEqual(r.bag,['액스',1]);
 // 화면: 장비 칸, 장비 창, 제련소 수리, 제조 창의 재료 안내
 assert.equal(await page.locator('#eq-무기').textContent(),'💥 부서짐');
 await page.evaluate(()=>openEquipModal('무기')); assert.match(await page.locator('#modal-body').innerText(),/블레이드.* 부서짐/);
 const shot=async n=>{ if(process.env.SHOT) await page.screenshot({path:process.env.SHOT+n+'.png'}); };
 await page.evaluate(()=>showRefineModal()); await shot('repair'); await page.click('.rf-row:has-text("수리 ·")');
 assert.deepEqual(await page.evaluate(()=>[G.player.equip.무기,G.player.brokenGear.length]),['블레이드',0]); assert.equal(await page.locator('#modal-body >> text=부서진 장비').count(),0);
 const mats=await page.evaluate(()=>{ const p=G.player; p.skills={'파머시':10,'러닝 포션':10}; p.inventory={}; const miss=[];
  for(const id of Object.keys(DB.production)){ svcCraftOpen(id,'파머시'); document.querySelectorAll('.cf-mat.rf-risk').forEach(e=>{ if(!/파는 곳|얻는 곳|사냥 ·|만들기/.test(e.textContent)) miss.push(id+': '+e.textContent.trim()); }); } return miss; });
 assert.deepEqual(mats,[],'얻는 법이 없는 재료');
 await shot('craft'); await page.evaluate(()=>{ G.player.skills={'포션 피쳐':5}; G.player.inventory={빨간포션:3,파란포션:2}; openPotionPitcherModal(); }); await shot('pitcher');
 assert.match(await page.locator('#modal-body').innerText(),/파란포션 · SP 약 \+\d+/);
 assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
 assert.deepEqual(errors,[]);
 console.log('OK - 알케미스트와 장비 파괴·수리');
 }finally{ await browser.close(); }
})().catch(e=>{console.error(e);process.exit(1);});
