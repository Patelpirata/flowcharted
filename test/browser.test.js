// Needs a browser: npx playwright install chromium, or set CHROMIUM to one already installed.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { chromium } from 'playwright';
import { start } from './start.js';

let app, browser;
before(async () => { app = await start(); browser = await chromium.launch({ executablePath: process.env.CHROMIUM || undefined }) });
after(async () => { await browser?.close(); await app?.stop() });
async function visit(t) {
  const page = await browser.newPage({ viewport: { width: 1280, height: 850 } }), outside = [], errors = [];
  page.on('request', r => { if (!r.url().startsWith(app.url) && !/^(blob|data):/.test(r.url())) outside.push(r.url()) });
  page.on('pageerror', e => errors.push(e.message)); page.on('console', m => { if (m.type() === 'error' && !/status of 400/.test(m.text())) errors.push(m.text()) });
  t.after(async () => { await page.close(); assert.deepEqual(outside, [], 'no outside connections'); assert.deepEqual(errors, [], 'no page errors') });
  await page.goto(app.url); await page.locator('#start[open]').waitFor(); return page;
}
const boxes = page => page.locator('.node'), lines = page => page.locator('#wires .hit'), saved = page => page.locator('#status', { hasText: /^Saved$/ }).waitFor();
const name = async (page, text) => { await page.fill('#f-label', text); await page.press('#f-label', 'Enter') };
async function drag(page, target, dx, dy) { const b = await target.boundingBox(), x = b.x + b.width / 2, y = b.y + b.height / 2; await page.mouse.move(x, y); await page.mouse.down(); await page.mouse.move(x + dx, y + dy, { steps: 5 }); await page.mouse.up() }
const menu = async (page, item) => { await page.click('#file-button'); await page.click(item) };
async function save(page, button) { await menu(page, '#export'); await page.check(`[name=format][value=${button}]`); const [d] = await Promise.all([page.waitForEvent('download'), page.click('#export-go')]); return { name: d.suggestedFilename(), data: fs.readFileSync(await d.path()) } }

test('draw a branch, undo, redo, reload', async t => {
  const page = await visit(t); await page.click('#blank'); await page.locator('#start').waitFor({ state: 'hidden' });
  await page.fill('#name', 'Branch'); await page.press('#name', 'Enter');
  await page.click('[data-add=decision]'); await name(page, 'Ready?');
  await page.click('[data-add=step]'); await name(page, 'Ship'); await drag(page, boxes(page).nth(1), 0, 60);
  await page.click('[data-add=step]'); await name(page, 'Fix'); await drag(page, boxes(page).nth(2), -300, 0);
  for (const [to, label] of [[1, 'Yes'], [2, 'No']]) { await boxes(page).nth(0).click(); await page.click('text=Connect to…'); await boxes(page).nth(to).click(); await name(page, label) }
  assert.equal(await lines(page).count(), 2);
  await page.click('#panel >> text=Delete'); assert.equal(await lines(page).count(), 1);
  await page.click('#undo'); assert.equal(await lines(page).count(), 2);
  await page.click('#redo'); assert.equal(await lines(page).count(), 1);
  await page.click('#undo'); await saved(page); await page.reload(); await boxes(page).first().waitFor();
  assert.equal(await boxes(page).count(), 3); assert.equal(await lines(page).count(), 2); assert.equal(await page.inputValue('#name'), 'Branch');
});

test('export, then import', async t => {
  const page = await visit(t); await page.click('#example'); await boxes(page).first().waitFor(); const n = await boxes(page).count();
  const svg = await save(page, 'svg'); assert.match(String(svg.data), /^<svg[^>]*>.*Make changes.*<\/svg>$/s);
  const png = await save(page, 'png'); assert.equal(png.data.toString('latin1', 1, 4), 'PNG'); assert.ok(png.data.length > 20000);
  const pdf = await save(page, 'pdf'); assert.match(pdf.data.toString('latin1'), /^%PDF-1\.4\n.*%%EOF\n$/s); assert.match(pdf.name, /\.pdf$/);
  const json = await save(page, 'json'); assert.match(json.name, /\.json$/);
  await menu(page, '#open'); await page.setInputFiles('#file', { name: 'bad.json', mimeType: 'application/json', buffer: Buffer.from('{}') });
  await page.locator('#start-message.bad').waitFor();
  await page.setInputFiles('#file', { name: json.name, mimeType: 'application/json', buffer: json.data });
  await page.locator('#start').waitFor({ state: 'hidden' }); assert.equal(await boxes(page).count(), n); assert.match(await page.inputValue('#name'), /\(2\)$/);
});

