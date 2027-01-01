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
  if(process.env.AWAY_PROOF)await page.screenshot({path:process.env.AWAY_PROOF+'/'+name+'.png'});
 };
 const result=await page.evaluate(()=>{
  closeModal();
  const p=G.player;
  const map=Object.keys(DB.maps).find(id=>String(DB.maps[id].hasMvp)==='197');
  G.currentMap=map;
  const ammo=Object.keys(DB.items).filter(k=>DB.items[k].ammo);
  const a='화살',b=ammo.find(k=>k!==a);
  const pot='빨간포션';
  const mon=Object.values(DB.monsters).find(m=>m.name==='포링');
  p.inventory={[b]:3,[pot]:3};p.arrow=a;
  p.killCount={[mon.name]:2};p.totalKills=2;
  p.records={totalExp:0,totalZeny:0,playTime:0,mapTime:{}};
  p.baseLv=40;p.baseExp=1000;p.jobLv=1;p.jobExp=0;
  const expected=monsterExp(p,mon,p.settings,calcStats());
  const summary={kills:2,exp:expected.exp*2,jexp:expected.jexp*2,zeny:0,items:{[pot]:1},deaths:0};
  summary.used=offlineUsage({[a]:2,[pot]:3},p.inventory,summary.items);
  const sample={...summary.used};
  extrapolateOffline(p,summary,{},5400000,1800000,map);
  const xp=summary.exp,job=summary.jexp;
  summary.meta={timeStr:'2시간',map,sampleMs:1800000,restMs:summary.estimatedMs};
  showAwaySummaryModal(summary);
  const net=awaySummaryLines({exp:7,expLoss:10,deaths:1},true).join(' ');
  return {sample,used:summary.used,b,stock:p.inventory[b]||0,expected,xp,job,kills:summary.kills,ms:summary.estimatedMs,net};
 });
 assert.deepEqual(result.sample,{'화살':2,'빨간포션':1});
 assert.equal(result.used[result.b],3);
 assert.equal(result.used['빨간포션'],3);
 assert.equal(result.stock,0);
 assert.equal(result.kills,5);
 assert.equal(result.ms,2700000);
 assert.equal(result.xp,5*result.expected.exp);
 assert.equal(result.job,5*result.expected.jexp);
 assert.match(result.net,/EXP -3/);
 await page.waitForSelector('.away-sum');
 assert.match(await page.innerText('.away-sum'),/45분 추정.*화살 소진/);
 await shot('offline-hunt');
 await page.evaluate(()=>{
   closeModal();G.autoHunt=true;G.battles=[];
   G.player.hp=G.player.maxHp=calcStats().maxHp;
   processOfflineTicks(305000,false);
   G.autoHunt=false;
 });
 await page.waitForSelector('.away-sum');
 assert.match(await page.innerText('.away-sum'),/전투 계산/);
 assert.deepEqual(errors,[]);
 console.log('offline-hunt: PASS');
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
