'use strict';
// 반복 수집 퀘스트(유페로스 코어: 베스퍼의 기억 → 베스퍼 코어 01)는 보고할 때 재료를 거둔다 (2026-12-31)
const assert = require('assert'), vm = require('vm');
const { extractFunction, html } = require('./_item-effect-harness');
const Q = { swap: { title: '교환', type: 'gather', target: '결정', count: 2, repeatable: true, reward: { items: { 코어: 1 } } }, once: { title: '한 번', type: 'gather', target: '결정', count: 2, reward: { items: { 코어: 1 } } } };
const run = (id, inv) => {
  const ctx = { TUTORIAL_QUESTS: Q, G: { player: { quests: { [id]: { state: 'completable', count: 2 } }, inventory: inv } }, log() {}, notify() {}, continueTutorial() {}, updateUI() {},
    giveQuestReward: q => { inv['코어'] = (inv['코어'] || 0) + q.reward.items['코어']; } };
  vm.createContext(ctx); vm.runInContext(extractFunction(html, 'function handleDialogEnd(questId, branch) {'), ctx); ctx.handleDialogEnd(id, 'complete');
  return [ctx.G.player.quests[id].state, inv];
};
assert.deepStrictEqual(run('swap', { 결정: 5 }), ['available', { 결정: 3, 코어: 1 }]);
assert.deepStrictEqual(run('swap', { 결정: 2 }), ['available', { 코어: 1 }], '다 쓰면 칸이 사라진다');
assert.deepStrictEqual(run('swap', { 결정: 1 }), ['active', { 결정: 1 }], '보고 전에 팔았으면 보상 없음');
assert.deepStrictEqual(run('once', { 결정: 5 }), ['done', { 결정: 5, 코어: 1 }], '한 번짜리 퀘스트는 그대로');
const def = html.slice(html.indexOf('Q_YUN_JUPEROS_CORE: {'), html.indexOf('Q_HUG_MEDICINE: {'));
assert(/type: "gather"/.test(def) && /repeatable: true/.test(def) && /"베스퍼의 기억"/.test(def));
console.log('repeat-gather-quest-smoke OK');