test('import a CSV', async t => {
  const page = await visit(t), pick = (name, text) => page.setInputFiles('#file', { name, mimeType: 'text/csv', buffer: Buffer.from(text) });
  await pick('empty.csv', 'Name'); await page.locator('#start-message.bad').waitFor();
  await pick('Team.csv', 'Name,Title,Manager\nAnn,CEO,\nBo,Rep,Ann\nCy,Rep,Nobody'); await page.locator('#start').waitFor({ state: 'hidden' });
  assert.equal(await page.inputValue('#name'), 'Team'); assert.equal(await boxes(page).count(), 3); assert.equal(await lines(page).count(), 1); assert.match(await page.innerText('#hint'), /1 connection/);
});

test('delete and restore from the opening box', async t => {
  const page = await visit(t); await page.click('#blank'); await page.locator('#start').waitFor({ state: 'hidden' }); await page.fill('#name', 'Gone'); await page.press('#name', 'Enter'); await saved(page);
  await menu(page, '#open'); await page.click('[aria-label="Delete Gone"]'); await page.locator('#start-message', { hasText: 'trash' }).waitFor();
  assert.equal(await page.locator('#saved >> text=Gone').count(), 0);
  await page.click('#trash summary'); await page.click('[aria-label="Restore Gone"]'); await page.locator('#saved >> text=Gone').click();
  await page.locator('#start').waitFor({ state: 'hidden' }); assert.equal(await page.inputValue('#name'), 'Gone');
});

test('several charts in tabs', async t => {
  const page = await visit(t), tabs = page.locator('.tab'); await page.click('#blank'); await page.locator('#start').waitFor({ state: 'hidden' });
  await page.fill('#name', 'First'); await page.press('#name', 'Enter'); await page.click('[data-add=step]'); await name(page, 'In first');
  await page.click('#plus'); await page.locator('.tab', { hasText: 'First' }).waitFor(); await page.locator('.node').waitFor({ state: 'detached' });
  await page.click('[data-add=step]'); await name(page, 'In second'); await page.keyboard.press('Control+s'); await page.locator('#hint', { hasText: 'Saved' }).waitFor();
  await page.fill('#name', 'Second'); await page.locator('.tab button', { hasText: 'First' }).click(); await page.locator('.node', { hasText: 'In first' }).waitFor(); assert.equal(await boxes(page).count(), 1);
  await page.click('#undo'); await page.click('#undo'); assert.equal(await boxes(page).count(), 0); await page.click('#redo'); await saved(page); // each tab keeps its own undo
  await page.reload(); await boxes(page).first().waitFor(); assert.equal(await tabs.count(), 2);
  await page.click('[aria-label="Close First"]'); await page.locator('.node', { hasText: 'In second' }).waitFor(); assert.equal(await page.inputValue('#name'), 'Second');
  await page.click('[aria-label="Close Second"]'); await page.locator('#start[open]').waitFor(); await page.locator('#saved', { hasText: 'First' }).waitFor(); assert.equal(await tabs.count(), 0);
});

test('save as, and exporting to the server', async t => {
  const page = await visit(t); await page.click('#example'); await boxes(page).first().waitFor(); const n = await boxes(page).count();
  await menu(page, '#save-as'); await page.fill('#saver-name', 'My copy'); await page.click('#saver .main'); await page.locator('#saver').waitFor({ state: 'hidden' });
  assert.equal(await page.inputValue('#name'), 'My copy'); assert.equal(await page.locator('.tab').count(), 2); assert.equal(await boxes(page).count(), n);
  await menu(page, '#save-as'); await page.fill('#saver-name', 'On my laptop'); await page.check('[name=save-to][value=device]');
  const [d] = await Promise.all([page.waitForEvent('download'), page.click('#saver .main')]); assert.equal(d.suggestedFilename(), 'On my laptop.json'); assert.equal(JSON.parse(fs.readFileSync(await d.path())).name, 'On my laptop');
  await menu(page, '#save-as'); assert.ok(await page.isChecked('[name=save-to][value=server]')); await page.click('#saver-close'); // back to its default
  await menu(page, '#export'); assert.ok(await page.isChecked('[name=export-to][value=device]')); await page.check('[name=export-to][value=server]'); assert.ok(await page.isChecked('[name=format][value=pdf]')); await page.click('#export-go'); await page.locator('#hint', { hasText: 'data/exports/My copy.pdf' }).waitFor();
  assert.match(fs.readFileSync(app.dir + '/exports/My copy.pdf', 'latin1'), /^%PDF/);
});

