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
 await page.click('.char-slot');await page.click('#stage-go');await page.fill('#nn','연계시험');
 await page.click('#modal-actions .ok');await page.waitForSelector('#app');
 const result=await page.evaluate(()=>{
  closeModal();
  const p=G.player,rand=Math.random;
  Math.random=()=>0.2;
  function setup(job,weapon,name,lv,extra={}){
   Object.assign(G,{autoHunt:false,battles:[],combatWorld:null,combatRecord:null,skillTiers:null,cooldowns:{},actionUntil:0,pendingManualOverride:null});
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
  Math.random=()=>0;
  const bind=(...names)=>{p.hotbar=Object.fromEntries(names.map((name,i)=>['qwer'[i],{type:'skill',name}]));};
  function cast(){step();for(let i=0;i<8&&G.combatWorld?.cast;i++)step();}
  const m=setup('몽크','메이스','육합권',10);
  Object.assign(p.skills,{'연환전신장':5,'맹룡과강':5});
  bind('맹룡과강','연환전신장');
  p.statusEffects.spiritSphere=3;
  useSkill('맹룡과강');
  r.blocked=[p.sp,m.currentHp,p.statusEffects.spiritSphere];
  step();step();step();
  r.combo=[p.sp,p.statusEffects.spiritSphere,G.combatRecord.rawEvents.filter(e=>e.type==='damage_dealt').map(e=>e.skill)];
  step();
  const next={...m,entityId:'other',currentHp:m.currentHp-1};
  G.battles.push(next);
  step();
  r.changedTarget=p.sp;
  setup('몽크','메이스','축기',2);
  for(let i=0;i<3;i++){useSkill('축기');G.cooldowns={};G.actionUntil=0;}
  r.charge=[p.sp,p.statusEffects.spiritSphere];
  setup('몽크','메이스','폭기',5);
  p.statusEffects.spiritSphere=4;
  useSkill('폭기');
  r.low=[p.sp,p.statusEffects.spiritSphere];
  p.statusEffects.spiritSphere=5;G.actionUntil=0;useSkill('폭기');
  r.fury=[p.sp,p.statusEffects.spiritSphere??0,calcStats().spRegen];
  setup('크루세이더','블레이드','쉴드 차지',5);
  useSkill('쉴드 차지');step();r.noShield=p.sp;
  p.equip.방패='버클러';step();r.shield=p.sp;
  setup('로그','나이프','기습',5);
  useSkill('기습');r.visible=p.sp;
  p.skills.하이딩=1;bind('하이딩','기습');
  step();step();r.raid=[p.sp,!!p.statusEffects.hiding];
  setup('로그','나이프','하이딩',1);
  step();r.stay=G.battles.length;
  G.pendingManualOverride={type:'skill',name:'하이딩'};step();r.escape=G.battles.length;
  setup('알케미스트','액스','애시드 테러',5);
  p.inventory.염산병=1;step();delete p.inventory.염산병;step();
  r.noAcid=p.sp;
  p.inventory.염산병=1;cast();r.acid=[p.sp,p.inventory.염산병||0];
  setup('바드','바이올린','뮤지컬 스트라이크',5);
  p.inventory={};step();r.noArrow=p.sp;
  p.inventory.화살=2;G.pendingManualOverride={type:'skill',name:'뮤지컬 스트라이크'};cast();r.song=[p.sp,p.inventory.화살];
  const enemy=setup('댄서','슈메티','비명지르기',5);
  step();r.dance=[p.sp,!!p.statusEffects.scream&&!enemy.statusEffects.stun];
  setup('세이지','스태프','오토 스펠',4);
  step();r.noSpell=p.sp;
  p.skills['콜드 볼트']=7;cast();step();
  r.spell=[p.sp,65-Math.floor(skillSpCost(DB.skills['콜드 볼트'],3,calcStats())*2/3),p.statusEffects.autoSpell.turns];
  const target=setup('세이지','스태프','디스펠',5);
  p.inventory['옐로우 젬스톤']=2;
  target.statusEffects={quagmire:50,blessing:1};
  cast();
  r.dispel=[p.sp,p.inventory['옐로우 젬스톤'],!!target.statusEffects.quagmire,!!target.statusEffects.blessing];
  Math.random=rand;
  return r;
 });
 console.log(result);
 assert.deepEqual(result.blocked,[100,90000,3]);
 assert.deepEqual(result.combo,[70,2,['육합권','연환전신장','맹룡과강']]);
 assert.equal(result.changedTarget,70);
 assert.equal(result.escape,0);
 assert.equal(result.stay,1);
 assert.deepEqual(result.charge,[84,2]);
 assert.deepEqual(result.low,[100,4]);
 assert.deepEqual(result.fury,[85,0,0]);
 assert.equal(result.noShield,100);assert.equal(result.shield,90);
 assert.equal(result.visible,100);assert.deepEqual(result.raid,[70,false]);
 assert.equal(result.noAcid,100);assert.deepEqual(result.acid,[85,0]);
 assert.equal(result.noArrow,100);assert.deepEqual(result.song,[91,1]);
 assert.deepEqual(result.dance,[80,true]);
 assert.equal(result.noSpell,100);
 assert.equal(result.spell[0],result.spell[1]);assert.equal(result.spell[2],210);
 assert.deepEqual(result.dispel,[99,1,true,false]);
 assert.deepEqual(errors,[]);
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
