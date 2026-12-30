// 출현 전후 비교 (2026-12-11) — 권역을 원작 맵으로 바꾼 뒤 PR 전에 돌린다.
// 기준 git 참조(기본 origin/main)와 지금 작업 폴더를 같은 맵 설치 순서(template.html의 실제 함수)로 펼쳐
//   ① 어느 맵에도 안 나오게 된 몬스터(MVP 포함)  ② 새로 나오게 된 몬스터
//   ③ 그 결과 드롭하는 몬스터가 하나도 없게 된 아이템(카드 포함 — 획득처 소실)
// 을 출력한다. 파일은 고치지 않는다. 사라짐·획득처 소실이 있으면 종료 코드 1.
// 사라진 몬스터가 있고 볼트 DB 경로(TEXTRAG_VAULT_DB 또는 --vault-db)가 있으면 tools/origin_spawn_check.py로
// 원작 출현처(원작 출현 있음·리뉴얼 전용·출현 파일 없음)를 붙여 보인다(2026-12-12).
// 사용: node tools/spawn_diff.js [기준 참조] [--vault-db <볼트>/02_Dev/App/Text_Rag/데이터베이스]
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.resolve(__dirname, '..');
const argv = process.argv.slice(2);
const vdIdx = argv.indexOf('--vault-db');
const vaultDb = vdIdx >= 0 ? argv.splice(vdIdx, 2)[1] : process.env.TEXTRAG_VAULT_DB;
const ref = argv[0] || 'origin/main';
// db-map-groups는 옛 압축 묶음(2026-12-12 모두 원작 맵으로 바꿔 삭제) — 그 전 기준 참조에만 있다
const DATA = ['db-maps', 'db-map-groups', 'db-map-spawns', 'db-map-connections', 'db-prt-pilot', 'db-monsters'];
const OPTIONAL = new Set(['db-map-groups']);

function extractFunction(src, marker) {
  const s = src.indexOf(marker);
  if (s < 0) throw new Error(`marker not found: ${marker}`);
  let depth = 0, i = src.indexOf('{', s);
  for (; i < src.length; i++) { if (src[i] === '{') depth++; else if (src[i] === '}' && --depth === 0) break; }
  return src.slice(s, i + 1);
}
function constBlock(src, name) {
  const s = src.indexOf(`const ${name} = Object.freeze(`);
  if (s < 0) throw new Error(`const not found: ${name}`);
  return src.slice(s, src.indexOf('});', s) + 3);
}

// read(rel) -> 파일 문자열. 기준 참조는 git show, 지금은 작업 폴더
function expand(read) {
  const html = read('source/template.html');
  const DB = {};
  DATA.forEach((n) => {
    let text;
    try { text = read(`source/data/${n}.json`); } catch (e) { if (OPTIONAL.has(n)) return; throw e; }
    DB[n] = JSON.parse(text.replace(/^﻿/, ''));
  });
  const ctx = { DB: { maps: DB['db-maps'], mapGroups: DB['db-map-groups'], mapSpawns: DB['db-map-spawns'],
    mapConnections: DB['db-map-connections'], prtPilot: DB['db-prt-pilot'], monsters: DB['db-monsters'] } };
  vm.createContext(ctx);
  const groups = html.includes('function installMapGroups(){');
  const fns = ['function rebuildMapIndex(){', 'function getMap(ref){', 'function mapKey(ref){', ...(groups ? ['function installMapGroups(){'] : []),
    'function installMapSpawns(){', 'function installMapConnections(){', 'function pilotLevel(ids, weights){', 'function installPilotMaps(){'];
  vm.runInContext([constBlock(html, 'MAP_LEGACY_ALIASES'), constBlock(html, 'PILOT_LEGACY_MAP'), ...fns.map((f) => extractFunction(html, f)),
    // loadDB와 같은 순서로(기준 참조가 예전 순서여도 출현 결과는 같다 — 연결 규칙은 출현에 영향 없음)
    (groups ? 'installMapGroups(); rebuildMapIndex(); ' : '') + 'installMapSpawns(); rebuildMapIndex(); installPilotMaps(); rebuildMapIndex(); installMapConnections(); rebuildMapIndex();',
  ].join('\n'), ctx);
  const where = {};
  Object.entries(ctx.DB.maps).forEach(([k, m]) => {
    if (!m || typeof m !== 'object') return;
    (m.monsters || []).concat(m.mvpPool || (m.hasMvp ? [m.hasMvp] : [])).forEach((id) => { (where[id] = where[id] || new Set()).add(m.displayName || k); });
  });
  const sources = {};   // 아이템 -> 출현하는 몬스터 이름들
  Object.keys(where).forEach((id) => {
    const mon = ctx.DB.monsters[id];
    Object.keys((mon && mon.drops) || {}).forEach((item) => { (sources[item] = sources[item] || new Set()).add(mon.name); });
  });
  return { where, sources, monsters: ctx.DB.monsters };
}

const git = (rel) => execFileSync('git', ['show', `${ref}:${rel}`], { cwd: root, encoding: 'utf8', maxBuffer: 1 << 28 });
const disk = (rel) => fs.readFileSync(path.join(root, rel), 'utf8');
const before = expand(git), after = expand(disk);
const name = (id) => ((after.monsters[id] || before.monsters[id] || {}).name || '?');

const lost = Object.keys(before.where).filter((id) => !after.where[id]);
const gained = Object.keys(after.where).filter((id) => !before.where[id]);
const lostItems = Object.keys(before.sources).filter((item) => !after.sources[item]).sort();

console.log(`기준 ${ref} → 작업 폴더`);
console.log(`사라진 몬스터 ${lost.length}`);
lost.forEach((id) => console.log(`  - ${id} ${name(id)} (전: ${[...before.where[id]].join(', ')})`));
if (lost.length) {
  if (!vaultDb) console.log('  (원작 출현처 확인: --vault-db 또는 TEXTRAG_VAULT_DB 지정)');
  else {
    console.log('  원작 출현처:');
    process.stdout.write(execFileSync('python', [path.join(__dirname, 'origin_spawn_check.py'), '--vault-db', vaultDb, ...lost],
      { cwd: root, encoding: 'utf8', env: { ...process.env, PYTHONUTF8: '1' } }));
  }
}
console.log(`새로 나온 몬스터 ${gained.length}`);
gained.forEach((id) => console.log(`  + ${id} ${name(id)} (${[...after.where[id]].slice(0, 4).join(', ')})`));
console.log(`획득처가 없어진 드롭 ${lostItems.length}`);
lostItems.forEach((item) => console.log(`  - ${item} (전: ${[...before.sources[item]].join(', ')})`));
process.exit(lost.length || lostItems.length ? 1 : 0);
