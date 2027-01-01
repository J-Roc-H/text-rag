'use strict';
// 적 하나에 보상은 한 번(실제 전투는 kill-reward-e2e): 스킬로 잡아 목록에서 빠진 대상은 공통 처치 구간에서 다시 세지 않는다
const assert = require('assert'), { html } = require('./_item-effect-harness');
const turn = html.slice(html.indexOf('function processTurn(){'), html.indexOf('function playerDown(p,s){'));
assert.strictEqual(turn.split('awardKillReward(p, t, set, s);').length, 3, '대상 보상은 스킬 처치와 공통 처치 두 곳뿐');
assert(turn.includes('if(t.currentHp<=0&&G.battles.includes(t)){'), '공통 처치는 아직 목록에 있는 대상만');
const down = html.slice(html.indexOf('function playerDown(p,s){'));
const saved = down.slice(down.indexOf('.redemptio){'), down.indexOf('resurrectBuff'));
assert(saved.includes('if(G.autoHunt) scheduleTickAspd();'), '희생으로 살아나면 자동 사냥이 이어진다');
console.log('OK - 처치 보상 한 번, 희생 뒤 사냥 계속');
