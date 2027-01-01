'use strict';
// 제련 창: 목록은 한 줄씩, 장비를 누르면 그 장비만, 부서질 수 있는 연속 제련은 묻고, 결과 뒤에는 같은 장비로 돌아온다
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH});
 try{
 const page=await browser.newPage({viewport:{width:375,height:760}});
 page.setDefaultTimeout(8000);
 const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.route('https://**/*',r=>r.abort());
 await page.goto(require('node:url').pathToFileURL(require('node:path').resolve(__dirname,'../index.html')).href);
 await page.click('.char-slot');await page.click('#stage-go');await page.click('#modal-actions .ok');await page.waitForSelector('#app');
 const body=()=>page.locator('#modal-body').innerText(), act=n=>page.locator('#modal-actions').getByRole('button',{name:n,exact:true}).click();
 const row=t=>page.locator('.rf-row').filter({hasText:t});
 const state=()=>page.evaluate(()=>JSON.stringify([G.player.zeny,{...G.player.inventory},G.player.equip]));
 const roll=v=>page.evaluate(v=>{window.__r??=Math.random;Math.random=v==null?window.__r:()=>v;},v);
 await page.evaluate(()=>{closeModal();
  for(const k in G.player.equip)G.player.equip[k]=null;
  Object.assign(G.player,{job:'소드맨',baseLv:60,zeny:50000,inventory:{'소드 [3]':2,'+4 가드':1,'블레이드 [4] <포링>':1,'츠루기':1,'프라콘':9,'에르늄':5}});
  Object.assign(G.player.equip,{무기:'나이프',방패:'+4 가드'});updateUI();showRefineModal();});

 // 목록: 장비마다 한 줄, 가로로 넘치지 않고, 못 하는 장비는 이유와 함께 접혀 있다
 for(const b of await page.locator('.rf-row:visible').all()){const h=(await b.boundingBox()).height;assert(h>=44&&h<70,`줄 높이 ${h}`);}
 assert.equal(await page.locator('#modal-body').evaluate(e=>e.scrollWidth-e.clientWidth),0);
 assert.match(await body(),/보유 50,000z[\s\S]*프라콘 9개/);
 assert(!(await row('츠루기').isVisible()));await page.click('.rf-blocked summary');assert.match(await row('츠루기').innerText(),/없음/);

 // 100% 단계: 한 번 눌러 바로 끝나고 같은 장비로 돌아온다
 await row('소드').click();assert.match(await body(),/2개 중 1개만/);
 let before;
 await page.click('.rf-go');
 assert.match(await body(),/\+1 소드[\s\S]*\+1 → \+2/);
 assert.deepEqual(await page.evaluate(()=>[G.player.inventory['소드 [3]'],G.player.inventory['+1 소드 [3]'],G.player.inventory['프라콘'],G.player.zeny]),[1,1,8,49950]);

 // 100% 구간은 묻지 않고 이어서 하고, 끝나면 오른 장비로 돌아온다
 await page.selectOption('#svc-rf-goal-0','4');assert.match(await page.locator('#rf-goal-info').innerText(),/100%[\s\S]*3개[\s\S]*150z/);
 await page.getByRole('button',{name:'이어서 제련'}).click();await act('계속 제련한다');assert.match(await body(),/\+4 → \+5/);

 // 위험한 목표는 확률을 보이고 묻는다. 돌아가면 그대로다
 await act('목록');await row('가드').first().click();
 before=await state();assert.match(await body(),/60%[\s\S]*사라지고/);
 await page.getByRole('button',{name:'이어서 제련'}).click();assert.equal(await state(),before);
 assert.match(await body(),/24%/);await act('돌아가기');assert.equal(await state(),before);

 // 부서지면 없는 장비 대신 목록으로 간다 (한 번 · 이어서)
 // 경고에서 돌아가면 그대로, 맡기면 대사가 한 줄씩 쌓이고 결과는 끝에만 드러난다
 const play=async v=>{await roll(v);await page.evaluate(()=>{window.__t=performance.now();});await page.click('.rf-go');await act('맡긴다');
  await page.locator('.rf-beats .climax').waitFor();const t=await body(),ms=await page.evaluate(()=>performance.now()-window.__t);
  assert(!/파괴|실패|성공!|✅/.test(t),t);assert.equal(await page.locator('#toast-wrap, .toast').filter({hasText:/제련 [+]5|파괴/}).count(),0);
  await page.getByRole('button',{name:'계속 제련한다'}).waitFor();return {t,ms};};
 await page.click('.rf-go');await act('돌아가기');assert.equal(await state(),before);
 const win=await play(0);assert.match(await body(),/\+5 가드/);
 await page.evaluate(()=>{G.player.equip['방패']='+4 가드';showRefineModal({source:'equip',slot:'방패'});});
 const lose=await play(0.99);assert.equal(win.t,lose.t,'성패에 따라 대사가 달라지면 안 된다');
 await act('계속 제련한다');
 assert.equal(await page.evaluate(()=>G.player.equip['방패']),null);assert.match(await body(),/가방 장비/);
 await row('가드').click();await page.getByRole('button',{name:'이어서 제련'}).click();await act('+6까지 제련');await act('건너뛰기');
 await act('계속 제련한다');assert.match(await body(),/착용 장비/);assert.equal(await row('가드').count(),0);
 await roll(null);

 // 카드가 박힌 장비와 최대 제련도
 await page.evaluate(()=>{G.player.inventory['+7 나이프 [3] <포링>']=1;G.player.inventory['+10 나이프']=1;showRefineModal({source:'inventory',key:'+7 나이프 [3] <포링>'});});
 assert.match(await body(),/박힌 카드/);
 await page.evaluate(()=>showRefineModal({source:'inventory',key:'+10 나이프'}));
 assert.match(await body(),/최대 제련도/);assert.equal(await page.locator('.rf-go').count(),0);
 assert.deepEqual(errors,[]);console.log('PASS refine window');
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exit(1);});
