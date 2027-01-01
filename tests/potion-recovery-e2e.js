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
 await page.evaluate(()=>{closeModal();showCombatOptionModal()});
 await page.locator('#opt-autoGreen').evaluate(el=>el.scrollIntoView({block:'center'}));
 assert.equal(await page.isChecked('#opt-autoGreen'),true);
 assert.equal(await page.isChecked('#opt-autoBerry'),false);
 if(process.env.POT_SCREEN)await page.screenshot({path:process.env.POT_SCREEN});
 await page.uncheck('#opt-autoGreen');await page.check('#opt-autoBerry');
 await page.click('#modal-actions .ok');
 const results=await page.evaluate(()=>{
  const p=G.player, random=Math.random, clock=Date.now;
  let now=1800000000000;
  Date.now=()=>now; Math.random=()=>0;
  try{
   const r={options:[p.options.autoGreen,p.options.autoBerry]};
   Object.assign(p,{job:'소드맨',baseLv:30,int:12,vit:10,skills:{},equip:{},statusEffects:{},inventory:{빨간포션:3,하얀포션:2,파란포션:3,초록포션:2,[FULL_BERRY]:1}});
   const o=p.options;
   Object.assign(o,{hpPotPct:40,spPotPct:40});
   G.itemCooldowns={};
   let s=calcStats();
   p.hp=Math.ceil(s.maxHp*.4)-1;p.maxHp=s.maxHp;p.sp=0;p.maxSp=s.maxSp;
   const before=p.hp;
   autoPotion();r.red=[p.inventory.빨간포션,p.inventory.하얀포션,p.inventory[FULL_BERRY],p.hp-before,Math.floor(45*(100+s.vit*2)/100)];
   p.hp=p.maxHp;useItem('하얀포션',true);
   r.full=p.inventory.하얀포션;
   p.statusEffects={silence:{turns:10}};
   autoPotion();autoPotion();r.blue=[p.sp,Math.floor(40*(100+s.int)/100),p.inventory.파란포션,p.inventory.초록포션];
   o.autoGreen=true;autoPotion();r.green=[!!p.statusEffects.silence,p.inventory.초록포션];
   p.hp=1;p.inventory={[FULL_BERRY]:1};o.autoBerry=false;autoPotion();
   r.saved=p.inventory[FULL_BERRY];o.autoBerry=true;autoPotion();r.berry=[p.hp===p.maxHp,p.sp===p.maxSp];
   p.inventory={};p.skills={'HP 회복력 향상':2,'SP 회복력 향상':3};
   s=calcStats();p.hp=p.sp=1;
   function tick(ms,rest=false){now+=ms;procNaturalRegen(p,s,rest);return [p.hp,p.sp];}
   p.recoveryClock=null;
   tick(0);r.before=tick(5999);r.hp=tick(1);r.sp=tick(2000);r.extra=tick(2000);
   const h=Math.max(1,Math.floor(s.maxHp/200))+Math.floor(s.vit/5),b=1+Math.floor(s.maxSp/100)+Math.floor(s.int/6);
   r.base=[h+1,b+1];r.bonus=[1+h+10+Math.floor(s.maxHp*2/500),1+b+9+Math.floor(s.maxSp*3/500)];
   p.hp=p.sp=1;p.recoveryClock=null;tick(0);r.rest=tick(4000,true);
   p.inventory={빨간포션:9999};s=calcStats();r.weight=[s.weightNoRegen,...tick(10000,true)];
   p.inventory={};p.statusEffects={magnificat:{turns:5,regenMul:2}};s=calcStats();
   p.hp=p.sp=1;r.mag=tick(4000);
   G.autoHunt=true;G.currentMap='prt_fild08';p.statusEffects={};p.hp=1;p.sp=0;
   p.inventory={빨간포션:1,주홍포션:1,파란포션:1};
   G.battles=[createCombatMonster('1',DB.monsters['1'],{hp:90000,currentHp:90000,maxHp:90000,atkDelay:50000,distance:1,statusEffects:{},inflict:[]})];
   Math.random=()=>.5;huntTick();clearTimeout(G.huntTimer);G.autoHunt=false;
   r.one=Object.values(p.inventory).reduce((a,n)=>a+n,0);
   return r;
  }finally{Math.random=random;Date.now=clock}
 });
 const r=results;console.log(r);
 assert.deepEqual(r.options,[false,true]);assert.deepEqual(r.red.slice(0,3),[2,2,1]);
 assert.equal(r.red[3],r.red[4]);assert.equal(r.full,2);
 assert.deepEqual(r.blue,[r.blue[1],r.blue[1],2,2]);assert.deepEqual(r.green,[false,1]);
 assert.equal(r.saved,1);assert.deepEqual(r.berry,[true,true]);
 assert.deepEqual(r.before,[1,1]);assert.deepEqual(r.hp,[r.base[0],1]);assert.deepEqual(r.sp,r.base);
 assert.deepEqual(r.extra,r.bonus);assert.deepEqual(r.rest,r.base);assert.deepEqual(r.weight,[true,...r.base]);
 assert.deepEqual(r.mag,[1,r.base[1]]);assert.equal(r.one,2);
 assert.deepEqual(errors,[]);
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