test('tidy up, info, settings and print', async t => {
  const page = await visit(t); await page.click('#example'); await boxes(page).first().waitFor(); const spots = () => boxes(page).evaluateAll(l => l.map(e => e.style.left + e.style.top).join()), before = await spots();
  await page.click('#tidy'); const after = await spots(); assert.notEqual(after, before); await page.click('#undo'); assert.equal(await spots(), before);
  await menu(page, '#info'); await page.locator('#facts', { hasText: '8 boxes, 7 lines' }).waitFor(); await page.fill('#description', 'Line one\nLine two'); await page.click('#info-box .main'); await page.locator('#info-box').waitFor({ state: 'hidden' });
  await menu(page, '#info'); await page.locator('#facts').waitFor(); assert.equal(await page.inputValue('#description'), 'Line one\nLine two'); await page.click('#info-box [data-close]');
  await page.click('#settings-button'); await page.uncheck('#set-snap'); await page.selectOption('#set-theme', 'dark'); await page.selectOption('#set-format', 'svg'); await page.click('#settings [data-close]');
  await page.reload(); await boxes(page).first().waitFor(); assert.equal(await page.evaluate(() => getComputedStyle(document.body).backgroundColor), 'rgb(14, 17, 22)');
  await menu(page, '#export'); assert.ok(await page.isChecked('[name=format][value=svg]')); await page.click('#export-close');
  await page.click('#help-button'); await page.locator('#version', { hasText: /^\d+\.\d+/ }).waitFor(); await page.click('#help [data-close]');
  await page.evaluate(() => { window.print = () => { window.printed = document.querySelector('#paper img').naturalWidth } }); await page.keyboard.press('Control+p'); await page.waitForFunction(() => window.printed > 100);
  const pdf = (await page.pdf({ preferCSSPageSize: true })).toString('latin1'); assert.equal(pdf.match(/\/Type\s*\/Page\b/g).length, 1);
  await page.evaluate(() => dispatchEvent(new Event('afterprint'))); assert.ok(await boxes(page).first().isVisible());
});

test('select several boxes, copy, cut and paste', async t => {
  const page = await visit(t), chosen = page.locator('.node.sel'), spots = () => boxes(page).evaluateAll(l => l.map(e => [e.textContent, parseFloat(e.style.left), parseFloat(e.style.top)])), key = k => page.keyboard.press(k), bg = () => page.mouse.click(40, 500);
  await page.click('#example'); await boxes(page).first().waitFor(); const n = await boxes(page).count(), m = await lines(page).count(), box = text => page.locator('.node:not(.group)', { hasText: text }).first();
  // Ctrl and click, then move both together
  await box('Idea').click(); await box('Write a draft').click({ modifiers: ['Control'] }); assert.equal(await chosen.count(), 2); assert.match(await page.innerText('#panel'), /2 boxes selected/);
  const a = await spots(); await drag(page, box('Idea'), -150, 0); const b = await spots(), moved = b.map((p, i) => [p[1] - a[i][1], p[2] - a[i][2]]).filter(d => d[0] || d[1]);
  assert.equal(moved.length, 2); assert.deepEqual(moved[0], moved[1]); assert.ok(moved[0][0] < 0); assert.equal(await chosen.count(), 2);
  await page.click('#undo'); assert.deepEqual(await spots(), a);
  await page.click('[data-color=red]'); await page.click('#f-line'); await page.click('#f-line-menu [data-value=dashed]'); assert.equal(await page.getAttribute('[data-color=red]', 'aria-pressed'), 'true'); await page.click('#undo'); await page.click('#undo');
  await box('Idea').click({ modifiers: ['Control'] }); assert.equal(await chosen.count(), 1); assert.ok(await page.isVisible('#f-label')); await bg(); assert.equal(await chosen.count(), 0);
  // An area takes only the boxes wholly inside it, also when it starts on a group
  const i = await box('Idea').boundingBox(), w = await box('Write a draft').boundingBox(); await page.keyboard.down('Shift'); await page.mouse.move(Math.min(i.x, w.x) - 12, i.y - 12); await page.mouse.down(); await page.mouse.move(Math.max(i.x + i.width, w.x + w.width) + 12, w.y + w.height + 8, { steps: 4 }); assert.ok(await page.isVisible('#area')); await page.mouse.up(); await page.keyboard.up('Shift');
  assert.equal(await chosen.count(), 2); assert.ok(await page.isHidden('#area'));
  // Copy and paste here: the line between them comes along, and the copies are what is selected
  await key('Control+c'); await key('Control+v'); assert.equal(await boxes(page).count(), n + 2); assert.equal(await lines(page).count(), m + 1); assert.equal(await chosen.count(), 2);
  await key('Control+v'); assert.equal(await boxes(page).count(), n + 4); assert.equal(new Set((await spots()).map(p => p.join())).size, n + 4, 'never exactly on top'); await page.click('#undo'); await page.click('#undo'); assert.equal(await boxes(page).count(), n);
  // A group brings what is inside it. Cut takes all of it away, and paste puts it in another tab
  const g = page.locator('.node.group'), inside = 2; await g.click({ position: { x: 10, y: 10 } }); await key('Control+x'); assert.equal(await boxes(page).count(), n - 1 - inside);
  await page.click('#plus'); await page.locator('#empty').waitFor(); await key('Control+v'); assert.equal(await boxes(page).count(), 1 + inside); assert.equal(await lines(page).count(), 1);
  await saved(page); await page.reload(); await boxes(page).first().waitFor(); assert.equal(await boxes(page).count(), 1 + inside);
  // Everything, then delete, then back
  await key('Control+a'); assert.equal(await chosen.count(), 1 + inside); await key('ArrowRight'); await key('Delete'); assert.equal(await boxes(page).count(), 0); await page.click('#undo'); assert.equal(await boxes(page).count(), 1 + inside);
  // Clipboard text from elsewhere does nothing, and typing fields keep their own copy and paste
  const paste = text => page.evaluate(text => { const d = new DataTransfer(); d.setData('application/x-flowcharted', text); document.body.dispatchEvent(new ClipboardEvent('paste', { clipboardData: d, bubbles: true, cancelable: true })) }, text);
  for (const bad of ['', 'hello', '{}', '{"nodes":{"a":{"kind":"<b>","x":0}},"links":{}}', '{"nodes":{"a":{"kind":"step","color":"constructor","x":0,"y":0,"w":100,"h":50}},"links":{}}']) await paste(bad);
  assert.equal(await boxes(page).count(), 1 + inside); assert.match(await page.innerText('#hint'), /no copied boxes/);
  await box('Review').click(); await page.focus('#f-label'); await key('Control+a'); await key('Control+c'); await key('End'); await key('Control+v'); assert.equal(await page.inputValue('#f-label'), 'ReviewReview'); assert.equal(await boxes(page).count(), 1 + inside);
});

