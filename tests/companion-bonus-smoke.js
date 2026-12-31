'use strict';
// 펫 2단계 — 절친 보너스 (계획_펫2단계_v0.1 작업 4). 실제 calcStats()로 펫 유무 차이를 재고, 원작 pet_db.yml을 따로 읽어 대조한다.
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { runCalcStats, makePlayer, makeDB } = require('./_item-effect-harness.js');
const ROOT = path.join(__dirname, '..', 'source');
const petsDb = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'db-pets.json'), 'utf8'));
const PETS = petsDb.pets;
const db = Object.assign(makeDB({}), { pets: petsDb });
global.DB = db; global.log = () => {}; global.notify = () => {};
vm.runInThisContext(fs.readFileSync(path.join(ROOT, 'companion.js'), 'utf8'));

function stats(key, intimacy, extra) {
  const p = Object.assign(makePlayer({}), { inventory: {}, quests: {} }, extra);
  companionNormalize(p);
  if (key) p.companions.pet = { key, intimacy, hunger: 50, lastAt: 0, equip: null, starter: false };
  return runCalcStats(db, { player: p, currentMap: '' });
}
const base = stats(null);
{ // bonus_at_loyal: 909에는 없고 910부터 원작 수치
  assert.strictEqual(stats('PORING', 909).luk, base.luk);
  assert.strictEqual(stats('PORING', 910).luk, base.luk + 2);
  assert.strictEqual(stats('PECOPECO', 910).maxHp, base.maxHp + 150);
}
{ // negative_values
  assert.strictEqual(stats('HUNTER_FLY', 1000).flee, base.flee - 5);
  assert.strictEqual(stats('SPORE', 1000).hit, base.hit + 5);
}
{ // egg_gives_none
  const p = Object.assign(makePlayer({}), { inventory: {}, quests: {} });
  companionNormalize(p);
  p.companions.eggs.push({ key: 'PORING', intimacy: 1000, hunger: 50, equip: null, starter: false });
  assert.strictEqual(runCalcStats(db, { player: p, currentMap: '' }).luk, base.luk);
}
{ // accessory_no_stats
  const p = Object.assign(makePlayer({}), { inventory: {}, quests: {} });
  companionNormalize(p);
  p.companions.pet = { key: 'LUNATIC', intimacy: 300, hunger: 50, lastAt: 0, equip: '실크 리본', starter: false };
  const s = runCalcStats(db, { player: p, currentMap: '' });
  assert.deepStrictEqual([s.crit, s.atk, s.maxHp, s.hardDef], [base.crit, base.atk, base.maxHp, base.hardDef]);
}
{ // ledger_has_pet · 지원하지 못한 원작 보너스는 숨기지 않는다
  const s = stats('PORING', 950), row = s.itemEffects.ledger.find((e) => e.sourceType === 'pet' && e.key === 'luk');
  assert.strictEqual(row.source, '펫 포링'); assert.strictEqual(row.value, 2);
  assert(stats('BON_GUN', 950).itemEffects.unsupported.some((u) => u.label === '기절 저항'));
}
{ // 비율식 공격 속도: 쁘띠 +1% = 공격 간격 1% 감소
  const s = stats('PETIT', 950);
  assert.strictEqual(s.aspdDelay, Math.floor(base.aspdDelay * 0.99));
  assert.strictEqual(s.itemEffects.unsupported.length, 0);
}
{ // 맵형·면역·흡혈
  assert.strictEqual(stats('POPORING', 950).cardElemReduce['독속성'], 10);
  assert.strictEqual(stats('IMP', 950).cardElemAtk['화속성'], 2);
  assert(stats('NIGHTMARE_TERROR', 950).cardImmune.includes('sleep'));
  assert(stats('SUCCUBUS', 950).itemEffects.events.onHit.some((e) => e.kind === 'hpDrain' && e.rate === 0.05 && e.pct === 0.05));
}
{ // all_match_original: 원본 yml을 변환 도구와 따로 읽어, 수치 구문 하나하나가 bonus 또는 bonusUnsupported에 그대로 있는지 본다
  const FIELD = { bstr: 'str', bagi: 'agi', bvit: 'vit', bint: 'int', bdex: 'dex', bluk: 'luk', batk: 'atk', bdef: 'def', bmdef: 'mdef', bhit: 'hit',
    bflee: 'flee', bcritical: 'crit', bflee2: 'perfectFlee', bmaxhp: 'maxHp', bmaxsp: 'maxSp', bmaxhprate: 'maxHpPct', bmaxsprate: 'maxSpPct',
    bhprecovrate: 'hpRegenPct', bsprecovrate: 'spRegenPct', batkrate: 'atkPct', bmatkrate: 'matkPct', baspdrate: 'aspdRatePct' };
  const yml = fs.readFileSync(path.join(ROOT, 'reference', 'rathena-pre-re', 'pet_db.yml'), 'utf8').replace(/^#.*$/gm, '').split(/\n  - Mob: /).slice(1);
  let checked = 0;
  for (const block of yml) {
    const key = block.split(/\r?\n/)[0].trim(), d = PETS[key];
    if (!d) continue;
    assert(!/Script:/.test(block) || /PET_INTIMATE_LOYAL/.test(block) || !/bonus/.test(block), `${key}: 절친 조건이 아님`);
    const simple = [...block.matchAll(/\bbonus (\w+),\s*(-?\d+);/g)], lefts = (d.bonusUnsupported || []).join(';');
    for (const [, name, v] of simple) {
      const f = FIELD[name.toLowerCase()];
      if (f) assert.strictEqual((d.bonus || {})[f], Number(v), `${key} ${name}`);
      else assert(lefts.includes(name), `${key} ${name} 누락`);
      checked++;
    }
    assert.strictEqual(Object.keys(d.bonus || {}).filter((k) => Object.values(FIELD).includes(k)).length, simple.filter((x) => FIELD[x[1].toLowerCase()]).length, `${key}: 원작에 없는 보너스`);
  }
  assert(checked >= 60, `대조한 구문 ${checked}개`);
}
console.log('companion-bonus-smoke OK');
