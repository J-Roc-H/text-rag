'use strict';
// 호문쿨루스 규칙: 원작 능력치 식, 성장 범위, 먹이와 친밀도, 회복, 기술 배우기. 화면 흐름은 homunculus-e2e가 본다.
const assert=require('assert'), fs=require('fs'), path=require('path'), vm=require('vm');
const read=f=>fs.readFileSync(path.join(__dirname,'..','source',f),'utf8').replace(/^﻿/,'');
const DB={homunculus:JSON.parse(read('data/db-homunculus.json')),pets:{constants:{stages:[1,100,250,750,910,1000]},pets:{}}};
const ctx={DB,G:{battles:[]},log:()=>{},recordCombatEvent:()=>{},Date:{now:()=>0}};
vm.createContext(ctx); vm.runInContext(read('companion.js')+'\n'+read('homunculus.js'),ctx);
const plain=o=>JSON.parse(JSON.stringify(o));
const make=(kind,skills={'콜 호문클루스':1})=>{ const p={inventory:{},skills,hp:100,maxHp:100}; ctx.companionNormalize(p); ctx.homunNormalize(p); p.companions.homun=ctx.homunCreate(kind,0); return [p,p.companions.homun]; };

// 태어날 때: 레벨 1, 배고픔 32, 친밀도 21, 표의 기본 능력치
{ const [,h]=make('LIF'), s=ctx.homunStats(h);
  assert.deepStrictEqual([h.lv,h.hunger,h.intimacy,h.hp,h.sp],[1,32,2100,150,40]);
  // STR 17 AGI 20 VIT 15 INT 35 DEX 24
  assert.deepStrictEqual(plain({batk:s.batk,min:s.atkMin,max:s.atkMax,matk:s.matk,def:s.def,mdef:s.mdef,hit:s.hit,flee:s.flee,delay:s.delay,hp:s.hpRegen,sp:s.spRegen}),
    {batk:18,min:18,max:18,matk:84,def:3,mdef:7,hit:25,flee:21,delay:627,hp:4,sp:6}); }
// 레벨업: 경험치가 표의 값을 「넘을 때」 오르고, 성장은 표의 범위 안이며 3레벨마다 1점
for(const kind of Object.keys(DB.homunculus.kinds)) for(const roll of [0,0.999999]){
  const [p,h]=make(kind), k=DB.homunculus.kinds[kind], from=plain(h);
  ctx.homunGainExp(p,50,()=>roll); assert.strictEqual(h.lv,1); ctx.homunGainExp(p,1,()=>roll); assert.strictEqual(h.lv,2);
  const edge=roll?k.growMax:k.growMin;
  assert.strictEqual(h.maxHp-from.maxHp,edge.hp); assert.strictEqual(h.maxSp-from.maxSp,edge.sp);
  for(const s of ['str','agi','vit','int','dex','luk']) assert.strictEqual(h.stat[s]-from.stat[s],Math.floor(edge[s]/10)*10);
  ctx.homunGainExp(p,1e9,()=>roll); assert.deepStrictEqual([h.lv,h.points,h.exp],[99,33,0]);
}
// 먹이: 25까지 내려가면 하나 먹고 10 오른다. 먹이가 없으면 친밀도는 멈추고 떠나지 않는다
{ const [p,h]=make('FILIR'); p.inventory.가렛=100;
  ctx.homunAdvance(p,7*60000); assert.deepStrictEqual([h.hunger,h.intimacy,p.inventory.가렛],[35,2200,99]);
  ctx.homunAdvance(p,67*60000); assert.strictEqual(p.inventory.가렛,93);
  p.inventory={}; const was=h.intimacy; ctx.homunAdvance(p,1e10); assert.deepStrictEqual([h.hunger,h.intimacy,h.state],[0,was,'active']);
  // 나눠 흘려도 한 번에 흘려도 같다
  const run=step=>{ const [q,x]=make('FILIR'); q.inventory.가렛=100; for(let t=step;t<=3600000;t+=step) ctx.homunAdvance(q,t); return [x.hunger,x.intimacy,q.inventory.가렛]; };
  assert.deepStrictEqual(run(1000),run(3600000)); }
// 자연 회복: HP 2초·SP 4초. 나눠 흘려도 같고, 쉬거나 쓰러지면 멈춘다
{ const run=step=>{ const [p,h]=make('AMISTR'); h.hp=10; h.sp=0; for(let t=step;t<=12000;t+=step) ctx.homunPass(p,t); return [h.hp,h.sp]; };
  assert.deepStrictEqual(run(500),run(12000)); assert(run(500)[0]>10);
  const [p,h]=make('AMISTR'); h.hp=10; h.state='rest'; ctx.homunPass(p,60000); assert.strictEqual(h.hp,10); }
// 기술: 앞 기술·포인트·진화·친밀도 조건
{ const [p,h]=make('FILIR'); h.points=20;
  assert(!ctx.homunLearn(p,'HFLI_FLEET')); for(let i=0;i<3;i++) assert(ctx.homunLearn(p,'HFLI_MOON')); assert(ctx.homunLearn(p,'HFLI_FLEET'));
  assert(!ctx.homunLearn(p,'HFLI_SBR44')); h.evolved=true; assert(!ctx.homunLearn(p,'HFLI_SBR44')); h.intimacy=91000; assert(ctx.homunLearn(p,'HFLI_SBR44'));
  assert.strictEqual(h.points,15); assert(!ctx.homunLearn(p,'HLIF_HEAL')); }
// 진화: 친밀도 911과 돌이 모두 있어야 하고 한 번뿐
{ const [p,h]=make('VANILMIRTH'); p.inventory['현자의 돌']=2; h.intimacy=91099; assert(!ctx.homunEvolve(p)); h.intimacy=91100; assert(ctx.homunEvolve(p)); assert(!ctx.homunEvolve(p)); assert.strictEqual(p.inventory['현자의 돌'],1); }
// 전승하거나 스킬을 초기화하면 사라지지 않고 쉰다
{ const [p,h]=make('LIF'); p.skills={}; assert.strictEqual(ctx.homunActive(p),null); ctx.homunAdvance(p,1e9); assert.strictEqual(h.hunger,32); p.skills={'콜 호문클루스':1}; assert.strictEqual(ctx.homunActive(p),h); }
// 망가진 저장은 지우고, 온전한 저장은 그대로 둔다
{ const [p,h]=make('LIF'); const was=JSON.stringify(h); ctx.homunNormalize(p); assert.strictEqual(JSON.stringify(h),was); p.companions.homun={kind:'없는종'}; ctx.homunNormalize(p); assert.strictEqual(p.companions.homun,null); }
console.log('homunculus-smoke: OK');