test('two windows stay in step', async t => {
  const one = await visit(t), two = await visit(t); await one.click('#example'); await boxes(one).first().waitFor(); await saved(one);
  await two.goto(one.url()); await two.reload(); await boxes(two).first().waitFor(); const n = await boxes(two).count();
  await one.click('[data-add=step]'); await name(one, 'From tab one'); await saved(one);
  await two.locator('.node', { hasText: 'From tab one' }).waitFor({ timeout: 8000 }); assert.equal(await boxes(two).count(), n + 1);
});

test('edits made while the server is away are kept', async t => {
  const page = await browser.newPage(); t.after(() => page.close()); await page.goto(app.url); await page.click('#blank'); await page.locator('#start').waitFor({ state: 'hidden' });
  await page.route('**/api/**', r => r.abort()); await page.click('[data-add=step]'); await name(page, 'Offline'); await page.locator('#status.bad').waitFor();
  await page.unroute('**/api/**'); await saved(page); await page.reload(); await page.locator('.node', { hasText: 'Offline' }).waitFor();
});

test('keyboard shortcuts for help and shapes', async t => {
  const page = await visit(t), key = k => page.keyboard.press(k), bg = () => page.mouse.click(40, 500);
  await page.click('#blank'); await page.locator('#start').waitFor({ state: 'hidden' });
  // / opens and closes Help, but types normally inside a text field
  await key('/'); await page.locator('#help[open]').waitFor();
  await key('/'); await page.locator('#help').waitFor({ state: 'hidden' });
  // 1, 2, 3 drop shapes centered near the pointer and focus the name field
  await page.mouse.move(400, 320); await key('1');
  assert.equal(await page.locator('.node.step').count(), 1);
  assert.equal(await page.evaluate(() => document.activeElement?.id), 'f-label');
  const first = await boxes(page).first().boundingBox();
  assert.ok(Math.abs(first.x + first.width / 2 - 400) <= 24 && Math.abs(first.y + first.height / 2 - 320) <= 24);
  await page.keyboard.type('A/B'); assert.equal(await page.inputValue('#f-label'), 'A/B');
  assert.equal(await page.locator('#help[open]').count(), 0);
  // Escape leaves any panel field while keeping the box selected; a second Escape deselects
  await key('Escape');
  assert.notEqual(await page.evaluate(() => document.activeElement?.id), 'f-label');
  assert.equal(await page.locator('.node.sel').count(), 1);
  assert.equal(await page.locator('.node.step', { hasText: 'A/B' }).count(), 1);
  await page.focus('[data-color=blue]'); await key('Escape');
  assert.equal(await page.evaluate(() => document.activeElement?.closest('#panel')), null);
  assert.equal(await page.locator('.node.sel').count(), 1);
  await key('Escape'); assert.equal(await page.locator('.node.sel').count(), 0);
  // Clicking a node then pressing Escape clears both selection and DOM focus highlight
  await boxes(page).first().click(); await key('Escape');
  assert.equal(await page.locator('.node.sel').count(), 0);
  assert.equal(await page.evaluate(() => document.activeElement?.closest('.node')), null);
  // Deselect, then drop decision and terminal at different pointer spots
  await bg(); await page.mouse.move(650, 320); await key('2');
  assert.equal(await page.locator('.node.decision').count(), 1);
  await bg(); await page.mouse.move(400, 520); await key('3');
  assert.equal(await page.locator('.node.terminal').count(), 1);
  // With box(es) selected, 1/2/3 converts their shape and updates default dimensions
  await bg(); await boxes(page).nth(0).click(); await key('2');
  assert.ok((await boxes(page).nth(0).getAttribute('class')).includes('decision'));
  assert.equal(parseFloat(await boxes(page).nth(0).evaluate(e => e.style.height)), 112);
  await key('Control+z');
  assert.ok((await boxes(page).nth(0).getAttribute('class')).includes('step'));
  assert.equal(parseFloat(await boxes(page).nth(0).evaluate(e => e.style.height)), 56);
  // Converting multiple selected boxes skips groups and undoes in one step
  await bg(); await page.click('[data-add=group]'); await bg();
  await key('Control+a'); await key('3');
  assert.equal(await page.locator('.node.terminal').count(), 3);
  assert.equal(await page.locator('.node.group').count(), 1);
  await key('Control+z');
  assert.equal(await page.locator('.node.step').count(), 1);
  assert.equal(await page.locator('.node.decision').count(), 1);
  assert.equal(await page.locator('.node.terminal').count(), 1);
  // C cycles colors left-to-right, D cycles line styles (solid -> dashed -> dotted), and Ctrl+D duplicates
  await bg(); await boxes(page).nth(0).click();
  for (const c of ['blue', 'green', 'orange', 'red', 'purple', 'gray']) {
    await key('c'); assert.equal(await page.getAttribute(`[data-color=${c}]`, 'aria-pressed'), 'true');
  }
  assert.equal(await page.getAttribute('#f-line', 'data-value'), 'solid');
  for (const ls of ['dashed', 'dotted', 'solid']) {
    await key('d'); assert.equal(await page.getAttribute('#f-line', 'data-value'), ls);
  }
  const beforeDup = await boxes(page).count();
  await key('Control+d');
  assert.equal(await boxes(page).count(), beforeDup + 1);
  assert.equal(await page.evaluate(() => document.activeElement?.id), 'f-label');
  // A second Ctrl+D right away still duplicates (and is prevented) even while #f-label is focused
  await key('Control+d');
  assert.equal(await boxes(page).count(), beforeDup + 2);
  // Ctrl+D is ignored while a dialog is open
  await key('Escape'); await key('/'); await page.locator('#help[open]').waitFor();
  await key('Control+d');
  assert.equal(await boxes(page).count(), beforeDup + 2);
  await key('/'); await page.locator('#help').waitFor({ state: 'hidden' });
  // Escape cancels Connect to… on the first press even when focus is on the panel button
  await boxes(page).last().click();
  await page.click('#panel >> text=Connect to…');
  assert.ok((await page.locator('#stage').getAttribute('class')).includes('link'));
  assert.match(await page.innerText('#hint'), /Escape/);
  await key('Escape');
  assert.ok(!(await page.locator('#stage').getAttribute('class'))?.includes('link'));
  assert.equal(await page.innerText('#hint'), '');
});

