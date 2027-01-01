'use strict';
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH});
 try{
  const page=await browser.newPage({viewport:{width:390,height:844}});
  page.setDefaultTimeout(4000);
  const errors=[];
  page.on('pageerror',e=>{errors.push(e.message);console.error(e.message)});
  await page.route('https://**/*',r=>r.abort());
  await page.goto(require('node:url').pathToFileURL(require('node:path').resolve(__dirname,'../index.html')).href);
  await page.click('.char-slot');await page.click('#stage-go');await page.fill('#nn','장비시험');
  await page.click('#modal-actions .ok');await page.waitForSelector('#app');
  const row=name=>page.locator('.bag-row:not(.worn)').filter({hasText:name});
  const shot=async name=>{if(process.env.GEAR_PROOF)await page.screenshot({path:require('path').join(process.env.GEAR_PROOF,name+'.png')})};
  const tab=t=>page.click('[data-bag-tab='+t+']');
  const filter=k=>page.locator('[data-filter='+k+']');
  const count=()=>page.locator('.bag-row').count();
  const search=q=>page.fill('#bag-search',q);
  await page.setViewportSize({width:320,height:760});
  const size=await page.evaluate(()=>{
    closeModal();
    const p=G.player;
    p.equip={'갑옷':'코튼셔츠 [1]','무기':'나이프'};
    p.inventory={'빨간포션':2,'도둑벌레 카드':1,'+4 나이프 [3]':2,'은반지':1,'젤로피':3};
    for(const [key,it] of Object.entries(DB.items)){
      if(it.type==='카드' && parseItem(key)?.base) p.inventory[key]=1;
    }
    for(const [key,it] of Object.entries(DB.items)){
      if(Object.keys(p.inventory).length>=1000) break;
      if(['무기','갑옷','방패','신발','카드','Accessory','투구_상단','걸칠것'].includes(it.type)&&!p.inventory[key]&&parseItem(key)?.base) p.inventory[key]=1;
    }
    updateUI();showInvModal('all');
    return Object.keys(p.inventory).length;
  });
  assert.equal(size,1000);assert.equal(await count(),60);
  assert.match(await page.innerText('#bag-count'),/1000 \/ 1000/);
  await page.click('#bag-more');assert.equal(await count(),120);
  await search('도둑벌레 AGI');assert(await count()>0);
  await search('은반지');await row('은반지').locator('.bag-star').click();
  await search('');await page.click('#bag-density');
  assert.match(await page.locator('.bag-row').first().innerText(),/은반지/);
  await shot('bulk');
  await page.evaluate(()=>{G.player.inventory.빨간포션++;G.player.inventory.젤로피++});
  await page.selectOption('#bag-sort','recent');
  assert.match(await page.locator('.bag-row').first().innerText(),/젤로피/);
  await tab('equip');await page.click('#bag-filter');
  await filter('part').selectOption('무기');await filter('up').check();await filter('socket').selectOption('빈 소켓');
  assert(await row('+4 나이프').count());await shot('gear-filter');
  await page.selectOption('#bag-sort','refine');assert.match(await page.locator('.bag-row').first().innerText(),/\+4/);
  await tab('card');assert.equal(await count(),60);await page.click('#bag-filter');
  await filter('effect').selectOption('능력치');await filter('part').selectOption('갑옷');await filter('ready').check();
  assert(await row('도둑벌레').count());await page.click('#bag-density');await shot('cards');
  await page.selectOption('#bag-sort','price');
  assert(await page.evaluate(()=>JSON.parse(JSON.stringify(G.player)).bagStars.은반지));
  await tab('cons');await page.click('#bag-filter');await filter('use').selectOption('회복');
  assert(await row('빨간포션').count());
  await tab('worn');assert.equal(await count(),2);
  await page.evaluate(()=>{closeModal();openCharDetail('equip');openEquipModal('무기')});
  await page.fill('#eq-search','+4 나이프');await shot('swap');
  assert.match(await page.innerText('#modal-body'),/\+4 나이프/);
  await page.evaluate(()=>{
    closeModal();closeCharDetail();
    const p=G.player;
    p.inventory={'은반지':1,'꽃반지':1,'젤로피':3};
    const npc=Object.keys(DB.npcs).find(k=>DB.npcs[k].service==='shop');
    showShopModal(npc,DB.npcs[npc]);shopSetTab('sell');
  });
  await page.getByText('분류 전체 선택',{exact:true}).click();
  assert(await page.evaluate(()=>!shopState.sel.은반지&&shopState.sel.젤로피));
  await page.evaluate(()=>{shopState.sel.은반지=true;shopSellSelected()});
  await page.getByText('판매 확정',{exact:true}).click();
  assert(await page.evaluate(()=>G.player.inventory.은반지===1&&!G.player.inventory.젤로피));
  await page.evaluate(()=>{G.player.inventory.젤로피=3;G.player.inventory.꽃반지=1;kafraWarehouse()});
  assert.equal(await page.locator('[aria-label="은반지 맡기기"]').count(),0);
  await page.locator('[aria-label="젤로피 맡기기"]').check();
  await page.getByText('선택 맡기기',{exact:true}).click();
  await page.getByText('맡기기 확정',{exact:true}).click();
  assert(await page.evaluate(()=>G.player.inventory.은반지===1&&!G.player.inventory.젤로피&&G.player.inventory.꽃반지===1));
  await page.evaluate(()=>svcWarehouseDepositVisible());
  assert(await page.evaluate(()=>G.player.inventory.은반지===1&&!G.player.inventory.꽃반지));
  assert.deepEqual(errors,[]);
  console.log('PASS 1000종·정렬·검색·상세 필터·교체·즐겨찾기·일괄판매·창고');
 }finally{await browser.close()}
})();
