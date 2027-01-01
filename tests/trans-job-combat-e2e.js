'use strict';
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
 await page.click('.char-slot');await page.click('#stage-go');await page.fill('#nn','전승시험');
 await page.click('#modal-actions .ok');await page.waitForSelector('#app');
 const result=await page.evaluate(()=>{
  closeModal();
  const p=G.player,rand=Math.random;
  Math.random=()=>0.2;
  function setup(job,weapon,name,lv,extra={}){
   Object.assign(G,{autoHunt:false,battles:[],combatWorld:null,combatRecord:null,skillTiers:null,cooldowns:{},pendingManualOverride:null});
   Object.assign(p,{job,baseLv:70,jobLv:40,skills:{[name]:lv},equip:{무기:weapon},hotbar:{q:{type:'skill',name}},
    int:40,dex:40,agi:15,str:30,luk:30,vit:20,inventory:{화살:10},statusEffects:{},
    options:{huntStyle:'immediate',hpPotPct:0,spPotPct:0}});
   const mob=createCombatMonster('1',DB.monsters['1'],{hp:90000,currentHp:90000,maxHp:90000,atkDelay:50000,inflict:[],distance:1,statusEffects:{},...extra});
   G.battles=[mob];
   const s=calcStats();
   p.hp=p.maxHp=s.maxHp;p.sp=100;p.lastSpRegenTime=Date.now();
   return mob;
  }
  function step(){processTurn();clearTimeout(G.huntTimer);}
  const r={};
  const jobs={PAL:'쉴드 체인',HWZ:'마법력 증폭',PRF:'더블 캐스팅',SNP:'샤프 슈팅',MIN:'애로우 발칸',GYP:'애로우 발칸',HPR:'아숨프티오',CHP:'정신구 한꺼번에 모으기',SIN:'소울 브레이커',STK:'풀 스트립',WHS:'맥시멈 오버 트러스트',CRT:'애시드 데몬스트레이션',LKN:'버서크'};
  for(const [code,name] of Object.entries(jobs)){
   const job='JOB_'+code;
   p.job=DB.jobCode[job];p.skills={};p.jobLv=49;p.skillPoints=2;
   showSkillModal();
   if(!document.getElementById('sknode-'+name)||!document.getElementById('skill-trans-tab')) throw Error(job+' 탭 '+p.job);
   if(!DB.jobInitSkills[job].includes(DB.skName2Code[name]))throw Error(job+' 목록');
   const sk=DB.skills[name], req=skillRequirements(sk)||{};
   if(Object.keys(req).length||sk.minJobLv){
    upgradeSkill(name);
    if(p.skillPoints!==2)throw Error('선행 조건 '+name);
   }
   const branch=new Set(Object.values(skillTreeFor(p)));
   function reachable(n,path=[]){
    const node=DB.skills[n];
    if(!skillInJobs(node,branch)||path.includes(n))throw Error(job+' 선행 불가 '+[...path,n].join('/'));
    for(const [key,lv] of Object.entries(skillRequirements(node)||{})){
     if(!(DB.skills[key]?.maxLv>=lv))throw Error(job+' 레벨 불가 '+key);
     reachable(key,[...path,n]);
    }
   }
   for(const title of Object.keys(DB.skills))if(skillInJobs(DB.skills[title],new Set([job])))reachable(title);
   Object.assign(p.skills,req);
   p.jobLv=50;selectSkill(name);upgradeSkill(name);
   if(p.skills[name]!==1||p.skillPoints!==1)throw Error('학습 실패 '+name);
  }
  closeModal();
  p.job='기사';p.skills={};p.skillPoints=1;showSkillModal();upgradeSkill('버서크');
  if(p.skillPoints!==1||document.getElementById('skill-trans-tab'))throw Error('일반 직업');
  closeModal();
  function cast(){step();for(let i=0;i<12&&G.combatWorld?.cast;i++)step();}
  function start(code,weapon,extra={}){
   const name=jobs[code];
   const m=setup(DB.jobCode['JOB_'+code],weapon,name,DB.skills[name].maxLv,extra);
   p.sp=500;p.zeny=10000;
   return m;
  }
  let m=start('PAL','블레이드');
  step();r.noShield=p.sp;
  p.equip.방패='버클러';const old=m.currentHp;cast();r.shield=[p.sp,m.currentHp<old];
  m=start('HWZ','스태프');
  p.skills['화이어 볼트']=1;p.hotbar.w={type:'skill',name:'화이어 볼트'};
  const before=calcStats().matk;
  cast();r.amp=[calcStats().matk,Math.floor(before*1.5)];
  cast();r.used=!p.statusEffects.ampMagic;
  m=start('HWZ','스태프');
  p.skills={'그라비테이션 필드':5};p.hotbar.q.name='그라비테이션 필드';p.inventory={'블루 젬스톤':1};
  cast();
  const w=G.combatWorld;
  tickGravity(w,w.gravity.next+8000);
  r.gravity=[90000-m.currentHp,!!w.gravity,p.inventory['블루 젬스톤']||0];
  function register(skills){
   p.skills=skills;
   p.hotbar=Object.fromEntries(Object.keys(skills).map((name,i)=>['qwer'[i],{type:'skill',name}]));
  }
  start('HPR','스태프');
  register({'기리에 엘레이손':10,'아숨프티오':5});
  cast();r.protection=[p.sp,!!p.statusEffects.assumptio];
  start('WHS','액스');
  register({'오버 트러스트':5,'맥시멈 오버 트러스트':5});
  cast();r.upgrade=[p.sp,p.zeny,!!p.statusEffects.maxThrust];
  start('WHS','액스');p.zeny=4999;
  register({'오버 트러스트':5,'맥시멈 오버 트러스트':5});
  cast();r.basic=[p.sp,p.zeny,!!p.statusEffects.overThrust];
  start('PRF','스태프');cast();r.noBolt=p.sp;
  start('PRF','스태프',{element:'화속성',elementLv:4});
  register({'더블 캐스팅':5,'화이어 볼트':10,'오토 스펠':5});
  cast();r.immune=p.sp;
  m=start('PRF','스태프',{element:'화속성',elementLv:4});
  register({'화이어 볼트':3,'콜드 볼트':3});
  p.statusEffects.autoSpell={lv:5,rate:1,turns:30};
  p.hotbar={};
  step();r.trigger=[p.sp,autoSpellChoices(p,5,m).map(([name])=>name)];
  start('HWZ','스태프',{element:'화속성',elementLv:4});
  register({'마법력 증폭':10,'화이어 볼트':10});
  cast();r.noAmp=p.sp;
  start('PRF','스태프');p.sp=71;
  register({'더블 캐스팅':5,'콜드 볼트':1});
  cast();r.reserve=[p.sp,!!p.statusEffects.doubleCast];
  m=start('PRF','스태프');
  register({'더블 캐스팅':5,'콜드 볼트':2});
  cast();
  const bolt=DB.skills['콜드 볼트'];
  const stats=calcStats();
  bolt.effect(p,stats,m,2);
  const enhanced=90000-m.currentHp;
  delete p.statusEffects.doubleCast;
  bolt.effect(p,stats,m,2);
  r.double=[enhanced,2*(90000-m.currentHp-enhanced)];
  for(const [code,weapon] of [['SNP','그레이트보우'],['GYP','슈메티'],['MIN','바이올린']]){
   m=start(code,weapon);cast();
   r[code]=[p.sp,p.inventory.화살,m.currentHp<90000];
  }
  start('HPR','스태프');p.statusEffects.kyrie={count:4};cast();r.protect=[p.statusEffects.assumptio?.turns,!!p.statusEffects.kyrie];
  start('CHP','메이스');cast();step();r.zen=[p.sp,p.statusEffects.spiritSphere];
  m=start('SIN','쥬르',{flee:999});const mind=calcStats().int*50+600;cast();r.mind=[90000-m.currentHp,mind];
  m=start('STK','나이프');Math.random=()=>0;step();r.strip=!!m.statusEffects.fullStrip;
  start('WHS','액스');p.zeny=4999;step();r.low=p.sp;p.zeny=5000;step();r.thrust=[p.sp,p.zeny,!!p.statusEffects.maxThrust];
  m=start('CRT','액스',{vit:40});p.inventory={염산병:1};step();r.missing=[p.sp,p.inventory.염산병];
  p.inventory.화염병=1;const int=calcStats().int, prior=m.currentHp;cast();
  r.acid=[prior-m.currentHp,Math.floor(7*int*int*40/(10*(int+40)))*10,Object.keys(p.inventory).length];
  start('LKN','블레이드');step();r.frenzy=[p.sp,!!p.statusEffects.berserk];
  Math.random=rand;
  p.job=DB.jobCode.JOB_HWZ;p.jobLv=60;p.skills={};p.statusEffects={};p.skillPoints=5;
  showSkillModal();selectSkill('마법력 증폭');
  return r;
 });
 console.log(result);
 if(process.env.TRANS_SCREEN)await page.screenshot({path:process.env.TRANS_SCREEN});
 assert.deepEqual(result.protection,[440,true]);
 assert.deepEqual(result.upgrade,[485,5000,true]);
 assert.deepEqual(result.basic,[490,4999,true]);
 assert.equal(result.noBolt,500);assert.equal(result.immune,500);
 assert.deepEqual(result.trigger,[490,['콜드 볼트']]);
 assert.equal(result.noAmp,500);
 assert.deepEqual(result.reserve,[59,false]);
 assert.deepEqual(result.gravity,[10800,false,0]);
 assert.equal(result.noShield,500);assert.deepEqual(result.shield,[460,true]);
 for(const key of ['amp','mind','acid','double'])assert.ok(result[key][0]>0&&result[key][0]===result[key][1],key);
 assert.equal(result.acid[2],0);assert.ok(result.used);
 for(const key of ['SNP','MIN','GYP'])assert.deepEqual(result[key],[470,9,true]);
 assert.deepEqual(result.protect,[100,false]);assert.deepEqual(result.zen,[480,5]);
 assert.ok(result.strip);assert.equal(result.low,500);assert.deepEqual(result.thrust,[485,0,true]);
 assert.deepEqual(result.missing,[500,1]);assert.deepEqual(result.frenzy,[0,true]);
 assert.deepEqual(errors,[]);
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
