// Runs the desktop app. By default the one in this folder, or a built one: APP=path/to/the/app npm run test:desktop
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { _electron } from 'playwright';
import { folder } from './start.js';

const args = [...(process.env.APP ? [] : ['.']), ...(process.env.APP_ARGS?.split(' ') ?? [])];
async function launch(t, dir, ...more) {
  const app = await _electron.launch({ executablePath: process.env.APP, args: [...args, '--user-data-dir=' + dir, ...more], timeout: 120000 }), outside = [], errors = [];
  t.after(() => app.close().catch(() => {})); const page = await app.firstWindow();
  page.on('request', r => { if (!/^(flowcharted|blob|data):/.test(r.url())) outside.push(r.url()) }); page.on('pageerror', e => errors.push(e.message)); page.on('console', m => { if (m.type() === 'error') errors.push(m.text()) });
  await page.locator('#start[open]').waitFor(); return { app, page, check: () => { assert.deepEqual(outside, [], 'no outside connections'); assert.deepEqual(errors, [], 'no page errors') } };
}

test('draw, export, close and open again', { timeout: 240000 }, async t => {
  const dir = folder(), exported = path.join(dir, 'chosen.pdf'), charts = path.join(dir, 'data', 'charts');
  const { app, page, check } = await launch(t, dir);
  const real = fs.realpathSync.native; assert.equal(real(await app.evaluate(({ app }) => app.getPath('userData'))), real(dir)); // never the charts of the person running this

  await page.click('#example'); await page.locator('.node').first().waitFor();
  // Notes what the save window would have offered, then answers it.
  const offered = app.evaluate(({ session }, to) => new Promise(ok => session.defaultSession.once('will-download', (e, item) => { const o = item.getSaveDialogOptions(); item.setSavePath(to); item.once('done', (e, state) => ok({ ...o, state })) })), exported);
  await page.click('#file-button'); await page.click('#export'); assert.equal(await page.isVisible('[name=export-to]'), false);
  await page.check('[name=format][value=pdf]'); await page.click('#export-go');
  const { defaultPath, filters, state } = await offered; assert.equal(state, 'completed'); assert.match(defaultPath, /\.pdf$/); assert.deepEqual(filters[0].extensions, ['pdf']);
  assert.match(fs.readFileSync(exported, 'latin1'), /^%PDF-1\.4\n[\s\S]*%%EOF\n$/);

  await page.click('#help-button'); await page.locator('#guide summary', { hasText: 'Make your first chart' }).waitFor(); await page.click('#help [data-close]');
  await page.click('#settings-button'); await page.selectOption('#set-theme', 'dark'); await page.click('#settings [data-close]');
  await page.fill('#name', 'Typed just before closing'); check();
  const closed = app.waitForEvent('close'); await app.evaluate(({ BrowserWindow }) => { BrowserWindow.getAllWindows()[0].close() }).catch(() => {}); await closed;
  assert.equal(JSON.parse(fs.readFileSync(path.join(charts, fs.readdirSync(charts)[0]), 'utf8')).name, 'Typed just before closing');

  const again = await launch(t, dir);
  assert.equal(await again.page.locator('#saved .open b').innerText(), 'Typed just before closing'); assert.equal(await again.page.evaluate(() => document.documentElement.dataset.theme), 'dark'); again.check();
  // Last, because Playwright keeps waiting for a page that was refused.
  await again.page.evaluate(() => { location.href = 'https://example.com/' }); assert.match(await again.app.evaluate(({ BrowserWindow }) => new Promise(ok => setTimeout(() => ok(BrowserWindow.getAllWindows()[0].webContents.getURL()), 500))), /^flowcharted:/);
});

// Electron can connect by itself, which the page never sees. So send everything through a proxy that only takes notes.
test('no outside connections at startup', { timeout: 180000 }, async t => {
  const asked = [], proxy = http.createServer((req, res) => { asked.push(req.url); res.writeHead(502).end() });
  proxy.on('connect', (req, socket) => { asked.push(req.url); socket.on('error', () => {}); socket.end('HTTP/1.1 502 Refused\r\n\r\n') });
  await new Promise(ok => proxy.listen(0, '127.0.0.1', ok)); t.after(() => proxy.close());
  const { page, check } = await launch(t, folder(), `--proxy-server=http://127.0.0.1:${proxy.address().port}`);
  await page.click('#blank'); await page.click('[data-add=step]'); await page.fill('#f-label', 'Mispeled'); // typing wakes the spelling checker, if there is one
  await new Promise(ok => setTimeout(ok, 8000)); check(); assert.deepEqual(asked, [], 'no outside connections');
});
