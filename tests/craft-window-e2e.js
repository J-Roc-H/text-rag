'use strict';
// 제조 창: 종류별 한 줄 목록 → 물건별 화면, 결과와 대기 시간을 창 안에 표시, 만든 무기 장착·저장, 속성 포션 메뉴얼 의뢰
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
 const body=()=>page.locator('#modal-body').innerText(), row=t=>page.locator('.rf-row').filter({hasText:t}), inv=()=>page.evaluate(()=>({...G.player.inventory}));
 const set=(job,skills,inventory)=>page.evaluate(([job,skills,inventory])=>{closeModal();Object.assign(G.player,{job,baseLv:70,jobLv:40,sp:200,dex:50,luk:20,int:40,skills,inventory});updateUI();},[job,skills,inventory]);
 const wide=async()=>assert.equal(await page.locator('#modal-body').evaluate(e=>e.scrollWidth-e.clientWidth),0);

 await set('블랙스미스',{'검 제작':3,'강철 제조':3},{'철':10,'석탄':3,'강철':45,'강철의 망치':4,'황금의 망치':2,'휴대용 용광로':3,'프레임 하트':2,'별의 조각':3});
 await page.evaluate(()=>useSkill('검 제작'));
 for(const b of await page.locator('.rf-row:visible').all()){const h=(await b.boundingBox()).height;assert(h>=44&&h<70,`줄 높이 ${h}`);}
 await wide();assert(await row('레이피어').isVisible());assert(!(await row('츠루기').isVisible()));assert(!/DB|미등록/.test(await body()));
 await page.click('.rf-blocked summary');assert.match(await row('츠루기').innerText(),/부족/);

 // 속성과 별의 조각은 합쳐 셋까지, 성공률이 바로 바뀐다
 await row('레이피어').click();const pct=async()=>+(await body()).match(/성공률\s+(\d+)%/)[1], plain=await pct();
 await page.selectOption('#craft-star','3');assert.equal(await pct(),plain-45);
 await page.selectOption('#craft-stone','프레임 하트');assert.equal(await page.locator('#craft-star').inputValue(),'2');
 await page.selectOption('#craft-star','1');assert.match(await body(),/무지 강한 모험가의 파이어 레이피어/);assert.equal(await pct(),plain-40);
 for(const q of ['#craft-stone','#craft-star'])assert((await page.locator(q).boundingBox()).height>=40);await wide();

 // 검 제작에는 고정 대기가 없다. 별도 대기가 있을 때의 표시와 해제도 확인한다.
 await page.evaluate(()=>{window.__r=Math.random;Math.random=()=>0;});await page.click('[data-craft="1"]');
 assert.match(await page.locator('#craft-result').innerText(),/무지 강한 모험가의 파이어 레이피어 1개 완성[\s\S]*강철 20/);
 assert.equal(await page.evaluate(()=>skillWait('검 제작')),0);
 assert(await page.locator('[data-craft="1"]').isEnabled());
 await page.evaluate(()=>{G.cooldowns['검 제작']=Date.now()+5000;document.querySelector('#craft-star').dispatchEvent(new Event('change'));});
 assert.match(await page.locator('#craft-wait').innerText(),/다시 만들기까지 \d/);assert(await page.locator('[data-craft="1"]').isDisabled());
 let now=await inv();assert.deepEqual([now['강철'],now['황금의 망치'],now['프레임 하트'],now['별의 조각'],now['무지 강한 모험가의 파이어 레이피어']],[25,1,1,2,1]);
 await page.evaluate(()=>{G.cooldowns['검 제작']=Date.now()+300;});await page.waitForFunction(()=>!document.querySelector('[data-craft="1"]').disabled);
 await page.evaluate(()=>{Math.random=()=>0.9999;});await page.click('[data-craft="1"]');assert.match(await page.locator('#craft-result').innerText(),/만들지 못했습니다/);
 now=await inv();assert.deepEqual([now['강철'],now['황금의 망치'],now['무지 강한 모험가의 파이어 레이피어']],[5,undefined,1]);
 await page.evaluate(()=>{Math.random=window.__r;});

 // 모자란 재료는 만들러 가거나 파는 곳을 알려 준다
 assert.match(await body(),/황금의 망치[\s\S]*파는 곳/);await wide();
 await page.locator('.cf-mat',{hasText:'강철'}).getByRole('button',{name:'만들기'}).click();assert.match(await body(),/철 5개[\s\S]*석탄 1개[\s\S]*휴대용 용광로 1개/);
 await page.locator('#modal-actions').getByRole('button',{name:'목록으로'}).click();await page.selectOption('#craft-skill','검 제작');assert.match(await body(),/검 제작 Lv\.3/);

 // 만든 무기를 차면 속성과 공격력이 실리고, 새로 열어도 남는다
 const worn=await page.evaluate(()=>{closeModal();G.player.equip['무기']=null;const a=(G.player.equip['무기']='모험가의 레이피어',calcStats().weaponAtk);G.player.equip['무기']='무지 강한 모험가의 파이어 레이피어';delete G.player.inventory['무지 강한 모험가의 파이어 레이피어'];const b=calcStats().weaponAtk;saveGame(true);return [b-a,G.player.weaponElement];});
 assert.deepEqual(worn,[5,'화속성']);
 await page.reload();await page.click('.char-slot');await page.click('#stage-go');await page.waitForSelector('#app');
 assert.deepEqual(await page.evaluate(()=>{calcStats();return [G.player.equip['무기'],G.player.weaponElement];}),['무지 강한 모험가의 파이어 레이피어','화속성']);

 // 창고로 옮기거나 다른 캐릭터가 들어도 만든 사람 이름은 그대로이고, 잠깐 쓰인 옛 이름은 새 이름으로 바뀐다
 assert.deepEqual(await page.evaluate(()=>[migrateItemKey('+4 매우매우 강한 파이어 소드'),migrateItemKey('매우 단단한 껍질'),migrateItemKey('+2 무지 강한 철수의 아이스 소드')]),['+4 무지무지 강한 파이어 소드','매우 단단한 껍질','+2 무지 강한 철수의 아이스 소드']);
 assert.deepEqual(await page.evaluate(()=>{G.player.name='[길드]<b>영희"';svcCraftOpen('소드','검 제작');return [forgedName('소드','',0,G.player.name),parseItem('+3 무지 강한 영희의 소드').base.starAtk];}),['길드b영희의 소드',5]);

 // 속성 포션 메뉴얼: 파머시를 배운 사람만 유노에서 의뢰를 받고, 재료를 주면 얻는다
 const quest=()=>page.evaluate(()=>(G.player.quests.Q_YUN_ELEMENT_BOOK||{}).state);
 await page.evaluate(()=>enterMap('유노'));assert.equal(await quest(),undefined);
 await set('알케미스트',{'러닝 포션':10,'파머시':10},{'옐로우 젬스톤':5,'빈포션병':6,'인어의 심장':10,'나방의 날개가루':10,'식인수의 꽃':20});
 await page.evaluate(()=>enterMap('유노'));assert.equal(await quest(),'available');
 await page.evaluate(()=>{useSkill('파머시');svcCraftOpen(Object.keys(DB.production).find(k=>DB.production[k].result.item==='레지스트 파이어포션'));});
 assert.match(await body(),/유노 피스루익의 의뢰/);
 await page.evaluate(()=>{closeModal();G.player.jobLv=39;acceptQuest('Q_YUN_ELEMENT_BOOK');});assert.equal(await quest(),'available');
 await page.evaluate(()=>{G.player.jobLv=40;acceptQuest('Q_YUN_ELEMENT_BOOK');checkQuestGather();});assert.equal(await quest(),'completable');
 await page.evaluate(()=>{G.player.inventory['인어의 심장']=9;handleDialogEnd('Q_YUN_ELEMENT_BOOK','complete');});assert.equal(await quest(),'active');
 await page.evaluate(()=>{G.player.inventory['인어의 심장']=10;checkQuestGather();handleDialogEnd('Q_YUN_ELEMENT_BOOK','complete');});
 assert.equal(await quest(),'done');assert.deepEqual(await page.evaluate(()=>[G.player.inventory['속성 포션 제조 메뉴얼'],G.player.inventory['빈포션병'],G.player.inventory['식인수의 꽃']]),[1,2,undefined]);
 assert.deepEqual(errors,[]);
 console.log('OK: 제조 창 목록·물건별 화면·결과·대기·장착·저장·메뉴얼 의뢰');
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
