'use strict';
// 아직 열지 않은 스킬(deferred)은 배우지 못하고, 이미 배운 세이브는 쓴 포인트를 돌려받는다.
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { extractFunction, html } = require('./_item-effect-harness');

const SRC = fs.readFileSync(path.join(__dirname, '..', 'source', 'companion.js'), 'utf8');
const DEFERRED = ['생명 윤리', '안식', '콜 호문클루스', '리저렉션 호문클루스'];

function env() {
  const logs = [];
  const skills = { '파머시': { job: 'JOB_ALC', maxLv: 10 } };
  DEFERRED.forEach((n) => { skills[n] = { job: 'JOB_ALC', maxLv: n === '리저렉션 호문클루스' ? 5 : 1, deferred: 'homunculus' }; });
  const ctx = { DB: { skills, pets: { constants: {}, pets: {} } }, log: (m) => logs.push(String(m)), notify: () => {} };
  vm.createContext(ctx);
  vm.runInContext(SRC, ctx);
  return { ctx, logs };
}

// 호문쿨루스가 열려 미룬 스킬은 없다. 환불 경로는 앞으로 미룰 스킬을 위해 남아 있다
assert(!/ deferred:"/.test(html), '미룬 스킬이 남아 있음');

// wiring: 학습·스킬 창·에디터 MAX 모두 deferred를 건너뛴다
{
  const up = extractFunction(html, 'function upgradeSkill(name){');
  const allowed = new Function(extractFunction(html,'function skillInJobs(')+';return skillInJobs;')();
  const jobs = new Set(['JOB_ALC']);
  assert(!allowed({job:'JOB_ALC',deferred:true},jobs));
  assert(allowed({job:'JOB_ALC'},jobs));
  assert(up.includes('if(!skillInJobs(sk,jobs)) return;'));
  assert(html.includes('filter(sn=>skillInJobs(DB.skills[sn],tabJobSet))'));
  assert(extractFunction(html,'function editorMaxSkills(').includes('if (sk.deferred) return;'));
}

// refund_once: 쓴 포인트 환불, 토글·핫바·상태 아이콘 정리, 두 번 불러도 한 번만
{
  const { ctx, logs } = env();
  const p = {
    skillPoints: 2,
    skills: { '파머시': 5, '생명 윤리': 1, '안식': 1, '콜 호문클루스': 1, '리저렉션 호문클루스': 3 },
    skillToggles: { '콜 호문클루스': true, '파머시': true },
    hotbar: { Q: { type: 'skill', name: '콜 호문클루스' }, W: { type: 'skill', name: '파머시' }, E: { type: 'item', name: '안식' } },
    statusEffects: { homunculus: { turns: 999, atk: 10 }, blessing: { turns: 3 } },
    inventory: {},
  };
  ctx.companionNormalize(p);
  assert.strictEqual(p.skillPoints, 2 + 6);
  assert.deepStrictEqual(JSON.parse(JSON.stringify(p.skills)), { '파머시': 5 });
  assert.deepStrictEqual(JSON.parse(JSON.stringify(p.skillToggles)), { '파머시': true });
  assert.deepStrictEqual(Object.keys(p.hotbar).sort(), ['E', 'W'], '스킬 슬롯만 비우고 같은 이름의 아이템 슬롯은 둔다');
  assert(!p.statusEffects.homunculus && p.statusEffects.blessing);
  assert.strictEqual(p.companions.refundNotice.points, 6);

  ctx.companionNormalize(p);
  assert.strictEqual(p.skillPoints, 8, '멱등');
  assert.strictEqual(logs.length, 0, '세이브 보강 중엔 말하지 않는다');

  ctx.companionShowRefundNotice(p);
  assert.strictEqual(logs.length, 1);
  assert(logs[0].includes('6') && logs[0].includes('콜 호문클루스'), logs[0]);
  assert(!p.companions.refundNotice);
  ctx.companionShowRefundNotice(p);
  assert.strictEqual(logs.length, 1, '알림은 한 번');
}

// nothing_to_refund: 배운 적 없거나 레벨 0이면 알림도 없음
{
  const { ctx } = env();
  const p = { skillPoints: 1, skills: { '파머시': 1, '안식': 0 }, inventory: {} };
  ctx.companionNormalize(p);
  assert.strictEqual(p.skillPoints, 1);
  assert(!('안식' in p.skills));
  assert(!p.companions.refundNotice);
}

console.log('companion-deferred-skills-smoke: OK');
