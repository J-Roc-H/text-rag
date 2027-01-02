'use strict';
// 상자 네 종은 원작 목록의 비중대로, 잡템 설명은 빈 칸 없이 (2027-01-03)
const assert = require('assert'), fs = require('fs'), path = require('path'), vm = require('vm');
const read = f => fs.readFileSync(path.join(__dirname, '..', 'source', f), 'utf8'), data = f => JSON.parse(read(f));
const items = data('data/db-items.json'), boxes = data('data/db-boxes.json'), all = data('reference/rathena-pre-re/item-boxes.json'), ref = all.boxes, monsters = data('data/db-monsters.json'), html = read('template.html');
const near = (a, b) => assert(Math.abs(a - b) < 1e-9, `${a} ${b}`), total = o => Object.values(o).reduce((a, b) => a + b, 0);
assert.deepStrictEqual(Object.entries(ref).map(([k, v]) => [k, v.group, v.list.length]), [['선물상자', 'GIFTBOX', 70], ['오래된 파란 상자', 'BLUEBOX', 1022], ['오래된 보라색 상자', 'VIOLETBOX', 923], ['오래된 빨간 상자', 'REDBOX', 14], ['낡은 카드첩', 'CARDALBUM', 362]]);
for (const [name, { list }] of Object.entries(ref)) {
  const sum = {}; for (const [, , rate, k] of list) if (k) sum[k] = (sum[k] || 0) + rate;
  assert.deepStrictEqual(boxes[name], sum, name); assert.strictEqual(items[name].effect, name === '낡은 카드첩' ? 'cardalbum' : 'treasure');
  for (const k of Object.keys(sum)) assert(items[k], `${name} ${k}`);
  const all = list.reduce((a, x) => a + x[2], 0); assert(total(sum) / all > 0.9, name);
  assert(items[name].desc.includes(`${Object.keys(sum).length}가지`), name);
}
const cut = n => { const i = html.indexOf(`function ${n}(`); return html.slice(i, html.indexOf('\n}', i) + 2); };
const logs = [], ctx = { DB: { items, boxes }, G: { player: { inventory: {} } }, log: m => logs.push(m), josa: () => '을', Math: Object.create(Math) }; vm.createContext(ctx);
vm.runInContext([html.slice(html.indexOf('const TREASURE_WEIGHTS'), html.indexOf('function giveBoxItem')), cut('giveBoxItem'), cut('pickBoxItem'), cut('openTreasureBox'), 'this.pick=pickBoxItem;this.open=openTreasureBox;'].join('\n'), ctx);
// 비중: 0~1을 고르게 훑으면 몫이 목록과 같다
const N = total(boxes['선물상자']), seen = {}; for (let i = 0; i < N; i++) { const k = ctx.pick(boxes['선물상자'], () => (i + .5) / N); seen[k] = (seen[k] || 0) + 1; }
assert.deepStrictEqual(seen, { ...boxes['선물상자'] }); near(seen['선물상자'] / N, 19 / N);
assert(ctx.pick(boxes['선물상자'], () => 1 - 1e-16)); // 끝값에서도 비지 않는다
// 슬롯 있는 장비는 「이름 [슬롯]」으로 들어온다
for (const name of [...Object.keys(ref), '보물상자']) for (let i = 0; i < 300; i++) {
  ctx.G.player.inventory = {}; ctx.open(name); const [k] = Object.keys(ctx.G.player.inventory), base = k.replace(/ \[\d\]$/, '');
  assert(items[base], k); assert.strictEqual(k, items[base].slots > 0 ? `${base} [${items[base].slots}]` : base);
}
// 낡은 카드첩: 카드만, 보스 카드 없이 / 고목나무 가지: 원작 목록의 몬스터만, 보스 없이
for (const k of Object.keys(boxes['낡은 카드첩'])) assert.strictEqual(items[k].type, '카드', k);
for (const k of ['바포메트 카드', '오시리스 카드', '엔젤링 카드', '고스트링 카드']) assert(items[k] && !boxes['낡은 카드첩'][k], k);
{
  const sum = {}; for (const [, , rate, k] of all.branch) if (k) sum[k] = (sum[k] || 0) + rate;
  assert.strictEqual(all.branch.length, 463); assert.deepStrictEqual(boxes['고목나무 가지'], sum);
  for (const k of Object.keys(sum)) assert(monsters[k], k);
  const use = html.slice(html.indexOf("it.effect==='deadbranch'"), html.indexOf("it.effect==='quiver'"));
  assert(/pickBoxItem\(DB\.boxes\[n\]\)/.test(use) && !/G\.battles=\[\]/.test(use) && /isMvp:false/.test(use), '싸우던 몬스터가 사라지면 안 된다');
}
// 잡템 설명
for (const [k, v] of Object.entries(items)) { assert(v.desc && v.desc.trim() && !/알려지지 않은 물건/.test(v.desc), k); assert(v.emoji && v.emoji !== '❓', k); assert(!v._stub, k); }
assert(items['대장장이의 망치'] && !items['장인의 망치']);
console.log('OK - 원작 상자 4종, 카드첩, 고목나무 가지, 잡템 설명');
