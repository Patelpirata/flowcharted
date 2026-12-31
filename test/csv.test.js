import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parse, decode, csvToChart } from '../public/csv.js';

const read = text => { const { chart, note } = csvToChart(text, 'Test'), names = l => [chart.nodes[l.a].label, chart.nodes[l.b].label, l.label].filter(Boolean).join(' > '); return { boxes: Object.values(chart.nodes), lines: Object.values(chart.links).map(names), links: Object.values(chart.links), note } };
const overlaps = boxes => boxes.some((a, i) => boxes.some((b, j) => i < j && a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h));

test('quotes, line breaks, and other separators', () => {
  assert.deepEqual(parse('\ufeffa,b\r\n"x, ""y""","1\n2"\r\n,\r\n'), [['a', 'b'], ['x, "y"', '1\n2']]);
  assert.deepEqual(parse('a;b\n"1;2";3'), [['a', 'b'], ['1;2', '3']]); assert.deepEqual(parse('#TYPE X\na\tb\n1\t2'), [['a', 'b'], ['1', '2']]);
  assert.throws(() => parse('a\n"b'), /never closed/); assert.throws(() => csvToChart('Name\n', 'x'), /at least one row/); assert.throws(() => csvToChart('', 'x'), /at least one row/);
});
test('text saved by Excel', () => {
  assert.equal(decode(Uint8Array.from([0x4a, 0xf6])), 'Jö'); assert.equal(decode(new TextEncoder().encode('Jö')), 'Jö'); assert.equal(decode(Uint8Array.from([0xff, 0xfe, 0x4a, 0])).replace('\ufeff', ''), 'J');
});
test('an org chart from Active Directory', () => {
  const dn = n => `"CN=${n},OU=Staff,DC=example,DC=com"`;
  const r = read(`Name,Title,Department,DistinguishedName,Manager\nAnn Lee,CEO,Board,${dn('Ann Lee')},\nBo Diaz,,Sales,${dn('Bo Diaz')},${dn('Ann Lee')}\n"Kim, Cy",Rep,Sales,${dn('Kim\\, Cy')},${dn('Bo Diaz')}\nDee,Rep,Sales,${dn('Dee')},${dn('Someone Gone')}`);
  assert.deepEqual(r.lines, ['Ann Lee > Bo Diaz', 'Bo Diaz > Kim, Cy']); assert.equal(r.boxes[0].sub, 'CEO'); assert.equal(r.boxes[1].sub, 'Sales'); assert.match(r.note, /^1 connection did not/); assert.ok(!overlaps(r.boxes));
  assert.deepEqual(read(`Name,Manager\n"Kim, Cy",\nDee,${dn('Kim\\, Cy')}`).lines, ['Kim, Cy > Dee']);
});
test('steps that follow each other', () => {
  const r = read('Name,Detail,Parent\nDana,Director,\nSam,Manager,Dana\nLee,Analyst,sam'); assert.deepEqual(r.lines, ['Dana > Sam', 'Sam > Lee']); assert.equal(r.boxes[2].sub, 'Analyst'); assert.equal(r.note, ''); assert.ok(r.boxes[2].y > r.boxes[1].y);
});
test('repeated names are never guessed between', () => {
  const r = read('ID,Name,Reports To\n1,Sam,\n2,Sam,1\n3,Al,Sam\n4,Me,4'); assert.deepEqual(r.lines, ['Sam > Sam']); assert.match(r.note, /^1 connection/);
});
test('any table still gives boxes', () => {
  const r = read('City,Size\nRome,Big\nOslo,Small\nLima,Big'); assert.deepEqual(r.boxes.map(b => b.label), ['Rome', 'Oslo', 'Lima']); assert.match(r.note, /not connected/); assert.ok(!overlaps(r.boxes));
});
test('closed loops, long chains and large teams', () => {
  const loop = read('Name,Parent\nA,C\nB,A\nC,B'); assert.equal(loop.lines.length, 3); assert.ok(!overlaps(loop.boxes));
  assert.equal(read('Name,Parent\n' + Array.from({ length: 2400 }, (_, i) => `P${i},${i ? 'P' + (i - 1) : ''}`).join('\n')).lines.length, 2399);
  const big = read('Name,Manager\n' + Array.from({ length: 400 }, (_, i) => `P${i},${i ? 'P' + Math.floor((i - 1) / 6) : ''}`).join('\n')); assert.ok(!overlaps(big.boxes)); assert.equal(big.lines.length, 399);
});
