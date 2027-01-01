'use strict';
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH});
 try{
  const page=await browser.newPage({viewport:{width:390,height:844}});
  page.setDefaultTimeout(5000);
  const errors=[];
  page.on('pageerror',e=>{errors.push(e.message);console.error(e.message)});
  await page.route('https://**/*',r=>r.abort());
  await page.goto(require('node:url').pathToFileURL(require('node:path').resolve(__dirname,'../index.html')).href);
  await page.click('.char-slot');await page.click('#stage-go');await page.fill('#nn','장비시험');
  await page.click('#modal-actions .ok');await page.waitForSelector('#app');
  const action=name=>page.locator('#modal-actions').getByRole('button',{name,exact:true}).click();
  const shot=async name=>{if(process.env.GEAR_PROOF)await page.screenshot({path:require('path').join(process.env.GEAR_PROOF,name+'.png')})};

  await page.evaluate(()=>{
   closeModal(); const p=G.player;
   const names=Object.keys(DB.items).filter(k=>DB.items[k].sell>0 && DB.items[k].type!=='퀘스트아이템' && parseItem(k)?.base);
   window.initInv=n=>{p.inventory=Object.fromEntries(['젤로피','은반지','도둑벌레 카드',...names.filter(k=>!['젤로피','은반지','도둑벌레 카드'].includes(k))].slice(0,n).map((k,i)=>[k,i%3+1]));updateUI()};
   window.bench=(fn,id)=>{const start=performance.now();fn();const el=document.querySelector(id);return [el.children.length,el.clientHeight,el.scrollHeight,Math.round(performance.now()-start)]};
   window.npcKey='무기점 상인(아인브로크)';
   window.shop=()=>showShopModal(npcKey,DB.npcs[npcKey]);
  });
  const text=t=>page.getByText(t,{exact:true});
  const search=q=>page.fill('#shop-catalog input[type=search]',q);
  const qty=page.locator('#shop-detail input[type=number]');
  async function enterAmount(){
    await qty.focus();await qty.press('Control+a');await page.keyboard.type('123');
    assert.equal(await qty.inputValue(),'123');
    assert.equal(await page.evaluate(()=>shopState.qty),123);
  }
  const perf=await page.evaluate(()=>{
    initInv(1000);G.player.inventory.젤로피=400;G.player.zeny=10000000;
    const buy=bench(shop,'#shop-list'),sell=bench(()=>shopSetTab('sell'),'#shop-list');
    return {buy,sell};
  });
  console.log('목록 [행, 높이, 전체 높이, ms]',perf);
  assert(perf.sell[0]<=61);
  await shot('trade-sell');
  await search('젤로피');await page.locator('#shop-list input').first().check();
  await page.selectOption('#shop-catalog [aria-label=분류]','card');
  assert(await page.isDisabled('#shop-sell-selected-btn'));
  await page.selectOption('#shop-catalog [aria-label=분류]','all');
  await page.click('#shop-list .trade-select');await enterAmount();
  await page.click('.trade-submit');await action('취소');
  assert.equal(await page.evaluate(()=>G.player.inventory.젤로피),400);
  await page.click('.trade-submit');await action('판매 확정');
  assert.equal(await page.evaluate(()=>G.player.inventory.젤로피),277);
  await page.click('#shop-list .trade-select');await action('닫기');await page.evaluate(()=>shop());
  assert.equal(await page.innerText('#shop-detail'),'');
  await shot('trade-buy');
  await page.selectOption('#shop-catalog [aria-label=정렬]','name');
  await page.evaluate(()=>{G.player.zeny=100000000});
  await page.click('#shop-list .trade-select');await enterAmount();
  const before=await page.evaluate(()=>[shopState.selected,G.player.inventory[shopState.selected]||0]);
  await page.click('.trade-submit');
  assert.equal(await page.evaluate(k=>G.player.inventory[k],before[0]),before[1]+123);
  await page.evaluate(()=>{
    const p=G.player;p.inventory={'나이프':1,'+1 나이프':1,'나이프 [3] <고렘>':1,'은반지':1,'젤로피':2};
    p.bagStars={'은반지':true};shopSetTab('sell');
  });
  await search('');await text('분류 전체 선택').click();await page.click('#shop-sell-selected-btn');
  await shot('trade-review');
  assert(!/고렘|은반지|\+1/.test(await page.innerText('.sell-review')));
  await page.evaluate(()=>G.player.inventory.젤로피++);
  await action('판매 확정');assert.equal(await page.evaluate(()=>G.player.inventory.젤로피),3);
  const wh=await page.evaluate(()=>{
    initInv(1000);G.player.inventory.젤로피=400;WarehouseStore.write({...G.player.inventory});
    return bench(kafraWarehouse,'#svc-wh-inv');
  });
  console.log('창고',wh);assert(wh[0]<=61);
  await shot('trade-wh');
  const inv=page.locator('#svc-wh-deposit'),box=page.locator('#svc-wh-withdraw');
  await inv.locator('input[type=search]').fill('젤로피');
  await inv.locator('[data-deposit]').first().check();
  await page.click('[data-wh-tab=withdraw]');
  await box.locator('input[type=search]').fill('젤로피');
  await box.locator('[data-wh-detail]').first().click();
  await page.fill('#svc-wh-qty','123');await action('선택에 반영');
  await box.locator('[data-wh-submit]').click();await action('찾기 확정');
  assert.equal(await page.evaluate(()=>G.player.inventory.젤로피),523);
  await page.click('[data-wh-tab=deposit]');
  assert(await inv.locator('[data-deposit]').first().isChecked());
  await inv.locator('[data-wh-submit]').click();await action('맡기기 확정');
  assert.equal(await page.evaluate(()=>G.player.inventory.젤로피),123);
  await page.setViewportSize({width:1280,height:850});
  await inv.locator('input[type=search]').fill('');await box.locator('input[type=search]').fill('');
  await shot('trade-wh-pc');
  await page.setViewportSize({width:320,height:760});
  await page.evaluate(()=>{document.documentElement.dataset.theme='dark';shop()});
  await page.click('#shop-catalog .trade-filter');await shot('trade-dark');
  assert(await page.locator('#modal-body').evaluate(e=>e.scrollWidth<=e.clientWidth+1));
  assert.deepEqual(errors,[]);
  console.log('PASS 상점 수량·재방문·판매 보호·재확인·창고 양방향 수량과 선택 유지');
 }finally{await browser.close()}
})();
