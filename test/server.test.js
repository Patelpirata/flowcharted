import { test } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { start } from './start.js';

const box = (more = {}) => ({ kind: 'step', label: 'A', sub: '', color: 'blue', dashed: false, parent: '', x: 0, y: 0, w: 176, h: 56, ...more });
const using = async (t, dir) => { const app = await start(dir); t.after(() => app.stop()); return app };

test('a chart survives a restart', async t => {
  const one = await start(), { id } = (await one.call('POST', 'charts', { name: 'Plan' })).body;
  await one.call('PATCH', 'charts/' + id, { changes: { 'nodes/a': box({ line: 'dotted' }), 'nodes/b': box({ y: 200, dashed: true }), 'links/l': { a: 'a', b: 'b', label: 'Yes', line: 'dotted' } } });
  await one.stop();
  const two = await using(t, one.dir), c = (await two.call('GET', 'charts/' + id)).body;
  assert.equal(c.name, 'Plan'); assert.equal(c.nodes.a.line, 'dotted'); assert.equal(c.nodes.b.y, 200); assert.equal(c.nodes.b.line, 'dashed'); assert.equal(c.links.l.label, 'Yes'); assert.equal(c.links.l.arrow, 'end'); assert.equal(c.links.l.line, 'dotted');
});

test('a bad change saves nothing', async t => {
  const app = await using(t), { id } = (await app.call('POST', 'charts', {})).body;
  for (const changes of [{ 'nodes/ok': box(), 'nodes/bad': box({ x: 'left' }) }, { 'nodes/a': box({ kind: 'blob' }) }, { 'nodes/a': box({ line: 'wavy' }) }, { '../x': box() }, { 'nodes/../../x': box() }, [], { 'links/l': { a: 1, b: 2 } }])
    assert.equal((await app.call('PATCH', 'charts/' + id, { changes })).status, 400);
  assert.equal((await app.call('PATCH', 'charts/' + id, '{oops')).status, 400);
  assert.equal((await app.call('PATCH', 'charts/' + id, 'null')).status, 200);
  assert.deepEqual((await app.call('GET', 'charts/' + id)).body.nodes, {});
  assert.equal((await app.call('GET', 'charts/..%2f..%2fetc')).status, 404);
});

test('a deleted chart can be restored', async t => {
  const app = await using(t), { id } = (await app.call('POST', 'charts', { name: 'Keep me' })).body;
  await app.call('PATCH', 'charts/' + id, { changes: { 'nodes/a': box() } });
  await app.call('DELETE', 'charts/' + id);
  assert.equal((await app.call('GET', 'charts/' + id)).status, 404);
  const { charts, trash } = (await app.call('GET', 'charts')).body; assert.equal(charts.length, 0); assert.equal(trash[0].name, 'Keep me');
  assert.equal((await app.call('POST', `trash/${id}/restore`, {})).status, 200);
  assert.equal((await app.call('GET', 'charts/' + id)).body.nodes.a.label, 'A');
  assert.equal((await app.call('POST', `trash/${id}/restore`, {})).status, 404);
});

test('a backup restores into an empty copy', async t => {
  const from = await using(t), to = await using(t);
  await from.call('POST', 'charts', { example: true }); await from.call('POST', 'charts', { name: 'Second' });
  const backup = (await from.call('GET', 'backup')).body;
  assert.equal((await to.call('POST', 'import', backup)).body.charts.length, 2);
  const again = (await to.call('GET', 'backup')).body, sort = b => b.charts.sort((a, c) => a.name.localeCompare(c.name));
  assert.deepEqual(sort(again), sort(backup));
});

test('importing adds and never overwrites', async t => {
  const app = await using(t), { id } = (await app.call('POST', 'charts', { example: true })).body, file = (await app.call('GET', `charts/${id}/file`)).body;
  await app.call('POST', 'import', file);
  const { charts } = (await app.call('GET', 'charts')).body;
  assert.deepEqual(charts.map(c => c.name).sort(), [file.name, file.name + ' (2)']);
});

