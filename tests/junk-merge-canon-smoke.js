'use strict';
// 얻을 길이 없던 옛 이름 잡템을 원작 물건으로 합치고, 수집 퀘스트의 대상을 실제로 얻을 수 있는지 (2027-01-02)
const assert = require('assert'), fs = require('fs'), path = require('path'), vm = require('vm');
const read = f => fs.readFileSync(path.join(__dirname, '..', 'source', f), 'utf8'), data = f => JSON.parse(read('data/' + f));
const html = read('template.html'), items = data('db-items.json'), mobs = Object.values(data('db-monsters.json')), npcs = Object.values(data('db-npcs.json')), shops = data('db-shops.json');
const ctx = {}; vm.createContext(ctx);
{ const i = html.indexOf('const ITEM_KEY_ALIASES'); vm.runInContext(html.slice(i, html.indexOf('\n});', i) + 4) + ';this.A = ITEM_KEY_ALIASES;', ctx); }
const mark = html.indexOf('얻을 길이 없던 옛 이름 잡템'), rows = [...html.slice(mark, html.indexOf('"배낭"', mark)).matchAll(/"([^"]+)": "([^"]+)"/g)].map(m => [m[1], m[2]]);
assert.strictEqual(rows.length, 38);
for (const [a, b] of rows) { assert(!items[a], a); assert(items[b], b); assert.strictEqual(ctx.A[a], b); assert(!ctx.A[b], `두 번 바뀐다 ${b}`); }
for (const [a, b] of [['망자의유품', '죽은자의 유품'], ['곰발바닥', '곰의 발바닥']]) assert.strictEqual(ctx.A[a], b); // 더 옛 이름도 한 번에
// 수집 대상: 드롭이나 상점, 아니면 정해진 조사 장소
const got = new Set(mobs.flatMap(m => Object.keys(m.drops || {})).concat(npcs.flatMap(n => n.sells || []), Object.values(shops).flat()));
const wants = [...html.matchAll(/type: ?"gather",\s*target: ?"([^"]+)"/g)].map(m => m[1]).concat([...html.matchAll(/\{ ?item: ?"([^"]+)"(?![^}]*questSource)/g)].map(m => m[1]));
assert(wants.length > 30); for (const k of wants) { assert(items[k], `없는 물건 ${k}`); assert(got.has(k), `얻을 길이 없다 ${k}`); }
// 전직 시험이 말하는 대로 오크 워리어가 준다
assert.strictEqual(wants.filter(k => k === '오크전사의 증표').length, 2); assert.strictEqual(mobs.find(m => m.name === '오크 워리어').drops['오크전사의 증표'], 90);
for (const n of ['오크 레이디', '오크 베이비']) assert(!Object.keys(mobs.find(m => m.name === n).drops).some(k => /증표/.test(k)), n);
console.log(`OK - 합친 잡템 ${rows.length}종, 수집 대상 ${new Set(wants).size}종`);
