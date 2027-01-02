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
  Math.random=()=>0.01;
  const m=setup(350,1,e=>e.buff==='mobMirror'&&!e.chase);
  step();
  const buff=mobBuff(m,'mobMirror');
  if(!buff) throw Error(logText());
  const name='화이어 볼트', skill=DB.skills[name], stats={...s,matk:5000};
  stats.itemEffects.skill.skillDmg={[name]:25};
  p.hp=p.maxHp=30000;
  const hit=magicDamage(stats.matk,m,stats,skillElem(DB,'화속성',m))*3;
  const hp=m.currentHp;
  const cast=(key,lv)=>runSkillEffect(DB.skills[key],p,stats,m,lv,new Map());
  Math.random=()=>0.60;
  cast(name,3);
  const pass=hit>0&&m.currentHp===hp-hit&&p.hp===30000;
  Math.random=()=>0.01;
  const frost=cast('프로스트 다이버',5);
  const noFreeze=frost.reflected&&!m.statusEffects.freeze&&m.currentHp===hp-hit;
  const other=createCombatMonster(1,DB.monsters[1],{currentHp:5000,hp:5000,distance:1,statusEffects:{}});
  G.battles.push(other);
  const area=cast('화이어 볼',5);
  const split=area.reflected&&other.currentHp<5000&&m.currentHp===hp-hit;
  logSkillAction('화이어 볼',5,area,25,m);
  G.battles.pop();
  p.statusEffects.doubleCast={rate:1};
  const prev=p.hp;
  Math.random=()=>0.5999;
  const res=cast(name,3);
  logSkillAction(name,3,res,16,m);
  const amount=hit+Math.floor(hit/4);
  const reflected=amount>hit&&res.reflected&&m.currentHp===hp-hit&&prev-p.hp===amount;
  const event=G.combatRecord.rawEvents.some(e=>e.type==='damage_taken'&&e.monster===m.name&&e.skill.includes(name)&&e.amount===amount);
  const clock=m._clock;
  m._clock=buff.until;
  const expired=!mobBuff(m,'mobMirror');
  m._clock=clock;
  Math.random=orig;G.autoHunt=false;updateUI();logJumpToBottom();
  return {pass,noFreeze,split,reflected,event,expired,log:logText()};
 });
 console.log(r);
 for(const [k,v] of Object.entries(r)) if(k!=='log') assert.equal(v,true,k);
 assert.match(r.log,/매직 미러.*30초.*60%/);
 assert.match(r.log,/화이어 볼트.*매직 미러.*내가.*피해.*16/);
 assert.deepEqual(errors,[]);
 if(process.env.LOG_PROOF){await page.waitForSelector('.notif',{state:'detached'});await page.screenshot({path:process.env.LOG_PROOF+'/mob-mirror.png'})}
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
