import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { arrange } from '../public/layout.js';

const box = (more = {}) => ({ kind: 'step', parent: '', x: 0, y: 0, w: 192, h: 56, ...more });
const run = (boxes, pairs) => arrange(new Map(Object.entries(boxes)), new Map(pairs.map(([a, b]) => [a + b, { a, b }])));
const hit = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
const holds = (g, n) => n.x >= g.x && n.y >= g.y && n.x + n.w <= g.x + g.w && n.y + n.h <= g.y + g.h;
// Boxes at the same level never overlap, and a group surrounds what it holds.
function check(boxes) {
  const list = [...boxes.values()]; for (const [i, a] of list.entries()) for (const b of list.slice(i + 1)) if (a.parent === b.parent) assert.ok(!hit(a, b), 'overlap');
  for (const n of list) { assert.ok(Number.isFinite(n.x) && Number.isFinite(n.y)); if (boxes.has(n.parent)) assert.ok(holds(boxes.get(n.parent), n), 'outside its group') }
}
test('the example, with a group and a loop', () => {
  const c = JSON.parse(fs.readFileSync(new URL('../example.json', import.meta.url))), { boxes, paths } = arrange(new Map(Object.entries(c.nodes)), new Map(Object.entries(c.links)));
  check(boxes); assert.equal(boxes.size, 8); assert.notEqual(paths.get('l5'), 'auto'); const y = id => boxes.get(id).y; assert.ok(y('start') < y('draft') && y('draft') < y('rev') && y('rev') < y('ok') && y('ok') < y('pub') && y('pub') < y('done'));
});
test('a box sits below everything that leads to it', () => {
  const { boxes, paths } = run({ a: box(), b: box(), c: box(), d: box() }, [['a', 'd'], ['a', 'b'], ['b', 'c'], ['c', 'd']]);
  check(boxes); assert.ok(boxes.get('d').y > boxes.get('c').y); assert.equal(paths.get('ad'), 'right');
});
test('left and right stay as they were', () => {
  const { boxes } = run({ a: box(), b: box({ x: 500 }), c: box({ x: -500 }) }, [['a', 'b'], ['a', 'c']]); assert.ok(boxes.get('c').x < boxes.get('b').x);
});
test('awkward charts', () => {
  check(run({}, []).boxes); check(run({ a: box(), b: box(), c: box() }, [['a', 'b'], ['b', 'c'], ['c', 'a']]).boxes); check(run({ a: box(), g: box({ kind: 'group' }), b: box({ parent: 'g' }) }, [['g', 'b'], ['a', 'b']]).boxes);
  assert.equal(run({ a: box({ parent: 'b' }), b: box({ parent: 'a' }) }, [['a', 'b']]).boxes.size, 0); // groups inside each other: left alone
  let seed = 7; const rnd = n => (seed = seed * 16807 % 2147483647) % n;
  for (let k = 0; k < 60; k++) {
    const n = 3 + rnd(25), boxes = {}; for (let i = 0; i < n; i++) boxes['b' + i] = i < 4 ? box({ kind: 'group', w: 320, h: 220, parent: i && rnd(2) ? 'b' + rnd(i) : '' }) : box({ parent: rnd(2) ? 'b' + rnd(4) : '', x: rnd(900), y: rnd(900), w: 80 + rnd(300), h: 40 + rnd(120) });
    check(run(boxes, Array.from({ length: rnd(30) }, () => ['b' + rnd(n), 'b' + rnd(n)]).filter(([a, b]) => a !== b)).boxes);
  }
});
