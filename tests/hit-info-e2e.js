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
 await page.click('.char-slot');await page.click('#stage-go');await page.fill('#nn','전투시험');
 await page.click('#modal-actions .ok');await page.waitForSelector('#app');
 const shot=async name=>{
  if(process.env.HIT_PROOF)await page.screenshot({path:process.env.HIT_PROOF+'/'+name+'.png'});
 };
 const r=await page.evaluate(()=>{
  closeModal();
  const p=G.player;
  const weapon='망고슈',card='히드라 카드',other='고블린 카드';
  const id=Object.keys(DB.monsters).find(n=>DB.monsters[n].name==='오크 워리어');
  const m=DB.monsters[id];
  G.battles=[createCombatMonster(id,m,{currentHp:m.hp,statusEffects:{}})];
  const key=buildEquipKey(weapon,DB.items[weapon].slots,[card.slice(0,-3),other.slice(0,-3)],3);
  Object.assign(p,{baseLv:40,job:'도둑',jobLv:30,str:35,dex:32,agi:22,equip:{무기:key},skills:{},statusEffects:{flameLauncher:{secs:60}},killCount:{[m.name]:2},seenCount:{[m.name]:2}});
  renderMonsters();
  const s=calcStats(),t=G.battles[0];
  const state=()=>JSON.stringify([p.equip,p.inventory,p.statusEffects,t]);
  const before=state();
  const data=damageDetails(t);
  const immune={...t,element:'화속성',elementLv:4};
  const blocked=damageDetails(immune);
  const cmp=renderEquipmentCompareHtml(weapon,DB.items[weapon]);
  const actual=normalWeaponDamage(p,s,t,p.statusEffects,DB,false);
  const clone=_cloneLoadoutForComparison(p);
  clone.equip.무기=buildEquipKey(weapon,DB.items[weapon].slots,[other.slice(0,-3)],3);
  const bare=normalWeaponDamage(clone,calcStats(clone),t,p.statusEffects,DB,false);
  return {id,weapon,card,other,name:m.name,delta:actual.tot-bare.tot,change:previewChange(bare.tot,actual.tot),unchanged:state()===before,immune:blocked.includes('피해를 줄 수 없습니다')&&!immune._elemZero,cmp:cmp.includes(m.name+' 기준'),display:data.includes(previewChange(bare.tot,actual.tot))};
 });
 console.log(r);
 await page.click('.hit-link button');
 await page.waitForSelector('.hit-info');
 await shot('hit-info');
 const text=await page.innerText('.hit-info');
 console.log(text);
 assert.ok(r.unchanged&&r.immune&&r.cmp&&r.delta>0&&r.display);
 assert.ok(text.includes(r.card)&&text.includes(r.other)&&text.includes('변화 없음'));
 await page.evaluate(()=>{closeModal();G.battles=[];showCodexModal('normal');});
 await page.click('.codex-hit summary');
 await page.waitForSelector('.codex-hit .hit-info');
 assert.ok((await page.innerText('.codex-hit .hit-info')).includes(r.change));
 assert.deepEqual(errors,[]);
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
