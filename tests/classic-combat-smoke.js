'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const {makeDB,makePlayer,runCalcStats,runNormalAttackFormula} = require('./_item-effect-harness');
const src = fs.readFileSync(require.resolve('../source/item-effects.js'),'utf8');
const {physicalHitRate,combatFlee,weaponRates} = new Function(src+'\nreturn {physicalHitRate,combatFlee,weaponRates}')();
assert.equal(physicalHitRate(120,100),100);
assert.equal(physicalHitRate(100,100),80);
assert.equal(physicalHitRate(0,100),5);
const defender={flee:190,skillFlee:40};
assert.deepEqual([1,2,3,4,12].map(n=>combatFlee(defender,n)),[190,190,175,160,0]);
const DB=makeDB({}), p=makePlayer('테스트무기');
p.skills={'회피율 증가':5};
const s=runCalcStats(DB,{player:p});
assert.equal(s.skillFlee,20);
const t={element:'무속성',size:'중형',softDef:50,def:90,lv:99,luk:25,flee:500,currentHp:1000};
s.crit=35;
assert.equal(weaponRates(s,t).crit,30);
assert.equal(weaponRates(s,{...t,statusEffects:{sleep:2}}).crit,60);
assert.equal(weaponRates(s,{...t,statusEffects:{stun:2}}).hit,100);
const attack=r=>runNormalAttackFormula(p,{...t},s,{},DB,()=>r);
assert.equal(attack(0.3).missed,true);
const critical=attack(0.29);
assert.equal(critical.isC,true);
assert.equal(critical.dmg,8); // 단검 중형 75%, 방어 무시, 별도 1.4배 없음
s.hit=520;
assert.equal(attack(0.999).dmg,1);
console.log('OK - 평타 명중·포위·크리티컬');

// 같은 6초 동안 공격 기회는 플레이어 속도와 무관하다.
const {monsterSwings,skillTiming}=new Function(src+'\nreturn {monsterSwings,skillTiming}')();
for(const ms of [200,500,1000,1500]){
  const clock={};
  let n=0;
  for(let time=0;time<6000;time+=ms) n+=monsterSwings({atkDelay:1872,lv:99},clock,ms);
  assert.equal(n,3);
  assert.equal(clock.attackMs,384);
}
assert.equal(monsterSwings({atkDelay:24}, {}, 2000),5);
assert.equal(monsterSwings({lv:50}, {}, 1100),1);
for(const name of ['화이어 볼트','콜드 볼트','라이트닝 볼트']){
  assert.deepEqual(skillTiming(name,10,{castReduction:0.5}),{cast:3500,delay:2800});
  assert.deepEqual(skillTiming(name,1,{castReduction:1,bragiDelayReduce:0.5}),{cast:0,delay:500});
}
assert.equal(skillTiming('배쉬',1,{}),null);
console.log('OK - 몬스터별 공격 간격·볼트 시전과 후딜레이');

const damageApi=new Function(src+'\nreturn {normalWeaponDamage,magicDamage}')();
const dummy={element:'무속성',size:'중형',def:20,softDef:2,mdef:20,int:1,vit:2};
const sampleDB=makeDB({'강한 단검':{type:'무기',atk:40,wType:'단검',weaponLv:1}});
function sample(weapon,str,int){
  const player=Object.assign(makePlayer(weapon),{str,int});
  const stats=runCalcStats(sampleDB,{player});
  return [damageApi.normalWeaponDamage(player,stats,dummy,{},sampleDB,false).tot,
          damageApi.magicDamage(stats.matk,dummy,stats,1)];
}
const weak=sample('테스트무기',10,10), strong=sample('강한 단검',10,10);
const muscle=sample('강한 단검',30,10), mind=sample('강한 단검',30,30);
assert.ok(weak[0]<strong[0] && strong[0]<muscle[0]);
assert.equal(muscle[0],mind[0]);
assert.equal(weak[1],muscle[1]);
assert.ok(mind[1]>muscle[1]);
console.log('단검 교체 → STR 증가 → INT 증가 [평타, 마법]',weak,strong,muscle,mind);

const bladeDB=makeDB({'시험단검':{type:'무기',atk:80,wType:'단검',weaponLv:3}});
function blade(changes={}){
  const player=Object.assign(makePlayer('시험단검'),{str:29,dex:20,agi:10,luk:9},changes);
  const stats=runCalcStats(bladeDB,{player});
  function damage(roll,crit=false){
    return damageApi.normalWeaponDamage(player,stats,{...dummy,def:0,softDef:0},
      player.statusEffects,bladeDB,crit,()=>roll).tot;
  }
  return {stats,damage};
}
const b=blade();
assert.equal(b.stats.baseAtk,29+4+4+1);
assert.equal(blade({str:30}).stats.baseAtk-b.stats.baseAtk,6);
assert.equal(blade({luk:10}).stats.baseAtk-b.stats.baseAtk,1);
assert.equal(b.stats.weaponMin,28);
assert.equal(b.damage(0),38+21);
assert.equal(b.damage(0.999),38+59);
assert.equal(b.damage(0,true),38+60);
assert.equal(blade({dex:99}).stats.weaponMin,80);
assert.equal(blade({statusEffects:{maximizePower:{}}}).damage(0),38+60);
assert.equal(blade({statusEffects:{curse:{}}}).damage(0,true),Math.floor(37*0.75)+45);
assert.equal(blade({equip:{무기:'+4 시험단검'}}).damage(0),b.damage(0)+20);
assert.ok(blade({agi:20}).stats.aspdDelay<b.stats.aspdDelay);
assert.ok(blade({dex:30}).stats.aspdDelay<b.stats.aspdDelay);
assert.equal(blade({agi:20}).damage(0),b.damage(0));
console.log('OK - 무기 레벨·DEX·STR·LUK·AGI·제련·저주·최대 공격력');

const bowDB=makeDB({
  시험활:{type:'무기',atk:80,wType:'활',weaponLv:2},
  불화살:{type:'화살',ammo:true,atk:25,element:'화속성'}
});
const archer=Object.assign(makePlayer('시험활'),{dex:25,inventory:{불화살:1}});
const bs=runCalcStats(bowDB,{player:archer});
assert.equal(bs.weaponMin,24); // DEX 25 × 무기 레벨 보정 1.2 × 활 ATK 80/100
assert.equal(bs.arrowName,'불화살');
assert.equal(archer.weaponElement,'화속성');
assert.equal(bs.weaponElementOnly,'무속성');
const {rolledAttack}=new Function(src+'\nreturn {rolledAttack}')();
const shot=(r,crit=false,free=false)=>rolledAttack(bs,{},1,crit,()=>r,free)-bs.baseAtk;
assert.equal(shot(0),24);
assert.equal(shot(0.999),79+24);
assert.equal(shot(0,true),80+25);
assert.equal(shot(0.999,false,true),79);
let rolls=[0,0.999];
assert.equal(rolledAttack(bs,{},0.75,false,()=>rolls.shift()),bs.baseAtk+36);
console.log('OK - 활·화살 독립 변동폭, 치명타, 크기 보정, 무소모 사격');
