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
 await page.click('.char-slot');await page.click('#stage-go');await page.fill('#nn','직업시험');
 await page.click('#modal-actions .ok');await page.waitForSelector('#app');
 const growth=process.argv.includes('--growth');
 const weapons=process.argv.includes('--weapons');
 const rows=await page.evaluate(({growth,weapons})=>{
  closeModal();
  const seedPlayer=JSON.parse(JSON.stringify(G.player));
  // 동일 능력치 배열을 주 능력에 맞게 재배치. 전투 중 레벨·전리품 차이는 배제한다.
  const jobs=[
   ['소드맨','블레이드',[30,6,20,6,12,6],{'한손검 수련':10,'배쉬':10},'배쉬'],
   ['마법사','스태프',[6,6,12,30,20,6],{'SP 회복력 향상':10,'화이어 볼트':10},'화이어 볼트'],
   ['궁수','그레이트보우',[6,20,12,6,30,6],{'올빼미의 눈':10,'더블 스트레이핑':10},'더블 스트레이핑'],
   ['복사','스매셔',[20,6,12,30,6,6],{'디바인 프로텍션':5,'데몬 베인':5,'힐':10},'힐'],
   ['도둑','망고슈',[20,30,6,6,12,6],{'더블 어택':10,'인베넘':10},'인베넘'],
   ['상인','액스',[30,6,20,6,12,6],{'소지량 증가':10,'매머나이트':10},'매머나이트']
  ];
  const route=[['13','prt_maze01'],['15','pay_dun02'],['46','mjolnir_08'],
    ['51','pay_dun00'],['52','pay_dun00'],['48','pay_dun02']];
  for(const [id,map] of route){
   const report=companionJudgeMap(calcStats(),map);
   if(!report.js.some(j=>j.m===DB.monsters[id]&&j.w>0))throw Error(map+' 출현표 확인 '+id);
  }
  const out=[];
  const originalRandom=Math.random,originalNow=Date.now;
  for(const [job,weapon,stats,skills,active] of jobs){
   if(!Object.keys(skills).every(n=>DB.skills[n]&&skills[n]<=DB.skills[n].maxLv)||!DB.items[weapon]) throw Error(job);
   const armor={갑옷:'맨틀',걸칠것:'머플러',신발:'슈즈',투구_상단:'캡'};
   const upgrade={도둑:'스틸레토',상인:'오키쉬 액스'}[job];
   if(weapons&&!upgrade)continue;
   const cases=weapons?[[true,30,{}],[true,30,{무기:upgrade}]]:
     growth?[[true,30,{}],[true,30,armor],[true,40,{}],[true,40,armor]]:[[false,30,{}],[true,30,{}]];
   for(const [auto,baseLv,gear] of cases){
    const row={job,auto,baseLv,armored:gear===armor,byMob:{},kills:0,deaths:0,timeout:0,ms:0,killMs:0,sp:0,casts:0,failed:0,missed:0,zeny:0,arrows:0};
    const effect=DB.skills[active].effect;
    DB.skills[active].effect=function(p,s,t,lv){
     const before=p.zeny;
     const result=effect.call(this,p,s,t,lv);
     row.casts++;row.sp+=getSkillSpCost(typeof this.spCost==='function'?this.spCost(lv):this.spCost,s);
     row.zeny+=before-p.zeny;
     // 빗나감은 정상 판정이고, 그 밖의 실패(제니 부족 등)와 따로 센다
     if(result?.type==='miss') row[/빗나/.test(result.msg)?'missed':'failed']++;
     return result;
    };
    for(let trial=0;trial<5;trial++){
     const p=G.player=JSON.parse(JSON.stringify(seedPlayer));
     const [str,agi,vit,int,dex,luk]=stats;
     Object.assign(p,{job,baseLv,jobLv:21,str,agi,vit,int,dex,luk,skills:{...skills},equip:{무기:weapon,...gear},
       options:{huntStyle:'immediate',hpPotPct:0,spPotPct:0,healHpPct:60},inventory:job==='궁수'?{화살:200}:{},zeny:2000,
       hotbar:auto?{q:{type:'skill',name:active}}:{},statusEffects:{},totalKills:0});
     Object.assign(G,{autoHunt:false,battles:[],combatWorld:null,combatRecord:null,silentMode:true,silentDead:false,
       silentSummary:{items:{},kills:0,deaths:0},cooldowns:{},itemCooldowns:{},skillTiers:null,pendingManualOverride:null});
     let now=1800000000000;Date.now=()=>now;
     const initial=calcStats();p.hp=p.maxHp=initial.maxHp;p.sp=p.maxSp=initial.maxSp;
     row.def=initial.hardDef;row.hp=p.maxHp;
     row.weapon=p.equip.무기;row.min=initial.weaponMin;row.max=initial.weaponPower;
     row.delay=initial.aspdDelay;
     if(p.weaponType==='맨손'||initial.weightNoAutoSkill) throw Error('장비 오류 '+job);
     for(const [id,map] of route){
      let seed=trial*101+Number(id);
      Math.random=()=>((seed=Math.imul(1664525,seed)+1013904223>>>0)/4294967296);
      G.currentMap=map;
      const m=DB.monsters[id];
      const counts=row.byMob[m.name]??={kills:0,deaths:0,timeout:0};
      G.battles=[createCombatMonster(id,m,{currentHp:m.hp,maxHp:m.hp,statusEffects:{},distance:getInitialDistance(p),exp:0,jexp:0,drops:{},zeny:[0,0]})];
      const kills=p.totalKills;
      let ms=0;
      while(G.battles.length&&ms<30000&&!G.silentDead){
       const step=calcStats().aspdDelay;
       now+=step;ms+=step;processTurn();
      }
      row.ms+=ms;
      if(G.silentDead){
       counts.deaths++;row.deaths++;G.silentDead=false;p.hp=p.maxHp;p.sp=p.maxSp;
      }else if(p.totalKills>kills){counts.kills++;row.kills++;row.killMs+=ms;}
      else {counts.timeout++;row.timeout++;finishCombatRecord('timeout');}
     }
     if(job==='궁수') row.arrows+=200-(p.inventory.화살||0);
    }
    DB.skills[active].effect=effect;out.push(row);
   }
  }
  Date.now=originalNow;Math.random=originalRandom;
  return out;
 },{growth,weapons});
 console.log(JSON.stringify(rows));
 assert.deepEqual(errors,[]);
 assert.equal(rows.length,weapons?4:growth?24:12);
 if(weapons){
  for(const i of [0,2]){
   const a=rows[i],b=rows[i+1];
   assert.equal(a.job,b.job);
   assert.equal(a.delay,b.delay);
   assert.ok(b.max>a.max && b.min>=a.min);
  }
 }
 for(const r of rows){
  assert.equal(r.kills+r.deaths+r.timeout,30);
  if(r.armored)assert.ok(r.def>rows.find(x=>x.job===r.job&&x.baseLv===r.baseLv&&!x.armored).def);
  if(!r.auto){
   assert.equal(r.sp,0);
   continue;
  }
  assert.ok(r.casts>0,r.job);
  if(r.job==='상인'){
   assert.equal(r.failed,0); // 제니가 모자라 실패한 적은 없다. 빗나가도 제니는 쓴다
   assert.ok(r.missed<r.casts/2);
   assert.equal(r.zeny,5*2000);
   assert.equal(r.casts,10);
  }
  if(r.job==='마법사')assert.ok(r.sp<30*r.casts);
 }
 }finally{await browser.close()}
})();
