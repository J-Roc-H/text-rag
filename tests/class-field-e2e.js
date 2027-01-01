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
 const statMode=process.argv.includes('--stats');
 const gearMode=process.argv.includes('--gear');
 assert.ok(!(statMode&&gearMode));
 const rows=await page.evaluate(({statMode,gearMode})=>{
  const compare=statMode||gearMode;
  closeModal();
  const seedPlayer=JSON.parse(JSON.stringify(G.player));
  const jobs=[
   ['소드맨','블레이드',[30,6,20,6,12,6],{'한손검 수련':10,'배쉬':10},'배쉬'],
   ['마법사','스태프',[6,6,12,30,20,6],{'SP 회복력 향상':10,'화이어 볼트':10},'화이어 볼트'],
   ['궁수','그레이트보우',[6,20,12,6,30,6],{'올빼미의 눈':10,'더블 스트레이핑':10},'더블 스트레이핑'],
   ['복사','스매셔',[20,6,12,30,6,6],{'디바인 프로텍션':5,'데몬 베인':5,'힐':10},'힐'],
   ['도둑','망고슈',[20,30,6,6,12,6],{'더블 어택':10,'인베넘':10},'인베넘'],
   ['상인','액스',[30,6,20,6,12,6],{'소지량 증가':10,'매머나이트':10},'매머나이트']
  ];
  // 같은 스탯에서 회피형 도둑을 분리하고 2차 나이트는 별도 참고군으로 둔다.
  if(!compare)jobs.push(['도둑','망고슈',[20,30,6,6,12,6],{'더블 어택':10,'회피율 증가':10},null],
            ['나이트','스피어',[50,10,40,6,30,6],{'창 수련':10,'피어스':10},'피어스']);
  const results=[];
  const originalEfficiency=huntEfficiency;
  const armor={갑옷:'맨틀',걸칠것:'머플러',신발:'슈즈',투구_상단:'캡'};
  const random=Math.random;
  const initialZeny=10000;
  // 같은 출발 조건에서 사망 휴식과 조기 중단도 예정 시간에 포함한다.
  const maps=compare?['pay_dun00','prt_maze01']:['prt_maze01','pay_dun00','mjolnir_08'];
  const keys=['str','agi','vit','int','dex','luk'];
  const trials=compare?20:10;
  function gearVariants(job,weapon,values){
   const upgrade={소드맨:'세이버',마법사:'아크완드',궁수:'각궁',복사:'모닝스타',도둑:'스틸레토',상인:'오키쉬 액스'}[job];
   const light={갑옷:'코튼셔츠',걸칠것:'후드',신발:'샌들',투구_상단:'햇'};
   const slots=DB.items[weapon].slots;
   function gear(label,base=weapon,refine=0,cards=[],defense=light,auto=true){
    if(cards.length>slots||cards.some(c=>DB.items[c+' 카드']?.target!=='무기'))throw Error(label);
    const key=buildEquipKey(base,DB.items[base].slots,cards,refine);
    const equip={무기:key,...defense};
    for(const name of [base,...Object.values(defense)]){
     if(!DB.items[name]||resolveEquipSlot({job,baseLv:33,equip},DB.items[name]).blocked)throw Error(job+' '+name);
    }
    return {auto,values,equip,label};
   }
   const crit=['솔져 스켈레톤','솔져 스켈레톤'];
   const cases=[gear('기본'),gear('교체',upgrade),gear('제련',weapon,4),
    gear('동물',weapon,0,['고블린']),gear('불사',weapon,0,['스콜피언 킹']),
    gear('치명',weapon,0,crit),gear('방어',weapon,0,[],{...armor,투구_상단:'햇'})];
   if(job==='소드맨'||job==='도둑'){
    cases.push(gear('평타',weapon,0,[],light,false),gear('평타치명',weapon,0,crit,light,false));
   }
   return cases;
  }
  function variants(stats,active,job,weapon){
   if(gearMode)return gearVariants(job,weapon,stats);
   if(!statMode)return (active?[false,true]:[false]).map(auto=>({auto,values:stats}));
   // 직업별 우선순위를 유지하되 어느 스탯이든 남은 24점을 정확히 쓸 수 있게 배치한다.
   const base=stats.map(x=>({30:30,20:21,12:13,6:5})[x]);
   const budget=totalStatPointsAt(30,false)-base.reduce((sum,x)=>sum+statCostTo(x),0);
   if(budget!==24)throw Error('시작 포인트 확인');
   return ['base',...keys].map(stat=>{
    const values=base.slice(),index=keys.indexOf(stat);
    let left=budget;
    if(index>=0){
     while(left>=statCost(values[index])){
      left-=statCost(values[index]);
      values[index]++;
     }
     if(left!==0)throw Error(stat+' 잔여 포인트');
    }
    return {auto:true,values,stat,left};
   });
  }
  for(const map of maps){
   for(const [job,weapon,stats,skills,active] of jobs){
    for(const {auto,values,stat,left,equip,label} of variants(stats,active,job,weapon)){
     const baseLv=gearMode?33:job==='나이트'?55:30;
     const row={map,job:active?job:'회피형',auto,sp:0,checks:0,dodges:0,kills:0,exp:0,deaths:0,stop:0,pots:0,arrows:0,cost:0,zeny:0,casts:0,level:0,empty:0};
     if(compare)Object.assign(row,{stat:label||stat,first:0,second:0});
     // 무음 실행에서 생략되는 회피 통계만 시험용 객체에 받는다.
     const efficiency={turns:0,attempts:0,hits:0,crits:0,hitSum:0,critSum:0,
      checks:0,dodges:0,dodgeSum:0,perfect:0,intervals:0,elapsed:0,baseMs:0};
     huntEfficiency=()=>efficiency;
     const skill=DB.skills[active]||{},effect=skill.effect;
     skill.effect=function(...args){
      const [,s,,lv]=args;
      row.casts++;
      row.sp+=getSkillSpCost(typeof this.spCost==='function'?this.spCost(lv):this.spCost,s);
      return effect.apply(this,args);
     };
     try{
      for(let trial=1;trial<=trials;trial++){
       let seed=trial*10007;
       Math.random=()=>((seed=Math.imul(1664525,seed)+1013904223>>>0)/4294967296);
       const p=G.player=structuredClone(seedPlayer);
       const [str,agi,vit,int,dex,luk]=values;
       if(statMode)p.statPoints=left;
       const inventory={주홍포션:30,...(job==='궁수'?{화살:300}:{})};
       Object.assign(p,{job,baseLv,jobLv:21,str,agi,vit,int,dex,luk,skills:{...skills},equip:equip?{...equip}:{무기:weapon,...armor},
        options:{huntStyle:'immediate',hpPotPct:50,spPotPct:0,healHpPct:60},inventory:{...inventory},zeny:initialZeny,
        hotbar:auto?{q:{type:'skill',name:active}}:{},statusEffects:{},totalKills:0});
       Object.assign(G,{currentMap:map,autoHunt:true,battles:[],combatWorld:null,combatRecord:null,
        cooldowns:{},itemCooldowns:{},skillTiers:null,pendingManualOverride:null,_battleWasActive:false,
        _zoneMap:null,huntRest:null,huntStopHome:null,curWave:null,lastWave:null,combatTick:0});
       const s=calcStats();
       if(!DB.items[weapon]||p.weaponType==='맨손'||s.weightNoAutoSkill)throw Error(job+' 장비 확인');
       if(gearMode&&trial===1)Object.assign(row,{def:s.hardDef,crit:s.crit,power:s.weaponPower});
       p.hp=p.maxHp=s.maxHp;p.sp=p.maxSp=s.maxSp;
       const summary={kills:0,exp:0,jexp:0,zeny:0,items:{},deaths:0};
       const ms=Math.max(200,s.aspdDelay);
       runHeadlessTicks(Math.floor(180000/ms),ms,summary,map);
       if(summary.timeCapped||summary.huntStopped&&!summary.deathStop)throw Error(map+' 중단');
       const used=offlineUsage(inventory,p.inventory,summary.items);
       if(compare)row[trial<=trials/2?'first':'second']+=summary.kills;
       row.kills+=summary.kills;row.deaths+=summary.deaths;row.stop+=Number(!!summary.deathStop);
       row.exp+=summary.exp-(summary.expLoss||0);row.zeny+=summary.zeny;
       row.pots+=used.주홍포션||0;row.arrows+=used.화살||0;
       row.cost+=initialZeny+summary.zeny-p.zeny;
       row.level+=Number(p.baseLv>baseLv);row.empty+=Number(!p.inventory.주홍포션);
      }
     }finally{skill.effect=effect;Math.random=random;huntEfficiency=originalEfficiency}
     row.checks=efficiency.checks;
     row.dodges=efficiency.dodges;
     if(compare)Object.assign(row,{attempts:efficiency.attempts,hits:efficiency.hits,crits:efficiency.crits});
     results.push(row);
    }
   }
  }
  return results;
 },{statMode,gearMode});
 console.log(Object.keys(rows[0]).join(' '));
 for(const row of rows)console.log(Object.values(row).join(' '));
 assert.deepEqual(errors,[]);
 assert.equal(rows.length,gearMode?92:statMode?84:45);
 for(const r of rows){
  assert.ok(Object.values(r).filter(v=>typeof v==='number').every(Number.isFinite));
  if(statMode||gearMode)assert.equal(r.first+r.second,r.kills);
  if(gearMode){
   const base=rows.find(x=>x.map===r.map&&x.job===r.job&&x.stat==='기본');
   if(r.stat==='방어')assert.ok(r.def>base.def);
   if(r.stat.endsWith('치명'))assert.equal(r.crit,base.crit+18);
   if(r.stat==='교체')assert.ok(r.power>base.power);
  }
  assert.ok(r.dodges<=r.checks);
  assert.ok(r.kills+r.deaths>0,r.job);
  if(r.auto)assert.ok(r.casts>0,r.job);
  if(!r.auto)assert.equal(r.casts,0);
  assert.equal(r.cost,r.job==='상인'?r.casts*1000:0);
 }
 }finally{await browser.close()}
})();
