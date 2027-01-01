'use strict';
// 지운 상수를 다른 곳에서 아직 쓰고 있지 않은지. 장착 표를 정리하며 업적이 쓰던 JOB_TIER를 지워 게임이 멈춘 적이 있다 (2027-01-01)
const assert = require('assert'), fs = require('fs'), path = require('path'), vm = require('vm');
const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
const js = [...html.matchAll(/<script(?![^>]*application\/json)[^>]*>([\s\S]*?)<\/script>/g)].map(m => m[1]).join('\n');
const code = js.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '').replace(/\s\/\/ .*$/gm, '').replace(/'(?:\\.|[^'\\\n])*'|"(?:\\.|[^"\\\n])*"/g, "''");
const missing = src => [...new Set([...src.matchAll(/(?<![\w$.])[A-Z][A-Z0-9]*(?:_[A-Z0-9]+)+(?![\w$])(?!\s*:)/g)].map(m => m[0]))]
  .filter(n => !new RegExp(`(?:\\b(?:const|let|var|function)\\s+|window\\.|,\\s*)${n}\\s*[=(]|typeof ${n}\\b`).test(src));
assert.deepStrictEqual(missing(code), []);
assert.deepStrictEqual(missing(code.replace(/const JOB_TIER\s*=/, 'const X =')), ['JOB_TIER'], '이 시험이 실제로 잡아내는지');

// 업적 「2차 전직 완료」는 전승 1차 직업도 1차로 본다
const a = js.indexOf('const JOB_TIER'), line = js.match(/\{ id: "job2".*\},/)[0];
const codes = JSON.parse(html.match(/id="db-job-code"[^>]*>([\s\S]*?)<\/script>/)[1]);
const ctx = { normalizeJob: x => x, JOB_NAME2CODE: Object.fromEntries(Object.entries(codes).map(([c, n]) => [n, c])) }; vm.createContext(ctx);
vm.runInContext(js.slice(a, js.indexOf('};', a) + 2) + ';this.req=[' + line + '][0].req;', ctx);
assert.deepStrictEqual(['노비스', '소드맨', '소드맨 하이', '기사', '로드나이트'].map(job => ctx.req({ job })), [false, false, false, true, true]);
console.log('OK - 정의되지 않은 상수 없음, 2차 전직 업적');
