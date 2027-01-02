'use strict';
const assert=require('node:assert/strict'),fs=require('fs');
const ref=require('../source/reference/rathena-pre-re/cast-time.json').skills;
const F=new Function(fs.readFileSync('source/item-effects.js','utf8')+'\nreturn {playerHitMotion,castGuard,weaponReach,arrowReach,approachFoe,freeCastAttack};')();
for(const [name,skill] of Object.entries(ref)) assert.equal(!!F.castGuard({},name),skill.castCancel===false,name);
assert.equal(F.castGuard({},'화이어 볼트'),'');
const log=()=>{}, world={},p={statusEffects:{endure:{count:7}}},m={distance:10,entityId:1};
function hit(agi){F.playerHitMotion(world,p,{agi},m,log,log)}
for(let i=0;i<7;i++) hit(40);
assert.equal(p.statusEffects.endure,undefined);
assert.equal(world.walkDelay,undefined);
hit(40);assert.equal(world.walkDelay,640);
F.approachFoe(world,m,1,790);assert.equal(m.distance,9);
hit(130);assert.equal(world.walkDelay,400);
hit(0);assert.equal(world.walkDelay,800);
for(let lv=1;lv<=10;lv++){
 const c={};let hits=0;
 for(let i=0;i<100;i++) if(F.freeCastAttack(c,lv,800)) hits++;
 assert.equal(hits,Math.floor(80000/(800+60*(10-lv))));
 const target={distance:20};F.approachFoe({},target,1,1500,lv);
 assert.equal(target.distance,20-Math.floor(1500/Math.floor(1.5*(175-5*lv))));
 const archer={weaponType:'활',skills:{'독수리의 눈':lv}};
 assert.equal(F.weaponReach(archer),5+lv);
 archer.equip={무기:'리피팅 크로스 보우 [1]'};assert.equal(F.weaponReach(archer),9+lv);
 for(const n of ['더블 스트레이핑','차지 애로우','애로우 샤워','팬타즈믹 애로우']) assert.equal(F.arrowReach(n,lv),9+lv);
 assert.equal(F.arrowReach('블리츠 비트',lv),5+lv);
 assert.equal(F.arrowReach('샤프 슈팅',lv),9);
}
console.log('OK - 중단 예외·경직·인듀어·프리 캐스트·독수리의 눈');