test('a bad import changes nothing', async t => {
  const app = await using(t), good = { format: 'flowcharted', version: 1, name: 'Good', nodes: {}, links: {} };
  for (const file of ['not json', 'null', '[]', '{}', { hello: 1 }, { ...good, version: 2 }, { ...good, nodes: { a: { x: 1 } } }, { format: 'flowcharted-backup', version: 1, charts: [] }, { format: 'flowcharted-backup', version: 1, charts: [good, { ...good, nodes: [] }] }]) {
    const r = await app.call('POST', 'import', file); assert.equal(r.status, 400, JSON.stringify(file)); assert.ok(r.body.error);
  }
  assert.equal((await app.call('GET', 'charts')).body.charts.length, 0);
  assert.deepEqual(fs.readdirSync(path.join(app.dir, 'charts')), []);
});

test('a file from the first prototype imports', async t => {
  const app = await using(t);
  const { charts } = (await app.call('POST', 'import', { 'nodes/a': { label: 'Old', kind: 'device', on: false, x: 1, y: 2, w: 176, h: 56 }, 'nodes/b': { label: 'B', kind: 'cloud', x: 1, y: 200 }, 'links/l': { a: 'a', b: 'b', kind: 'traffic' } })).body;
  const c = (await app.call('GET', 'charts/' + charts[0].id)).body;
  assert.equal(c.nodes.a.dashed, true); assert.equal(c.nodes.b.color, 'orange'); assert.equal(c.links.l.arrow, 'end');
});

test('save as, and exports on the server', async t => {
  const app = await using(t), { id } = (await app.call('POST', 'charts', { example: true })).body;
  assert.equal((await app.call('POST', `charts/${id}/duplicate`, { name: 'Copy' })).body.name, 'Copy'); assert.equal((await app.call('POST', `charts/${id}/duplicate`, { name: 'Copy' })).body.name, 'Copy (2)');
  const save = async name => (await app.call('POST', 'exports?name=' + encodeURIComponent(name), 'x')), dir = path.join(app.dir, 'exports');
  assert.equal((await save('Plan.pdf')).body.file, 'Plan.pdf'); assert.equal((await save('Plan.pdf')).body.file, 'Plan (2).pdf');
  assert.equal((await save('../../etc/x.svg')).body.file, '-..-etc-x.svg'); assert.equal((await save('.png')).body.file, 'Untitled chart.png'); assert.equal((await save('📄'.repeat(120) + '.json')).status, 200);
  for (const bad of ['a.sh', 'a', 'a.png/../b.js', '']) assert.equal((await save(bad)).status, 400, bad);
  assert.equal(fs.readdirSync(dir).length, 5); assert.equal(fs.readFileSync(path.join(dir, 'Plan.pdf'), 'utf8'), 'x');
  assert.equal((await app.call('POST', 'exports?name=a.pdf', 'x', { Origin: 'https://other.example' })).status, 403);
});

test('changes from other websites are refused', async t => {
  const app = await using(t), port = new URL(app.url).port;
  const from = headers => new Promise(ok => { const r = http.request({ port, method: 'POST', path: '/api/charts', headers: { 'Content-Type': 'application/json', ...headers } }, x => { x.resume(); ok(x.statusCode) }); r.end('{}') });
  assert.equal(await from({ Host: '192.168.1.5:8090', Origin: 'https://other.example' }), 403);
  assert.equal(await from({ Host: '192.168.1.5:8090', Origin: 'null' }), 403);
  assert.equal(await from({ Host: '192.168.1.5:8090', Origin: 'http://192.168.1.5:8090', 'Sec-Fetch-Site': 'cross-site' }), 403);
  assert.equal(await from({ Host: '192.168.1.5:8090', Origin: 'http://192.168.1.5:8090' }), 200);
  assert.equal(await from({ 'Content-Type': 'text/plain' }), 415);
});

test('an unreadable file is left alone and reported', async t => {
  const one = await start(); await one.stop(); const file = path.join(one.dir, 'charts', 'aaaaaaaaaaaa.json'); fs.writeFileSync(file, '{half');
  const two = await using(t, one.dir);
  assert.deepEqual((await two.call('GET', 'charts')).body.unreadable, ['aaaaaaaaaaaa.json']); assert.equal(fs.readFileSync(file, 'utf8'), '{half');
});
