'use strict';
// 모든 액티브·버프 스킬의 SP 소모가 레벨마다 원작과 같은지 (2027-01-01)
const assert = require('assert'), fs = require('fs'), { html } = require('./_item-effect-harness');
const ref = JSON.parse(fs.readFileSync('source/reference/rathena-pre-re/skill-sp.json', 'utf8')), seen = new Set();
// 로컬에서 추가한 전승 스킬도 전 레벨을 검사한다.
const advanced={'쉴드 체인':[28,31,34,37,40],'더블 캐스팅':[40,45,50,55,60],'샤프 슈팅':[18,21,24,27,30],
  '애로우 발칸':[12,14,16,18,20,22,24,26,28,30],'아숨프티오':[20,30,40,50,60],'정신구 한꺼번에 모으기':[20],
  '소울 브레이커':[20,20,20,20,20,30,30,30,30,30],'맥시멈 오버 트러스트':Array(5).fill(15),'애시드 데몬스트레이션':Array(10).fill(30)};
assert.match(html,/"육합권":\{ rank:1, job:"JOB_MNK", type:"패시브".*?spCost:0/);
const G = {}, encoreCost = () => 1; // 앵콜 자체는 1, 실제 값은 마지막 노래의 절반(song-buff-canon-smoke)
const row = /^ *,?\s*"([^"\n]+)":\s*\{ rank:\d, ?job:"\w+", ?type:"([^"]+)"([^\n]*)/gm;
for (let m; (m = row.exec(html));) {
  const [, name, type, rest] = m; if (type === '패시브') continue;
  const max = Number(rest.match(/maxLv:(\d+)/)[1]), sp = eval(rest.match(/spCost:((?:\(l\)=>)?.*?), ?\w+:/)[1]);
  seen.add(name);
  const got = Array.from({ length: max }, (_, i) => (typeof sp === 'function' ? sp(i + 1) : sp));
  assert(got.every(n => Number.isInteger(n) && n >= 0), `${name} ${got}`);
  if (typeof sp === 'function') assert(sp(max + 1) >= 0, `최대 레벨을 넘으면 값이 없다 ${name}`);
  if(advanced[name]){assert.deepStrictEqual(got,advanced[name],name);continue;}
  if (ref.own[name]) continue;
  assert(ref.skills[name], `기준표에 없는 스킬 ${name}`); assert.deepStrictEqual(got, ref.skills[name][1], name);
}
assert.deepStrictEqual([...seen].sort(), Object.keys(ref.skills).concat(Object.keys(ref.own).filter(n=>n!=='육합권'),Object.keys(advanced)).sort());
assert(seen.size === 230 && Object.keys(ref.own).length === 4);
console.log('OK - 스킬 SP', Object.keys(ref.skills).length, '종 원작과 일치');
