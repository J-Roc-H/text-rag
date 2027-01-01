'use strict';
// 수집 의뢰와 전직 시험의 수집 단계는 보고할 때 재료를 건넨다
const assert = require('assert'), vm = require('vm');
const { extractFunction, html } = require('./_item-effect-harness');
const fns = ['function questItems(q) {', 'function takeQuestItems(p, items) {', 'function questReportReady(questId) {', 'function showDialogModal(questId, branch) {', 'function handleDialogEnd(questId, branch) {', 'function goToNextJobQuestStep(questId, q, jq) {'].map(s => extractFunction(html, s)).join('\n');
const r = { items: { 코어: 1 } };
const Q = {
  swap: { title: '교환', type: 'gather', target: '결정', count: 2, repeatable: true, reward: r, dialog_complete: [{}] },
  once: { title: '한 번', type: 'gather', target: '결정', count: 2, reward: r, dialog_complete: [{}] },
  multi: { title: '여럿', type: 'gather_multi', targets: [{ item: '결정', count: 2 }, { item: '꽃', count: 3 }], reward: r, dialog_complete: [{}] },
  keep: { title: '튜토리얼', type: 'gather', target: '결정', count: 2, keepItems: true, reward: r, dialog_complete: [{}] },
  hunt: { title: '사냥', type: 'kill', target: '결정', count: 2, reward: r, dialog_complete: [{}] },
};
const make = (id, inv) => {
  const ctx = { shown: 0, logs: [], _dialogState: {}, TUTORIAL_QUESTS: Q, G: { player: { quests: { [id]: { state: 'completable', count: 2 } }, inventory: inv } }, log: m => ctx.logs.push(m), notify() {}, continueTutorial() {}, updateUI() {}, renderDialogNode() { ctx.shown++; }, showJobQuestDialog() {}, processJobQuestStep() {},
    giveQuestReward: q => { inv['코어'] = (inv['코어'] || 0) + q.reward.items['코어']; } };
  vm.createContext(ctx); vm.runInContext(fns, ctx); return ctx;
};
const run = (id, inv) => { const c = make(id, inv); c.handleDialogEnd(id, 'complete'); return [c.G.player.quests[id].state, inv]; };
assert.deepStrictEqual(run('swap', { 결정: 5 }), ['available', { 결정: 3, 코어: 1 }]);
assert.deepStrictEqual(run('swap', { 결정: 2 }), ['available', { 코어: 1 }], '다 쓰면 칸이 사라진다');
assert.deepStrictEqual(run('swap', { 결정: 1 }), ['active', { 결정: 1 }], '보고 전에 팔았으면 보상 없음');
assert.deepStrictEqual(run('once', { 결정: 5 }), ['done', { 결정: 3, 코어: 1 }], '한 번짜리도 건넨다');
assert.deepStrictEqual(run('once', {}), ['active', {}]);
assert.deepStrictEqual(run('multi', { 결정: 2, 꽃: 5 }), ['done', { 꽃: 2, 코어: 1 }]);
assert.deepStrictEqual(run('multi', { 결정: 9, 꽃: 2 }), ['active', { 결정: 9, 꽃: 2 }], '하나라도 모자라면 아무것도 걷지 않는다');
assert.deepStrictEqual(run('keep', { 결정: 5 }), ['done', { 결정: 5, 코어: 1 }], '튜토리얼은 모은 것을 남긴다');
assert.deepStrictEqual(run('hunt', { 결정: 5 }), ['done', { 결정: 5, 코어: 1 }], '사냥 의뢰는 가방을 건드리지 않는다');
// 모자라면 감사 인사 대화가 열리기 전에 되돌리고 무엇이 모자란지 알린다
let c = make('multi', { 결정: 2, 꽃: 1 }); c.showDialogModal('multi', 'complete');
assert.deepStrictEqual([c.shown, c.G.player.quests.multi.state], [0, 'active']); assert(/꽃 2개/.test(c.logs[0]) && !/결정/.test(c.logs[0]), c.logs[0]);
c = make('multi', { 결정: 2, 꽃: 3 }); c.showDialogModal('multi', 'complete'); assert.strictEqual(c.shown, 1); assert.deepStrictEqual(c.G.player.inventory, { 결정: 2, 꽃: 3 }, '대화가 끝나야 건넨다');
// 전직 시험의 수집 단계: 다음 단계로 넘어갈 때 한 번만 걷는다
c = make('once', { 붕대: 7 }); const jq = { step: 0, stepData: { count: 7 } }, job = { steps: [{ type: 'gather', target: '붕대', count: 5 }, { type: 'quiz' }, { type: 'reward' }] };
c.goToNextJobQuestStep('j', job, jq); c.goToNextJobQuestStep('j', job, jq); assert.deepStrictEqual([jq.step, c.G.player.inventory], [2, { 붕대: 2 }]);
// 실제 의뢰 중 재료를 남기는 것은 튜토리얼 하나뿐이다
assert.strictEqual((html.match(/keepItems: true/g) || []).length, 1); assert(/tut_03: \{[\s\S]{0,900}keepItems: true/.test(html));
const def = html.slice(html.indexOf('Q_YUN_JUPEROS_CORE: {'), html.indexOf('Q_HUG_MEDICINE: {'));
assert(/type: "gather"/.test(def) && /repeatable: true/.test(def) && /"베스퍼의 기억"/.test(def));
console.log('repeat-gather-quest-smoke OK');
