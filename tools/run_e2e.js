// 로컬 화면 시험(Playwright e2e) 실행기 — PR 열기 전에 CI와 같은 화면 시험을 돌린다 (2026-12-11).
//
// 처음 한 번 설치 (저장소 폴더에서, PowerShell):
//   npm install --prefix . --no-save --no-package-lock playwright@1.57.0
//   $env:PLAYWRIGHT_BROWSERS_PATH='0'; node node_modules/playwright/cli.js install chromium chromium-headless-shell
// headless:true 시험은 chromium-headless-shell을 쓴다. 없으면 launch가 실패하고, 시험이 먼저 띄운
// http 서버가 안 닫혀 프로세스가 끝나지 않는다 → 아래 TIMEOUT_MS로 끊고 FAIL로 보고한다.
// --prefix . 가 없으면 저장소에 package.json이 없어 npm이 상위 폴더 node_modules에 설치하고,
// 거기 있던 다른 패키지를 「불필요」로 지운다(2026-12-11 Documents\Claude의 pptxgenjs가 지워졌다 복구).
// 브라우저는 node_modules/playwright-core/.local-browsers에 둔다(PLAYWRIGHT_BROWSERS_PATH=0, AppData 아님).
//
// 실행: node tools/run_e2e.js            → tests/*-e2e.js 전부 (빌드 결과 index.html 기준이므로 먼저 python build.py)
//       node tools/run_e2e.js airship    → 이름에 airship이 든 것만
const { spawnSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const filter = process.argv[2] || '';
const tests = fs.readdirSync(path.join(root, 'tests'))
  .filter((f) => /-e2e\.js$/.test(f) && f.includes(filter))
  .sort();
const env = { ...process.env, PLAYWRIGHT_BROWSERS_PATH: '0' };
const TIMEOUT_MS = 5 * 60 * 1000;
let failed = 0;
for (const t of tests) {
  const r = spawnSync(process.execPath, [path.join('tests', t)], { cwd: root, env, encoding: 'utf8', timeout: TIMEOUT_MS });
  if (r.error && r.error.code === 'ETIMEDOUT') r.stderr = `${r.stderr || ''}\n시간 초과(${TIMEOUT_MS / 1000}s) — 강제 종료`;
  const ok = r.status === 0;
  if (!ok) failed++;
  const tail = ((r.stdout || '') + (r.stderr || '')).trim().split('\n').slice(ok ? -1 : -15).join('\n');
  console.log(`${ok ? 'PASS' : 'FAIL'} ${t}\n  ${tail.replace(/\n/g, '\n  ')}`);
}
console.log(`${tests.length - failed}/${tests.length} e2e passed`);
process.exit(failed ? 1 : 0);
