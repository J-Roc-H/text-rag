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
 const rows=await page.evaluate(()=>{
  closeModal();
  const base=JSON.parse(JSON.stringify(G.player)), rows=[];
  const saved=Math.random;Math.random=()=>0.25;
  function setup(name,lv){
   const sk=DB.skills[name];
   const p=Object.assign(structuredClone(base),{job:Object.keys(DB.jobName2Code||{}).find(j=>DB.jobName2Code[j]===sk.job)||'검사',baseLv:90,jobLv:50,int:75,dex:80,str:60,equip:{},inventory:{...sk.itemCost},zeny:100000,skills:{[name]:lv},hotbar:{},statusEffects:{},options:{huntStyle:'immediate',hpPotPct:0,spPotPct:0}});
   Object.assign(G,{player:p,currentMap:'prt_fild08',autoHunt:true,combatWorld:null,combatRecord:null,skillTiers:null,cooldowns:{},pendingManualOverride:null,actionUntil:0});
   G.battles=['1','82'].map(id=>createCombatMonster(id,DB.monsters[id],{hp:90000,maxHp:90000,currentHp:90000,distance:1,inflict:[],atkDelay:90000,statusEffects:{}}));
   ensureCombatWorld();const s=calcStats();p.maxHp=s.maxHp;p.hp=s.maxHp-300;p.maxSp=s.maxSp;p.sp=s.maxSp;
   $('game-log').replaceChildren();
   return {p,s};
  }
  for(const [name,sk] of Object.entries(DB.skills)){
   const lv=sk.maxLv||1,{p,s}=setup(name,lv),[t,m]=G.battles;
   const row={name,lv,type:sk.type,hidden:sk.type==='hidden',desc:sk.desc,req:sk.req,mat:sk.itemCost,body:skillBodyCost(p,sk,lv),zeny:sk.zenyCost?.(lv,p),sp:Array.from({length:lv},(_,i)=>skillSpCost(sk,i+1,s))};
   rows.push(row);
   if(sk.type==='패시브'){
    delete p.skills[name];const off=calcStats();
    row.note='능력치 변화 '+(Object.keys(s).filter(k=>typeof s[k]==='number'&&s[k]!==off[k]).join(', ')||'없음 · 별도 조건 확인 필요');continue;
   }
   row.auto=canAutoSkill(name);
   if(!sk.effect||sk.opensModal||name==='포션 피쳐'){row.note='전용 화면';continue}
   const block=combatSkillBlock(name,sk,p,s,t)||skillBodyBlock(p,sk,lv);
   if(block){row.note='차단 · '+block;continue}
   m.conceal={skill:'하이딩',hp:90000,until:Infinity};
   let r;try{r=runSkillEffect(sk,p,s,t,lv,new Map())}catch(e){row.note='오류 '+e.message;continue}
   row.note=(r?.msg||'문구 없음').replace(/<[^>]*>/g,'').slice(0,115);
   row.damage=90000-t.currentHp;row.hiddenDamage=90000-m.currentHp;
   if(row.hiddenDamage)row.note+=' · 은신 피해 '+row.hiddenDamage;
  }
  for(const kind of ['하이딩','투명화','클로킹']){
   const {p,s}=setup('화이어 볼',10),[target,other]=G.battles;
   other.conceal={skill:kind,hp:90000,until:Infinity};
   runSkillEffect(DB.skills['화이어 볼'],p,s,target,10,new Map());
   if((other.currentHp<90000)!==(kind==='클로킹'))throw Error(kind);
  }
  const {p}=setup('포션 피쳐',5);
  p.sp=50;p.hotbar={q:{type:'skill',name:'포션 피쳐'}};
  executeHotbar('q');castPotionPitcher(5);
  if(p.sp!==50||G.pendingManualOverride)throw Error('포션 미보유');
  p.inventory['파란포션']=1;castPotionPitcher(5);
  if(p.sp<=50||p.inventory['파란포션'])throw Error('포션 소비');
  closeModal();
  for(const name of ['노점 개설','체인지 카트','탐욕','아이템 감정']){
   const {p}=setup(name,1);G.autoHunt=false;G.battles=[];p.sp=100;useSkill(name);
   if(p.sp!==100)throw Error(name);
  }
  const merchant=setup('매머나이트',10).p;merchant.skills['수상쩍은 상술']=1;merchant.zeny=800;
  useSkill('매머나이트');processTurn();clearTimeout(G.huntTimer);
  if(merchant.zeny!==0)throw Error('상술 '+merchant.zeny);
  const a=setup('워프 포탈',1).p;a.savedMap='프론테라';a.sp=100;useSkill('워프 포탈');
  if(G.autoHunt||G.battles.length||G.currentMap!==mapKey(a.savedMap)||a.sp!==65||a.inventory['블루 젬스톤']||canAutoSkill('워프 포탈'))throw Error('워프 '+[G.currentMap,a.sp]);
  Math.random=saved;
  Object.assign(a,{job:'몽크',skills:{'탄지신통':5,'궁신탄영':1,'세이프티 월':1,'매머나이트':10,'수상쩍은 상술':1},statusEffects:{spiritSphere:2,explosion:{turns:5},intoAbyss:{turns:5}}});
  showSkillModal();
  const detail=n=>{selectSkill(n);return $('skill-detail-panel').innerText};
  if(!detail('매머나이트').includes('800제니')||detail('세이프티 월').includes('소모 재료')||detail('궁신탄영').includes('기 구체')||!detail('탄지신통').includes('기 구체 2개'))throw Error('비용 표시 '+detail('탄지신통'));
  return rows;
 });
 if(process.env.LOG_PROOF)await page.locator('#skill-detail-panel').screenshot({path:process.env.LOG_PROOF+'/skill-detail-proof.png'});
 if(process.env.LOG_PROOF)require('fs').writeFileSync(process.env.LOG_PROOF+'/skill-audit.json',JSON.stringify(rows));
 console.log(rows.length,rows.filter(r=>r.hiddenDamage).map(r=>r.name));
 assert.deepEqual(rows.filter(r=>r.hiddenDamage).map(r=>r.name),['헤븐즈 드라이브']);
 assert.ok(rows.length>=286);assert.deepEqual(rows.filter(r=>r.note.startsWith('오류')).map(r=>[r.name,r.note]),[]);
 assert.deepEqual(errors,[]);
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
