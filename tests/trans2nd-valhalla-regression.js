'use strict';
// 전승 2차 전직 원작 규칙(2026-12-11): 발할라의 직업별 NPC · 시험 없음 · 하이 1차 Job Lv 40 ·
// 전승 전 2차 직업과 같아야 함 · 스킬 포인트 소진. 옛 길드장은 하이 1차를 발할라로 안내만 한다.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const src = fs.readFileSync('source/template.html', 'utf8');
const npcs = JSON.parse(fs.readFileSync('source/data/db-npcs.json', 'utf8'));
function fn(name) {
  const start = src.indexOf(`function ${name}(`), open = src.indexOf('{', start); let depth = 0;
  assert(start >= 0, name);
  for (let i = open; i < src.length; i++) {
    if (src[i] === '{') depth++;
    if (src[i] === '}' && --depth === 0) return src.slice(start, i + 1);
  }
  throw Error(name);
}
const ctx = { DB: { jobCode: { JOB_BS: '블랙스미스', JOB_AM: '알케미스트' } }, normalizeJob: (n) => n, josa: () => '가' };
vm.createContext(ctx);
const qs = src.indexOf('const JOB_QUESTS = {');
vm.runInContext(src.slice(qs, src.indexOf('// ── 전직 퀘스트 엔진', qs)), ctx);
for (const name of ['transPrev2ndJob', 'transJobBlockReason', 'transValhallaHint', 'getJobQuestId']) vm.runInContext(fn(name), ctx);
vm.runInContext('globalThis.T={JOB_QUESTS,NPC_JOB_QUEST_MAP,TRANS2ND_ENTRY_JOB}', ctx);
const { JOB_QUESTS, NPC_JOB_QUEST_MAP, TRANS2ND_ENTRY_JOB } = ctx.T;

const trans = Object.entries(JOB_QUESTS).filter(([id]) => id.startsWith('job3_'));
assert.equal(trans.length, 13);
for (const [id, q] of trans) {
  assert.equal(q.reqJobLv, 40, `${id} Job Lv 40`);
  assert.equal(q.steps.map((s) => s.type).join('/'), 'dialog/reward', `${id} 시험 없음`);
  assert(q.npc.startsWith('발할라의 '), `${id} 발할라 NPC`);
  assert.equal(npcs[q.npc] && npcs[q.npc].map, '발할라', `${id} NPC가 발할라에 있음`);
  assert.equal(npcs[q.npc].targetClass, q.targetJob);
  const high = TRANS2ND_ENTRY_JOB[q.reqJob];
  assert.equal(ctx.getJobQuestId(q.npc, high), id, `${id} 하이 1차 경로`);
  assert.equal(ctx.getJobQuestId(q.npc, q.reqJob), id, `${id} 비전승자 안내 경로`);
  for (const [npc, m] of Object.entries(NPC_JOB_QUEST_MAP)) if (npc !== q.npc) assert(!Object.values(m).includes(id), `${id}는 ${npc}에 없음`);
}
const ws = JOB_QUESTS.job3_whitesmith, cr = JOB_QUESTS.job3_creator;
const p = { job: '상인 하이', jobLv: 40, rebirth: true, skillPoints: 0, prev2ndJobCode: 'JOB_BS' };
assert.equal(ctx.transJobBlockReason(ws, p), '');
assert.match(ctx.transJobBlockReason(cr, p), /블랙스미스였던 자는 크리에이터/);
assert.match(ctx.transJobBlockReason(ws, { ...p, skillPoints: 3 }), /남은 포인트: 3/);
assert.equal(ctx.transJobBlockReason(ws, { ...p, skillPoints: 3, editorFlags: { skipJobReq: true } }), '');
// 옛 세이브: 기록이 없으면 전승 전에 마친 2차 전직 퀘스트로 본다
const old = { job: '상인 하이', rebirth: true, skillPoints: 0, jobQuests: { job2_alchemist: { state: 'done' }, job2_blacksmith: { state: 'failed' } } };
assert.match(ctx.transJobBlockReason(ws, old), /알케미스트였던 자/);
assert.equal(ctx.transJobBlockReason(cr, old), '');
assert.equal(ctx.transJobBlockReason(ws, { job: '상인 하이', rebirth: true }), '', '근거 없으면 제한 없음');
// 길드장은 하이 1차를 발할라로 안내
assert.match(ctx.transValhallaHint('대장장이 조합장', { job: '상인 하이', rebirth: true }), /발할라/);
assert.equal(ctx.transValhallaHint('대장장이 조합장', { job: '상인', rebirth: false }), '');
assert(/p\.prev2ndJobCode = myCode/.test(fn('performRebirth')), '전승 때 전 2차 직업 기록');
console.log('trans2nd-valhalla-regression: OK (13 Valhalla NPCs, original conditions)');