test('Help shows the whole how-to guide', async t => {
  const page = await visit(t), guide = fs.readFileSync(new URL('../public/guide.md', import.meta.url), 'utf8'), topic = text => page.locator('#guide details', { hasText: text });
  await page.click('#blank'); await page.locator('#start').waitFor({ state: 'hidden' }); await page.click('#help-button'); await page.locator('#guide details').first().waitFor();
  assert.deepEqual(await page.locator('#guide summary').allTextContents(), [...guide.matchAll(/^## (.+)$/gm)].map(m => m[1]));
  assert.ok(await page.isVisible('#guide td >> text=Ctrl G, Ctrl Shift G')); // the shortcuts show at once
  const first = topic('Make your first chart'); assert.equal(await first.locator('li').first().isVisible(), false); await first.locator('summary').click(); assert.ok(await first.locator('li').first().isVisible());
  assert.match(await page.locator('#guide pre').textContent(), /^Name,Detail,Parent\n[\s\S]*Lee,Analyst,Sam$/);
  // Every word of the guide is there, and no Markdown marks are left over
  const plain = s => s.replace(/\s+/g, ''), source = guide.slice(guide.indexOf('## ')).replace(/^(## |- |\d+\. |```$|\| --- .*$)/gm, '').replace(/\*\*|`|\|/g, '');
  assert.equal(plain(await page.locator('#guide').textContent()), plain(source));
});

test('Help opens without the server, and tries again for a guide that did not load', async t => {
  const page = await browser.newPage(); t.after(() => page.close()); await page.route('**/guide.md', r => r.abort()); await page.goto(app.url); await page.click('#blank'); await page.locator('#start').waitFor({ state: 'hidden' });
  await page.click('#help-button'); await page.locator('#guide', { hasText: 'could not be loaded' }).waitFor(); await page.click('#help [data-close]');
  await page.unroute('**/guide.md'); await page.click('#help-button'); await page.locator('#guide summary').first().waitFor(); await page.click('#help [data-close]');
  await page.route('**/*', r => r.abort()); await page.click('#help-button'); assert.ok(await page.isVisible('#guide td >> text=Undo, redo'));
});

test('first Start/End box is named Start and subsequent ones are named End', async t => {
  const page = await visit(t); await page.click('#blank'); await page.locator('#start').waitFor({ state: 'hidden' });
  await page.click('[data-add=terminal]');
  assert.equal(await page.inputValue('#f-label'), 'Start');
  assert.equal(await boxes(page).nth(0).locator('b').innerText(), 'Start');
  await page.click('[data-add=terminal]');
  assert.equal(await page.inputValue('#f-label'), 'End');
  assert.equal(await boxes(page).nth(1).locator('b').innerText(), 'End');
  // A third terminal still defaults to End while Start exists
  await page.click('[data-add=terminal]');
  assert.equal(await page.inputValue('#f-label'), 'End');
  // Deleting Start while only End(s) remain brings the next default back to Start
  await boxes(page).filter({ hasText: 'Start' }).click();
  await page.click('#panel >> text=Delete');
  await page.click('[data-add=terminal]');
  assert.equal(await page.inputValue('#f-label'), 'Start');
});

test('Ctrl+click toggles individual boxes and Shift+click selects a bounding range', async t => {
  const page = await visit(t), chosen = page.locator('.node.sel'), box = text => page.locator('.node:not(.group)', { hasText: text }).first();
  await page.click('#example'); await boxes(page).first().waitFor();
  // Ctrl+click toggles individual boxes without selecting boxes in between
  await box('Idea').click();
  await box('Done').click({ modifiers: ['Control'] });
  assert.equal(await chosen.count(), 2);
  await box('Idea').click({ modifiers: ['Control'] });
  assert.equal(await chosen.count(), 1);
  // Shift+click selects everything inside the bounding box between anchor and target (including boxes in between, excluding enclosing group)
  await box('Idea').click();
  await box('Ready?').click({ modifiers: ['Shift'] });
  const picked1 = await chosen.locator('b').allInnerTexts();
  assert.deepEqual(picked1.sort(), ['Idea', 'Ready?', 'Review', 'Write a draft']);
  // Adjusting range with a second Shift+click keeps the same anchor (Idea)
  await box('Write a draft').click({ modifiers: ['Shift'] });
  const picked2 = await chosen.locator('b').allInnerTexts();
  assert.deepEqual(picked2.sort(), ['Idea', 'Write a draft']);
  // 2D quadrant range: Idea (top-left) to Make changes (mid-right) grabs everything in that rectangle, not Publish/Done below
  await box('Idea').click();
  await box('Make changes').click({ modifiers: ['Shift'] });
  const picked3 = await chosen.locator('b').allInnerTexts();
  assert.deepEqual(picked3.sort(), ['Idea', 'Make changes', 'Ready?', 'Review', 'Write a draft']);
});

test('group selected boxes with button or Ctrl+G', async t => {
  const page = await visit(t), key = k => page.keyboard.press(k), bg = () => page.mouse.click(40, 500);
  const box = text => page.locator('.node:not(.group)', { hasText: text }).first();
  await page.click('#example'); await boxes(page).first().waitFor();
  const initialCount = await boxes(page).count();
  // Select Idea + Write a draft and group via Ctrl+G
  await box('Idea').click(); await box('Write a draft').click({ modifiers: ['Shift'] });
  const a0 = await box('Idea').boundingBox(), b0 = await box('Write a draft').boundingBox();
  await key('Control+g');
  assert.equal(await boxes(page).count(), initialCount + 1);
  assert.equal(await page.evaluate(() => document.activeElement?.id), 'f-label');
  await name(page, 'Start phase');
  const gEl = page.locator('.node.group', { hasText: 'Start phase' }), gb = await gEl.boundingBox();
  assert.ok(gb.x < a0.x && gb.y < a0.y - 20 && gb.x + gb.width > b0.x + b0.width && gb.y + gb.height > b0.y + b0.height);
  // Dragging the new group moves both children with it
  const gx = gb.x + 12, gy = gb.y + 12;
  await page.mouse.move(gx, gy); await page.mouse.down(); await page.mouse.move(gx + 120, gy, { steps: 5 }); await page.mouse.up();
  const a1 = await box('Idea').boundingBox(), b1 = await box('Write a draft').boundingBox();
  assert.ok(a1.x > a0.x + 60 && b1.x > b0.x + 60);
  // Undo drag, undo rename, undo grouping (group + parent links in one undo step)
  await page.click('#undo'); await page.click('#undo'); await page.click('#undo');
  assert.equal(await boxes(page).count(), initialCount);
  // Clicking the Group button with boxes selected also wraps them
  await bg(); await box('Idea').click(); await box('Write a draft').click({ modifiers: ['Shift'] });
  await page.click('[data-add=group]');
  assert.equal(await boxes(page).count(), initialCount + 1);
  assert.equal(await page.evaluate(() => document.activeElement?.id), 'f-label');
  await page.click('#undo');
  // Clicking Group with nothing selected drops a standalone group; Ctrl+G drops one at the pointer
  await bg(); await page.click('[data-add=group]');
  assert.equal(await boxes(page).count(), initialCount + 1);
  await page.click('#undo');
  await bg(); await page.mouse.move(700, 400); await key('Control+g');
  assert.equal(await boxes(page).count(), initialCount + 1);
  const dropped = await page.locator('.node.group.sel').boundingBox();
  assert.ok(Math.abs(dropped.x + dropped.width / 2 - 700) <= 24 && Math.abs(dropped.y + dropped.height / 2 - 400) <= 24);
  // Ctrl+G on a single already-selected group does not wrap it in another group (even while #f-label is focused)
  await key('Control+g');
  assert.equal(await boxes(page).count(), initialCount + 1);
  await page.click('#undo');
  const existingGroup = page.locator('.node.group').first();
  await existingGroup.click({ position: { x: 10, y: 10 } });
  await key('Control+g');
  assert.equal(await boxes(page).count(), initialCount);
  // Ctrl+Shift+G ungroups it, keeping its children intact and selected, and undo brings the group back
  await key('Control+Shift+g');
  assert.equal(await boxes(page).count(), initialCount - 1);
  assert.equal(await page.locator('.node.sel').count(), 2);
  await key('Control+z');
  assert.equal(await boxes(page).count(), initialCount);
  // Ungroup button in panel also works
  await existingGroup.click({ position: { x: 10, y: 10 } });
  await page.click('#panel >> text=Ungroup');
  assert.equal(await boxes(page).count(), initialCount - 1);
});

test('branch connected steps with Ctrl+Arrow and Enter', async t => {
  const page = await visit(t), key = k => page.keyboard.press(k);
  await page.click('#blank'); await page.locator('#start').waitFor({ state: 'hidden' });
  // Start from a terminal box, name it and press Enter to return to canvas
  await page.click('[data-add=terminal]'); await name(page, 'Begin');
  assert.notEqual(await page.evaluate(() => document.activeElement?.id), 'f-label');
  // Ctrl+ArrowDown creates a connected Step below without auto-focusing #f-label
  await key('Control+ArrowDown');
  assert.equal(await page.locator('.node.step').count(), 1);
  assert.equal(await lines(page).count(), 1);
  assert.notEqual(await page.evaluate(() => document.activeElement?.id), 'f-label');
  const startBox = await page.locator('.node.terminal').boundingBox(), step1 = await page.locator('.node.step').first().boundingBox();
  assert.ok(step1.y > startBox.y + startBox.height + 40);
  // Press Enter to edit its text, type, press Enter to commit and return to canvas
  await key('Enter'); assert.equal(await page.evaluate(() => document.activeElement?.id), 'f-label');
  await page.keyboard.type('First step'); await key('Enter');
  assert.equal(await page.locator('.node.step', { hasText: 'First step' }).count(), 1);
  assert.notEqual(await page.evaluate(() => document.activeElement?.id), 'f-label');
  // Chain right with Ctrl+ArrowRight, then morph to Decision with 2 and back to Step with 1
  await key('Control+ArrowRight');
  assert.equal(await page.locator('.node.step').count(), 2);
  assert.equal(await lines(page).count(), 2);
  await key('2'); assert.equal(await page.locator('.node.decision').count(), 1);
  await key('1'); assert.equal(await page.locator('.node.step').count(), 2);
  const step2 = await page.locator('.node.step').nth(1).boundingBox();
  assert.ok(step2.x > step1.x + step1.width + 40);
  // Click back on Begin and branch down again: nudges beside First step, and Enter edits the new box
  await page.locator('.node.terminal').click(); await key('Control+ArrowDown');
  assert.equal(await page.locator('.node.step').count(), 3);
  assert.equal(await lines(page).count(), 3);
  await key('Enter'); await page.keyboard.type('Alt step'); await key('Enter');
  assert.equal(await page.locator('.node.step', { hasText: 'Alt step' }).count(), 1);
  const altBox = await page.locator('.node.step', { hasText: 'Alt step' }).boundingBox();
  assert.ok(altBox.x > step1.x + step1.width);
  // Undo rename, then single undo removes both box and connecting line
  await key('Control+z'); await key('Control+z');
  assert.equal(await page.locator('.node.step').count(), 2);
  assert.equal(await lines(page).count(), 2);
  // Branching from a decision also creates a step; branching from a group does nothing
  await page.click('[data-add=decision]'); await name(page, 'Check?');
  await key('Control+ArrowLeft');
  assert.equal(await page.locator('.node.step').count(), 3);
  assert.equal(await lines(page).count(), 3);
  await page.click('[data-add=group]'); await key('Enter');
  const countBefore = await boxes(page).count();
  await key('Control+ArrowDown');
  assert.equal(await boxes(page).count(), countBefore);
});

test('line style dropdown for single and mixed selections', async t => {
  const page = await visit(t), box = text => page.locator('.node:not(.group)', { hasText: text }).first();
  const pickLine = async v => { await page.click('#f-line'); await page.click(`#f-line-menu [data-value=${v}]`) };
  await page.click('#example'); await boxes(page).first().waitFor();
  await box('Idea').click();
  assert.equal(await page.getAttribute('#f-line', 'data-value'), 'solid');
  assert.equal(await page.locator('#f-line svg line').count(), 1);
  await pickLine('dotted'); assert.equal(await page.getAttribute('#f-line', 'data-value'), 'dotted');
  assert.equal(await box('Idea').locator('svg rect').getAttribute('stroke-dasharray'), '2 5');
  assert.equal(await box('Idea').locator('svg rect').getAttribute('stroke-linecap'), 'round');
  await pickLine('dashed'); assert.equal(await page.getAttribute('#f-line', 'data-value'), 'dashed');
  assert.equal(await box('Idea').locator('svg rect').getAttribute('stroke-dasharray'), '7 5');
  // Selecting a dashed box and a solid box shows Mixed (''), and choosing Dotted updates both
  await box('Write a draft').click({ modifiers: ['Control'] });
  assert.equal(await page.getAttribute('#f-line', 'data-value'), '');
  await pickLine('dotted'); assert.equal(await page.getAttribute('#f-line', 'data-value'), 'dotted');
  await page.click('#undo'); assert.equal(await page.getAttribute('#f-line', 'data-value'), '');
  // Works on connecting lines too
  await lines(page).first().click({ force: true });
  await pickLine('dotted'); assert.equal(await page.getAttribute('#f-line', 'data-value'), 'dotted');
  assert.equal(await page.locator('#wires g').first().locator('path').nth(1).getAttribute('stroke-dasharray'), '2 6');
});

test('grouping, branching, ranges and the Line menu in less usual cases', async t => {
  const page = await visit(t), key = k => page.keyboard.press(k), box = text => page.locator('.node:not(.group)', { hasText: text }).first(), chosen = page.locator('.node.sel');
  await page.click('#example'); await boxes(page).first().waitFor();
  // A group made from everything inside another group stays inside it, so the outer one still moves them all
  for (const label of ['Outer', 'Inner']) { await box('Idea').click(); await box('Write a draft').click({ modifiers: ['Control'] }); await key('Control+g'); await name(page, label) }
  const before = await box('Idea').boundingBox(); await key('Control+Shift+g'); await page.locator('.node.group', { hasText: 'Outer' }).click({ position: { x: 10, y: 10 } });
  await key('Shift+ArrowLeft'); assert.ok((await box('Idea').boundingBox()).x < before.x);
  // Holding Ctrl and an arrow adds one step, not a row of them
  const n = await boxes(page).count(); await box('Done').click(); await page.keyboard.down('Control'); for (let i = 0; i < 4; i++) await page.keyboard.down('ArrowDown'); await page.keyboard.up('ArrowDown'); await page.keyboard.up('Control');
  assert.equal(await boxes(page).count(), n + 1);
  // After a copy, Shift and click measures from the copy
  await box('Publish').click(); await key('Control+d'); await key('Escape'); for (let i = 0; i < 3; i++) await key('Shift+ArrowRight');
  const copy = await chosen.getAttribute('data-id'); await box('Done').click({ modifiers: ['Shift'] });
  assert.ok((await chosen.evaluateAll(l => l.map(e => e.dataset.id))).includes(copy));
  // The Line menu works from the keyboard as soon as it opens
  await key('Escape'); await page.click('#fit'); await box('Idea').click(); await page.focus('#f-line'); await key('Enter'); await key('ArrowDown'); await key('Enter');
  assert.equal(await page.getAttribute('#f-line', 'data-value'), 'dashed');
});
