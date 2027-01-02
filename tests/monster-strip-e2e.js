'use strict';
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH});
 try{
 const page=await browser.newPage({viewport:{width:390,height:844}});
 page.setDefaultTimeout(30000);
 const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.route('https://**/*',r=>r.abort());
 await page.goto(require('node:url').pathToFileURL(require('node:path').resolve(__dirname,'../index.html')).href);
 await page.click('.char-slot');await page.click('#stage-go');await page.fill('#nn','시전시험');
 await page.click('#modal-actions .ok');await page.waitForSelector('#app');
 const r=await page.evaluate(()=>{
  closeModal();G.currentMap='prt_fild08';
  const p=G.player,orig=Math.random;
  Math.random=()=>0.1;
  Object.assign(p,{job:'검사',baseLv:85,jobLv:50,agi:40,dex:80,str:30,equip:{},inventory:{},skills:{},hotbar:{},statusEffects:{},options:{huntStyle:'immediate',hpPotPct:0,spPotPct:0}});
  const s=calcStats();p.hp=p.maxHp=s.maxHp;p.sp=p.maxSp=s.maxSp;
  const logText=()=>$('game-log').innerText;
  const step=()=>{processTurn();clearTimeout(G.huntTimer);updateUI()};
  function setup(id,d,select){
   Object.assign(G,{autoHunt:true,combatWorld:null,combatRecord:null,skillTiers:null,cooldowns:{},pendingManualOverride:null});
   const base=DB.monsters[id];
   const m=createCombatMonster(id,base,{currentHp:90000,hp:90000,maxHp:90000,range:1,distance:d,provoked:true,atkDelay:500,hit:999,atk:10,statusEffects:{},inflict:base.inflict.filter(select).map(e=>({...e,rate:100}))});
   G.battles=[m];ensureCombatRecord();ensureCombatWorld();return m;
  }
  setLogFilter('lf-battle',document.querySelector('[data-lf="lf-battle"]'));
  $('game-log').replaceChildren();
  const spore=setup('11',18,e=>e.releaseTarget);
  const def=calcStats().softDef;
  step();
  const lost=!spore.provoked&&!monsterAlert(spore,evaluateMonsterAi(spore))&&spore.aiState==='idle';
  const same=def===calcStats().softDef&&!p.statusEffects.provoked;
  spore.provoked=true;
  const back=monsterAlert(spore,evaluateMonsterAi(spore));
  const key='+4 메일 [1] <소드피쉬>';
  p.equip.갑옷=key;
  const oldDef=calcStats().hardDef;
  const m=setup('562',1,e=>e.strip==='Armor');
  const e=m.inflict[0];
  p.statusEffects.cpArmor={turns:120};
  const covered=!stripEquipment(p,s,m,e,log,()=>0)&&p.equip.갑옷===key;
  delete p.statusEffects.cpArmor;
  const fail=!stripEquipment(p,{dex:77},m,e,log,()=>0.2)&&p.equip.갑옷===key;
  Math.random=()=>0.01;
  step();
  const until=p.statusEffects.stripArmor?.until;
  const bag=p.inventory[key]===1&&!p.equip.갑옷&&calcStats().hardDef<oldDef;
  const blocked=resolveEquipSlot(p,parseItem(key).base).blocked&&equipReqHtml(parseItem(key).base,true).includes('스트립 아머');
  equipItem(key);
  const kept=p.inventory[key]===1&&!p.equip.갑옷;
  tickPlayerBad(p,DB,log,true,orig,until);
  const expired=!p.statusEffects.stripArmor&&!resolveEquipSlot(p,parseItem(key).base).blocked;
  equipItem(key);closeModal();
  const restored=p.equip.갑옷===key&&!p.inventory[key]&&calcStats().hardDef===oldDef;
  const sk=setup('292',2,x=>x.strip==='Armor'&&x.chase);
  const tooFar=!rollMobInflict(sk,true,()=>0,{arriving:true});
  sk.distance=1;
  const arrival=rollMobInflict(sk,true,()=>0,{arriving:true});
  const start=Date.now();
  const success=stripEquipment(p,{dex:80},sk,arrival,log,()=>0.219);
  const ms=p.statusEffects.stripArmor?.until-start;
  tickPlayerBad(p,DB,log,true,orig,start+120000);
  const weapon='+4 나이프 [3] <고렘>';
  Object.assign(p,{inventory:{},equip:{무기:weapon,갑옷:key,방패:'버클러',투구_상단:'캡'}});
  const metal=setup('301',1,x=>x.strip==='Weapon');
  const w=metal.inflict[0];
  p.statusEffects.cpWeapon={turns:120};
  const safe=!stripEquipment(p,s,metal,w,log,()=>0)&&p.equip.무기===weapon;
  delete p.statusEffects.cpWeapon;
  step();
  const weaponOnly=p.inventory[weapon]===1&&p.equip.방패==='버클러'&&p.equip.갑옷===key&&
    resolveEquipSlot(p,parseItem(weapon).base).blocked&&!stripRestriction(p,'방패');
  tickPlayerBad(p,DB,log,true,orig,p.statusEffects.stripWeapon.until);
  equipItem(weapon);closeModal();
  const weaponBack=p.equip.무기===weapon&&!p.inventory[weapon];
  const moon=setup('199',1,x=>x.strip==='Full'),full=moon.inflict[0];
  const highDex={dex:moon.dex+100};
  const resisted=!stripEquipment(p,highDex,moon,full,log,()=>0.15)&&Object.keys(p.equip).length===4;
  let rolls=0;
  const all=stripEquipment(p,highDex,moon,full,log,()=>{rolls++;return 0.149})&&rolls===1&&
    ['무기','방패','갑옷','투구_상단'].every(k=>!p.equip[k]&&stripRestriction(p,k))&&
    !stripRestriction(p,'투구_중단')&&!stripRestriction(p,'투구_하단')&&
    [weapon,key,'버클러','캡'].every(k=>p.inventory[k]===1);
  tickPlayerBad(p,DB,log,true,orig,p.statusEffects.stripWeapon.until);
  for(const item of [weapon,key,'버클러','캡']){equipItem(item);closeModal()}
  p.statusEffects.cpShield={turns:120};
  p.statusEffects.cpArmor={turns:120};
  step();
  const mixed=p.equip.방패==='버클러'&&p.equip.갑옷===key&&!p.equip.무기&&!p.equip.투구_상단&&
    !stripRestriction(p,'갑옷')&&!stripRestriction(p,'방패')&&
    p.statusEffects.stripWeapon.until===p.statusEffects.stripHelm.until;
  Math.random=orig;G.autoHunt=false;updateUI();logJumpToBottom();
  return {lost,same,back,covered,fail,bag,blocked,kept,expired,restored,tooFar,success,ms,safe,weaponOnly,weaponBack,resisted,all,mixed,log:logText()};
 });
 console.log(r);
 assert.ok(r.lost&&r.same&&r.back);
 assert.ok(r.covered&&r.fail&&r.bag&&r.blocked&&r.kept&&r.expired&&r.restored);
 assert.ok(r.tooFar&&r.success&&r.ms>=110003&&r.ms<110200);
 assert.match(r.log,/스포아의 도발.*추격 중단/);
 assert.match(r.log,/스트립 아머.*케미컬 프로텍션 아머로 차단/);
 assert.match(r.log,/스케골트.*성공률 22%/);
 assert.ok(r.safe&&r.weaponOnly&&r.weaponBack&&r.resisted&&r.all&&r.mixed);
 assert.match(r.log,/월야화의 풀 스트립.*성공률 15%/);
 assert.match(r.log,/월야화의 풀 스트립.*방패 코팅 유지.*갑옷 코팅 유지/);
 assert.match(r.log,/케미컬 프로텍션 웨폰으로 차단/);
 assert.ok(await page.evaluate(()=>{
   const area=document.getElementById('game-log');
   const right=area.getBoundingClientRect().right-parseFloat(getComputedStyle(area).paddingRight);
   return [...document.querySelectorAll('#buff-hud .buff-icon')].every(el=>el.getBoundingClientRect().left>=right);
 }));
 assert.deepEqual(errors,[]);
 if(process.env.LOG_PROOF){await page.waitForSelector('.notif',{state:'detached'});await page.screenshot({path:process.env.LOG_PROOF+'/mob-strip.png'})}
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
