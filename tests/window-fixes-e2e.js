'use strict';
// 장비·가방·아이템 정보·능력치·전투 설정 창: 누른 대로 되고, 왜 안 되는지 보이고, 창 밖으로 넘치지 않는다
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH});
 try{
 const page=await browser.newPage({viewport:{width:375,height:812}});
 page.setDefaultTimeout(8000);
 const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.route('https://**/*',r=>r.abort());
 await page.goto(require('node:url').pathToFileURL(require('node:path').resolve(__dirname,'../index.html')).href);
 await page.click('.char-slot');await page.click('#stage-go');await page.click('#modal-actions .ok');await page.waitForSelector('#app');
 const equip=()=>page.evaluate(()=>G.player.equip), title=()=>page.locator('#modal-title').innerText();
 const open=()=>page.evaluate(()=>[document.querySelector('#modal-overlay').classList.contains('open'),document.querySelector('#char-detail').classList.contains('open')]);
 const setup=(inv,eq)=>page.evaluate(([inv,eq])=>{closeModal();G.bagQuery='';Object.assign(G.player,{job:'소드맨',baseLv:38,inventory:inv,statPoints:40,str:6});Object.assign(G.player.equip,eq);updateUI();openCharDetail('equip');},[inv,eq]);
 const pick=name=>page.locator('.eqpick-row').filter({hasText:name});

 // 악세 칸: 연 칸이 바뀌고, 비교도 그 칸 기준이며, 장비 창으로 돌아온다
 for(const [slot,other] of [['악세1','악세2'],['악세2','악세1']]){
  await setup({'로자리':1},{악세1:'클립',악세2:'클립'});
  await page.evaluate(s=>openEquipModal(s),slot);
  await pick('로자리').getByRole('button',{name:'교체',exact:true}).click();
  const e=await equip();assert.equal(e[slot],'로자리');assert.equal(e[other],'클립');
  assert.deepEqual(await open(),[true,true],'교체한 부위의 장비 관리 창이 유지된다');
  assert((await title()).includes(slot));
  assert.match(await page.locator('#eq-worn').innerText(),/로자리/);
 }
 await page.locator('#eq-remove').click();
 assert(!(await equip())['악세2']);assert.deepEqual(await open(),[true,true]);
 assert.match(await title(),/장비 관리 · 악세2/);

 // 목록: 차이가 보이고, 못 차는 장비는 아래에서 이유와 함께 막혀 있다
 await setup({'엣지':1,'소드':1,'블레이드':1},{무기:'나이프'});
 await page.evaluate(()=>openEquipModal('무기'));
 await page.locator('#eq-results summary').click();
 await pick('엣지').waitFor();
 const rows=await page.locator('.eqpick-row').allInnerTexts();
 assert.equal(rows.length,3);assert.match(rows[0],/블레이드[\s\S]*ATK 53[\s\S]*ATK \+\d+/);assert.match(rows[2],/엣지[\s\S]*요구 레벨 40 \(부족\)[\s\S]*장착 불가/);
 assert(await pick('엣지').locator('.m-btn').isDisabled());
 const shown=Number(rows[0].match(/ATK \+(\d+)/)[1]),before=await page.evaluate(()=>calcStats().totalAtk);
 // 상세를 거쳐 장착해도 같은 곳으로 돌아오고, 목록의 숫자가 실제와 같다
 await pick('블레이드').locator('.eqpick-info').click();
 const info=await page.locator('#modal-body').innerText();
 assert.match(info,/ATK 53/);assert(await page.locator('.eqcmp-row').first().isVisible(),'비교표가 펼쳐져 있다');
 assert(info.indexOf('블레이드')<info.indexOf('무게'),'이름이 무게보다 먼저');
 await page.locator('#modal-actions').getByRole('button',{name:'장비로'}).click();assert.match(await title(),/장비 관리 · 무기/);
 await pick('블레이드').locator('.eqpick-info').click();await page.locator('#modal-actions').getByRole('button',{name:'장착',exact:true}).click();
 assert.equal((await equip())['무기'],'블레이드');assert.deepEqual(await open(),[true,true]);
 assert.match(await title(),/장비 관리 · 무기/);
 assert.equal(await page.evaluate(()=>calcStats().totalAtk)-before,shown);
 await page.evaluate(()=>{G.player.inventory={};openEquipModal('방패');});assert.match(await page.locator('#modal-body').innerText(),/찰 장비가 없습니다/);

 // 가방: 남은 같은 악세서리를 찰 수 있다. 빈 칸과 못 찾은 검색은 안내가 보인다
 await setup({'클립':1,'엣지':1},{악세1:'클립',악세2:'로자리'});
 await page.evaluate(()=>{closeCharDetail();showInvModal('equip');});
 const clips=page.locator('.bag-row').filter({hasText:'클립'});assert.equal(await clips.count(),1);
 await page.click('[data-bag-tab="worn"]');
 assert.equal(await clips.count(),1);
 assert.match(await clips.innerText(),/악세1/);
 await page.click('[data-bag-tab="equip"]');
 assert(await page.locator('.bag-row').filter({hasText:'엣지'}).locator('.m-btn').isDisabled());
 await clips.getByRole('button',{name:'장착',exact:true}).click();
 await page.click('[data-choice="악세2"]');
 assert.equal((await equip())['악세2'],'로자리','칸 선택만으로는 장비를 바꾸지 않는다');
 await page.locator('#modal-actions').getByRole('button',{name:'악세2 장착',exact:true}).click();
 assert.deepEqual(await page.evaluate(()=>[G.player.equip['악세1'],G.player.equip['악세2'],G.player.inventory['로자리'],G.player.inventory['클립']]),['클립','클립',1,undefined]);
 assert.equal(await title(),'🎒 가방');
 await page.locator('#bag-search').fill('없는이름');assert.match(await page.locator('#bag-none').innerText(),/찾는 이름/);
 await page.locator('#bag-search').fill('');assert(await page.locator('#bag-none').isHidden());
 await page.evaluate(()=>showInvModal('card'));assert.match(await page.locator('#bag-none').innerText(),/보유한 물건이 없습니다/);

 // 최대: 묻기 전에는 쓰지 않는다
 await page.evaluate(()=>{closeModal();openCharDetail('stats');});
 const pts=()=>page.evaluate(()=>[G.player.str,G.player.statPoints]);const p0=await pts();
 await page.click('#plusmax-str');assert.deepEqual(await pts(),p0);const said=(await page.locator('#modal-body').innerText()).match(/→ (\d+)[\s\S]*남는 포인트는 (\d+)점/);
 await page.getByRole('button',{name:'취소'}).click();assert.deepEqual(await pts(),p0);
 await page.click('#plusmax-str');await page.getByRole('button',{name:'올리기'}).click();assert.deepEqual(await pts(),[+said[1],+said[2]]);
 await page.locator('.stat-help summary').click();assert(await page.getByText('들 수 있는 무게').isVisible());

 // 넘침
 await setup({'엣지':1,'블레이드':1,'+7 블레이드 [4] <포링, 드롭프스>':1},{});
 for(const width of [320,375,1280]){
  await page.setViewportSize({width,height:812});
  for(const f of ["showCombatOptionModal()","openEquipModal('무기')","showInvModal('equip')","showItemDetail('블레이드')","showCodexModal('all')","showEnvOptionModal()","openCharDetail('stats')"]){
   const r=await page.evaluate(f=>{closeModal();closeCharDetail();eval(f);const b=document.querySelector(f.startsWith('openChar')?'#cd-body':'#modal-body');
    return [b.scrollWidth-b.clientWidth,[...b.querySelectorAll('.opt-row b')].every(x=>x.offsetHeight<32)];},f);
   assert(r[0]<=1&&r[1],`${f} ${width}px 넘침 ${r}`);
  }
 }
 assert.deepEqual(errors,[]);
 console.log('PASS 악세 칸 · 돌아오기 · 목록 비교 · 가방 · 최대 확인 · 넘침');
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exit(1);});
