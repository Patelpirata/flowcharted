import { PALETTE, SIZE, setColors, svg, outline, wire, bounds, picture, toPNG, toPDF } from './shapes.js';
import { decode, csvToChart } from './csv.js';
import { arrange } from './layout.js';
import { topics } from './guide.js';

const $ = id => document.getElementById(id), stage = $('stage'), world = $('world'), box = $('nodes'), wires = $('wires'), panel = $('panel');
const items = new Map(), els = new Map();                      // key: 'nodes/id' or 'links/id'
let tabs = [], chart = null;                                   // open charts, and the one on screen: {id, name, rev, past, future, view}
let sel = null, picked = new Set(), anchor = null, linking = null, view = { x: 20, y: 20, k: 1 }, past = [], future = [], drag = null; // sel: the one selected item. picked: the ids of the boxes when several are selected
const node = id => items.get('nodes/' + id);
const all = set => [...items].filter(([k]) => k.startsWith(set + '/')).map(([k, v]) => [k.slice(set.length + 1), v]);
const ups = id => { const out = []; for (let p = node(id)?.parent; p && p !== id && !out.includes(p) && node(p); p = node(p).parent) out.push(p); return out }; // the groups around a box
const depth = id => ups(id).length;
const kids = id => { const out = [], seen = new Set([id]), go = p => { for (const [i, n] of all('nodes')) if (n.parent === p && !seen.has(i)) { seen.add(i); out.push(i); go(i) } }; go(id); return out };
const selected = () => picked.size ? [...picked] : sel?.startsWith('nodes/') ? [sel.slice(6)] : [];
const whole = ids => { const set = new Set(ids); return all('nodes').map(x => x[0]).filter(i => set.has(i) || ups(i).some(u => set.has(u))) }; // with everything inside the groups
const uid = () => 'u' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
setColors();
if (location.protocol === 'flowcharted:') document.documentElement.classList.add('desktop'); // desktop/main.js serves this page itself

/* ---- settings, kept in this browser ---- */
const settings = { snap: true, theme: 'auto', format: 'pdf' };
try { Object.assign(settings, JSON.parse(localStorage.getItem('settings'))) } catch { /* use the defaults */ }
const GRID = 24, theme = () => { document.documentElement.dataset.theme = settings.theme };
const near = (v, step) => Math.round(v / step) * step;
// With the grid on, the middle of a box lands on it, so boxes of any size line up.
const snap = (v, size) => settings.snap ? near(v + size / 2, GRID) - size / 2 : near(v, 4);
theme();

/* ---- server ---- */
async function call(method, url, data) {
  let r; try { r = await fetch('api/' + url, { method, cache: 'no-store', ...(data !== undefined && { headers: { 'Content-Type': data.type || 'application/json' }, body: typeof data === 'string' || data instanceof Blob ? data : JSON.stringify(data) }) }) }
  catch { throw Object.assign(new Error('The server can’t be reached.'), { status: 0 }) }
  if (r.status === 204) return null;
  const out = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error(out.error || 'Something went wrong.'), { status: r.status });
  return out;
}

/* ---- saving ---- */
let waiting = new Map(), sending = null, retry = 0, meta = {}, writes = 0; // meta: a new name or description
const unsaved = () => waiting.size > 0 || Object.keys(meta).length > 0 || sending !== null;
function say(text, bad) { $('status').textContent = text; $('status').className = bad ? 'bad' : '' }
function save(keys) { for (const k of keys) waiting.set(k, items.get(k) ?? null); push() }
async function push() {
  if (sending || !unsaved() || !chart) return;
  clearTimeout(retry); const id = chart.id, sentMeta = meta; sending = waiting; waiting = new Map(); meta = {}; writes++; say('Saving…');
  try {
    const r = await call('PATCH', 'charts/' + id, { changes: Object.fromEntries(sending), ...sentMeta });
    sending = null; writes++; chart.name = r.name; if (document.activeElement !== $('name')) showName();
    if (unsaved()) push(); else say('Saved');
  } catch (e) {
    waiting = new Map([...sending, ...waiting]); meta = { ...sentMeta, ...meta }; sending = null; writes++;
    if (e.status === 0 || e.status >= 500) { say('Not saved yet. Trying again…', true); retry = setTimeout(push, 3000); return }
    waiting.clear(); meta = {}; // trying again would not help
    if (e.status === 404) gone(id, e.message); else { say(`Not saved: ${e.message}`, true); chart.rev = 0 }
  }
}
// Waits for saving to finish. False if it could not.
async function settled() { flush(); push(); for (let i = 0; i < 50 && unsaved(); i++) await new Promise(r => setTimeout(r, 100)); return !unsaved() }
addEventListener('beforeunload', e => { flush(); if (unsaved()) e.preventDefault() });

// changes: [[key, new value or null]]
function commit(changes, before) {
  const step = changes.map(([k, v]) => [k, (before ? before.get(k) : items.get(k)) ?? null, v]).filter(([, a, b]) => JSON.stringify(a) !== JSON.stringify(b));
  if (!step.length) { draw(); return }
  past.push(step); if (past.length > 100) past.shift(); future = []; apply(step, 2);
}
function apply(step, i) {
  for (const s of step) s[i] ? items.set(s[0], { ...s[i] }) : items.delete(s[0]);
  save(step.map(s => s[0])); prune(); draw(); fillPanel();
}
function prune() { // forgets selected items that no longer exist
  if (sel && !items.has(sel)) sel = null;
  if (anchor && !node(anchor)) anchor = null;
  for (const i of picked) if (!node(i)) picked.delete(i);
  if (picked.size === 1) { sel = 'nodes/' + [...picked][0]; picked.clear() }
}
function undo() { flush(); const s = past.pop(); if (s) { future.push(s); apply(s, 1) } }
function redo() { flush(); const s = future.pop(); if (s) { past.push(s); apply(s, 2) } }

/* ---- drawing ---- */
function draw() {
  const want = new Set();
  for (const [id, n] of all('nodes')) {
    want.add(id); let e = els.get(id);
    if (!e) { e = document.createElement('div'); e.append(document.createElement('b'), document.createElement('span'), document.createElement('i')); e.dataset.id = id; e.tabIndex = 0; e.setAttribute('role', 'button'); box.append(e); els.set(id, e) }
    e.className = `node ${n.kind}${sel === 'nodes/' + id ? ' sel one' : picked.has(id) ? ' sel' : ''}`;
    const look = [n.kind, n.w, n.h, n.color, n.dashed, n.line].join();
    if (e.dataset.look !== look) { e.dataset.look = look; e.querySelector('svg')?.remove(); e.append(svg('svg', {}, outline(n))) }
    e.children[0].textContent = n.label; e.children[1].textContent = n.sub; e.setAttribute('aria-label', n.label || 'Unnamed ' + n.kind);
    Object.assign(e.style, { left: n.x + 'px', top: n.y + 'px', width: n.w + 'px', height: n.h + 'px', zIndex: depth(id) * 2 + (n.kind === 'group' ? 0 : 1) });
  }
  for (const [id, e] of els) if (!want.has(id)) { e.remove(); els.delete(id) }
  const boxes = all('nodes').map(x => x[1]); wires.replaceChildren();
  for (const [id, l] of all('links')) {
    const a = node(l.a), b = node(l.b), w = a && b && wire(l, a, b, boxes); if (!w) continue;
    if (sel === 'links/' + id) w.g.prepend(svg('path', { class: 'halo', d: w.d }));
    w.g.append(svg('path', { class: 'hit', d: w.d, 'data-link': id })); wires.append(w.g);
  }
  $('tidy').disabled = !want.size; $('undo').disabled = !chart || !past.length; $('redo').disabled = !chart || !future.length; $('export').disabled = $('save').disabled = $('save-as').disabled = $('print').disabled = $('info').disabled = $('tools').hidden = !chart;
  $('empty').hidden = !chart || want.size > 0;
}
function place() { world.style.transform = `translate(${view.x}px,${view.y}px) scale(${view.k})`; const s = 24 * view.k; stage.style.backgroundSize = `${s}px ${s}px`; stage.style.backgroundPosition = `${view.x}px ${view.y}px` }
const clear = () => stage.clientWidth - (innerWidth > 640 ? 280 : 0); // the width beside the toolbox
function fit() {
  const n = all('nodes').map(x => x[1]), W = clear(), H = stage.clientHeight - (innerWidth > 640 ? 0 : 130); if (!n.length || !W || !H) { view = { x: 20, y: 20, k: 1 }; return place() }
  const b = bounds(n), k = Math.max(.2, Math.min(1.2, (W - 80) / b.w, (H - 80) / b.h));
  view = { k, x: (W - b.w * k) / 2 - b.x * k, y: Math.max(20, (H - b.h * k) / 2) - b.y * k }; place();
}
function zoom(f, cx = stage.clientWidth / 2, cy = stage.clientHeight / 2) { const k = Math.min(3, Math.max(.2, view.k * f)); view.x = cx - (cx - view.x) * k / view.k; view.y = cy - (cy - view.y) * k / view.k; view.k = k; place() }
function reveal(n) {
  const pad = 40, W = clear(), H = stage.clientHeight - (innerWidth > 640 ? 0 : 130);
  const l = n.x * view.k + view.x, r = (n.x + n.w) * view.k + view.x, t = n.y * view.k + view.y, b = (n.y + n.h) * view.k + view.y;
  if (l < pad) view.x += pad - l; else if (r > W - pad) view.x -= r - (W - pad);
  if (t < pad) view.y += pad - t; else if (b > H - pad) view.y -= b - (H - pad);
  place();
}

/* ---- side panel ---- */
const KIND = [['step', 'Step'], ['decision', 'Decision'], ['terminal', 'Start/End'], ['group', 'Group']];
function fillPanel() {
  const it = picked.size ? alike() : sel && items.get(sel), key = picked.size ? 'several' : sel; panel.hidden = !it; if (!it) { panel.replaceChildren(); panel.dataset.key = ''; return }
  // Same item: refresh values in place, so a click that ends an edit still lands on its button.
  if (panel.dataset.key === key) { if (picked.size) $('count').textContent = `${picked.size} boxes selected`; for (const k of ['label', 'sub', 'kind', 'arrow', 'path']) { const e = $('f-' + k); if (e && e !== document.activeElement) e.value = it[k] } return marks(it) }
  panel.dataset.key = key; panel.replaceChildren(); const several = picked.size > 0, isNode = several || sel.startsWith('nodes/');
  const set = patch => { flush(); commit((picked.size ? selected().map(i => 'nodes/' + i) : [sel]).filter(k => items.has(k)).map(k => [k, { ...items.get(k), ...patch }])) };
  const field = (name, key, options) => {
    const l = document.createElement('label'), e = document.createElement(options ? 'select' : 'input'), mine = sel; l.append(name, e); e.id = 'f-' + key;
    for (const [v, t] of options ?? []) e.append(new Option(t, v));
    if (!options) e.maxLength = key === 'sub' ? 600 : 300; e.value = it[key];
    e.addEventListener('change', () => { const c = items.get(mine); if (c) commit([[mine, { ...c, [key]: e.value }]]) }); panel.append(l);
  };
  const row = (...list) => { const r = document.createElement('div'); r.className = 'row'; for (const [t, f, id, tip] of list) { const b = document.createElement('button'); b.type = 'button'; b.textContent = t; if (id) b.id = id; if (tip) b.title = tip; b.onclick = f; r.append(b) } panel.append(r) };
  if (several) { const b = document.createElement('b'); b.id = 'count'; b.textContent = `${picked.size} boxes selected`; panel.append(b) }
  else field(isNode ? 'Name' : 'Label', 'label');
  if (isNode && !several) { field('Detail', 'sub'); field('Shape', 'kind', KIND) }
  const line = document.createElement('label'), lb = document.createElement('button'), lm = document.createElement('div');
  lb.type = 'button'; lb.id = 'f-line'; lb.className = 'picker'; lb.title = 'Line style (D)'; lb.setAttribute('aria-haspopup', 'listbox'); lb.setAttribute('aria-expanded', 'false');
  lm.id = 'f-line-menu'; lm.className = 'picker-menu'; lm.popover = 'auto'; lm.setAttribute('role', 'listbox');
  for (const [v, t] of LINE_OPTS) {
    const o = document.createElement('button'); o.type = 'button'; o.setAttribute('role', 'option'); o.dataset.value = v;
    o.append(document.createTextNode(t), linePreview(v));
    o.onclick = () => { lm.hidePopover(); set({ line: v, dashed: v === 'dashed' }) };
    lm.append(o);
  }
  lb.onclick = () => {
    const r = lb.getBoundingClientRect();
    Object.assign(lm.style, { left: r.left + 'px', top: r.bottom + 4 + 'px', width: r.width + 'px' });
    lm.togglePopover(); lm.querySelector('[aria-selected=true], button')?.focus();
  };
  lm.addEventListener('toggle', e => lb.setAttribute('aria-expanded', e.newState === 'open'));
  lm.addEventListener('keydown', e => {
    const opts = [...lm.querySelectorAll('[role=option]')], i = opts.indexOf(document.activeElement);
    if (e.key === 'ArrowDown') { e.preventDefault(); opts[(i + 1) % opts.length].focus() }
    else if (e.key === 'ArrowUp') { e.preventDefault(); opts[(i - 1 + opts.length) % opts.length].focus() }
  });
  line.append('Line', lb, lm); panel.append(line);
  const colors = document.createElement('div'); colors.className = 'swatches'; colors.setAttribute('role', 'group'); colors.setAttribute('aria-label', 'Color');
  for (const c in PALETTE) { const b = document.createElement('button'); b.type = 'button'; b.dataset.color = c; b.title = c; b.setAttribute('aria-label', c); b.style.background = `var(--${c}-fill)`; b.style.borderColor = `var(--${c}-line)`; b.onclick = () => set({ color: c }); colors.append(b) }
  panel.append(colors);
  if (several) row(...(selected().some(i => node(i)?.kind === 'group') ? [['Ungroup', ungroupSelected, null, 'Ungroup (Ctrl+Shift+G)']] : []), ['Duplicate', duplicate, null, 'Duplicate (Ctrl+D)']);
  else if (isNode) {
    row(['Connect to…', startLink], ['Duplicate', duplicate, null, 'Duplicate (Ctrl+D)']);
    if (it.kind === 'group') row(['Ungroup', ungroupSelected, null, 'Ungroup (Ctrl+Shift+G)']);
  }
  else {
    field('Arrow', 'arrow', [['end', 'At the end'], ['both', 'At both ends'], ['none', 'None']]);
    field('Path', 'path', [['auto', 'Shortest'], ['right', 'Around the right'], ['left', 'Around the left']]);
    row(['Reverse', () => { flush(); const c = items.get(sel); commit([[sel, { ...c, a: c.b, b: c.a }]]) }]);
  }
  row(['Delete', () => remove(), null, 'Delete (Del)'], ['Done', () => select(null), null, 'Done (Esc)']); marks(it);
}
// The color and outline that all selected boxes share, if they do.
const LINE_OPTS = [['solid', 'Solid'], ['dashed', 'Dashed'], ['dotted', 'Dotted']];
const lineOf = it => it.line ?? (it.dashed ? 'dashed' : 'solid');
function linePreview(v) {
  const dash = v === 'dashed' ? { 'stroke-dasharray': '7 5' } : v === 'dotted' ? { 'stroke-dasharray': '2 5', 'stroke-linecap': 'round' } : {};
  return svg('svg', { viewBox: '0 0 64 10', 'aria-hidden': 'true' }, svg('line', { x1: 2, y1: 5, x2: 62, y2: 5, stroke: 'currentColor', 'stroke-width': 2.5, ...dash }));
}
function alike() { const list = selected().map(node), same = f => list.every(n => f(n) === f(list[0])) ? f(list[0]) : null; return { color: same(n => n.color), line: same(lineOf) } }
function marks(it) {
  const v = it.line === null ? '' : lineOf(it), lb = $('f-line'), label = LINE_OPTS.find(([k]) => k === v)?.[1] ?? 'Mixed';
  lb.dataset.value = v; lb.replaceChildren(document.createTextNode(label), ...(v ? [linePreview(v)] : []));
  for (const o of $('f-line-menu').querySelectorAll('[role=option]')) o.setAttribute('aria-selected', o.dataset.value === v);
  for (const b of panel.querySelectorAll('[data-color]')) b.setAttribute('aria-pressed', b.dataset.color === it.color);
}
function flush() { const a = document.activeElement; if (a?.tagName === 'INPUT' && (panel.contains(a) || a === $('name'))) a.blur() }
function select(k) { flush(); anchor = k?.startsWith('nodes/') ? k.slice(6) : null; if (!k && document.activeElement?.closest?.('.node')) document.activeElement.blur(); if (sel === k && !picked.size) return; sel = k; picked.clear(); draw(); fillPanel() }
function selectBoxes(ids) { flush(); sel = null; picked = new Set(ids); prune(); draw(); fillPanel() }
const toggle = id => {
  const now = selected(), has = now.includes(id), next = has ? now.filter(i => i !== id) : [...now, id];
  anchor = has ? (anchor === id ? next.at(-1) ?? null : anchor) : id;
  selectBoxes(next);
};
function selectRange(id, additive) {
  const startId = selected().includes(anchor) ? anchor : selected()[0];
  const from = startId && node(startId), to = node(id);
  if (!to) return;
  if (!from) { select('nodes/' + id); return }
  const x1 = Math.min(from.x, to.x), y1 = Math.min(from.y, to.y);
  const x2 = Math.max(from.x + from.w, to.x + to.w), y2 = Math.max(from.y + from.h, to.y + to.h);
  const inBox = all('nodes').filter(([i, n]) => {
    if (i === startId || i === id) return true;
    if (n.kind === 'group') return n.x >= x1 && n.y >= y1 && n.x + n.w <= x2 && n.y + n.h <= y2;
    const cx = n.x + n.w / 2, cy = n.y + n.h / 2;
    return cx >= x1 && cx <= x2 && cy >= y1 && cy <= y2;
  }).map(x => x[0]);
  selectBoxes(additive ? [...selected(), ...inBox] : inBox);
}
function remove(ids = selected()) {
  if (sel?.startsWith('links/')) return commit([[sel, null]]);
  const out = new Set(ids);
  commit([...ids.map(i => ['nodes/' + i, null]),
    ...all('nodes').filter(([i, n]) => !out.has(i) && out.has(n.parent)).map(([i, n]) => ['nodes/' + i, { ...n, parent: ups(i).find(u => !out.has(u)) ?? '' }]),
    ...all('links').filter(([, l]) => out.has(l.a) || out.has(l.b)).map(([i]) => ['links/' + i, null])]);
}
function put(n) {
  const hits = () => all('nodes').some(([, o]) => o.kind !== 'group' && n.x < o.x + o.w + 8 && o.x < n.x + n.w + 8 && n.y < o.y + o.h + 8 && o.y < n.y + n.h + 8);
  if (n.kind !== 'group') while (hits()) n.y += GRID; // never on top of another box
  n.parent = home(null, n); const id = uid(); commit([['nodes/' + id, n]]); select('nodes/' + id); edit();
}
const edit = () => { $('f-label')?.focus(); $('f-label')?.select() };
function terminalLabel() {
  const list = all('nodes').map(x => x[1]).filter(n => n.kind === 'terminal');
  return !list.length || list.every(n => n.label.trim().toLowerCase() === 'end') ? 'Start' : 'End';
}
function add(kind, pos) {
  flush(); const [w, h] = SIZE[kind], [px, py] = pos ?? [clear() / 2, stage.clientHeight / 3];
  put({ kind, label: { step: 'New step', decision: 'Yes or no?', terminal: terminalLabel(), group: 'New group' }[kind], sub: '', color: 'gray', dashed: false, line: 'solid', parent: '', x: snap((px - view.x) / view.k - w / 2, w), y: snap((py - view.y) / view.k - h / 2, h), w, h });
}
function groupSelected(pos) {
  flush(); const top = selected(); if (!top.length) return add('group', pos);
  if (top.length === 1 && node(top[0])?.kind === 'group') return;
  const allIds = whole(top), idSet = new Set(allIds), b = bounds(allIds.map(node));
  const pad = GRID, topPad = 48;
  const x = settings.snap ? Math.floor((b.x - pad) / GRID) * GRID : b.x - pad;
  const y = settings.snap ? Math.floor((b.y - topPad) / GRID) * GRID : b.y - topPad;
  const right = settings.snap ? Math.ceil((b.x + b.w + pad) / GRID) * GRID : b.x + b.w + pad;
  const bottom = settings.snap ? Math.ceil((b.y + b.h + pad) / GRID) * GRID : b.y + b.h + pad;
  const w = Math.max(160, right - x), h = Math.max(96, bottom - y);
  const g = { kind: 'group', label: 'New group', sub: '', color: 'gray', dashed: false, parent: '', x, y, w, h };
  const groups = all('nodes').filter(([i, n]) => n.kind === 'group' && !idSet.has(i));
  const id = uid(), roots = allIds.filter(i => !idSet.has(node(i).parent)), shared = node(roots[0]).parent;
  g.parent = roots.every(i => node(i).parent === shared) ? shared : home(null, g, groups);
  commit([['nodes/' + id, g], ...roots.map(i => ['nodes/' + i, { ...node(i), parent: id }])]);
  select('nodes/' + id); edit();
}
function ungroupSelected() {
  flush(); const gids = selected().filter(i => node(i)?.kind === 'group'); if (!gids.length) return;
  const out = new Set(gids), freed = all('nodes').filter(([i, n]) => !out.has(i) && out.has(n.parent)).map(x => x[0]);
  remove(gids);
  if (freed.length) selectBoxes(freed);
}
function setKind(kind) {
  flush();
  const changes = selected().flatMap(i => {
    const n = node(i); if (!n || n.kind === 'group' || n.kind === kind) return [];
    const [ow, oh] = SIZE[n.kind], [nw, nh] = SIZE[kind], resize = n.w === ow && n.h === oh;
    const w = resize ? nw : n.w, h = resize ? nh : n.h;
    return [['nodes/' + i, { ...n, kind, w, h, x: resize ? snap(n.x + (n.w - w) / 2, w) : n.x, y: resize ? snap(n.y + (n.h - h) / 2, h) : n.y }]];
  });
  if (changes.length) commit(changes);
}
function cycleLine() {
  flush();
  const keys = (picked.size ? selected().map(i => 'nodes/' + i) : sel ? [sel] : []).filter(k => items.has(k));
  if (!keys.length) return;
  const order = LINE_OPTS.map(x => x[0]), next = order[(order.indexOf(lineOf(items.get(keys[0]))) + 1) % order.length];
  commit(keys.map(k => [k, { ...items.get(k), line: next, dashed: next === 'dashed' }]));
}
function cycleColor() {
  flush();
  const keys = (picked.size ? selected().map(i => 'nodes/' + i) : sel ? [sel] : []).filter(k => items.has(k));
  if (!keys.length) return;
  const order = Object.keys(PALETTE), next = order[(order.indexOf(items.get(keys[0]).color) + 1) % order.length];
  commit(keys.map(k => [k, { ...items.get(k), color: next }]));
}
function branch(dx, dy) {
  flush(); const fromId = sel?.startsWith('nodes/') && !picked.size ? sel.slice(6) : null, from = fromId && node(fromId);
  if (!from || from.kind === 'group') return;
  const kind = 'step', [w, h] = SIZE[kind], gap = GRID * 3;
  let x = snap(dx > 0 ? from.x + from.w + gap : dx < 0 ? from.x - gap - w : from.x + (from.w - w) / 2, w);
  let y = snap(dy > 0 ? from.y + from.h + gap : dy < 0 ? from.y - gap - h : from.y + (from.h - h) / 2, h);
  const hits = () => all('nodes').some(([, o]) => o.kind !== 'group' && x < o.x + o.w + 8 && o.x < x + w + 8 && y < o.y + o.h + 8 && o.y < y + h + 8);
  const [nx, ny] = dx ? [0, h + GRID] : [w + GRID, 0];
  while (hits()) { x = snap(x + nx, w); y = snap(y + ny, h) }
  const n = { kind, label: 'New step', sub: '', color: 'gray', dashed: false, parent: '', x, y, w, h };
  n.parent = home(null, n);
  const id = uid(), linkId = uid();
  commit([['nodes/' + id, n], ['links/' + linkId, { a: fromId, b: id, label: '', color: 'gray', dashed: false, arrow: 'end', path: 'auto' }]]);
  select('nodes/' + id); els.get(id)?.focus({ preventScroll: true }); reveal(n);
}
function tidy() {
  flush(); if (!all('nodes').length) return; const { boxes, paths } = arrange(new Map(all('nodes')), new Map(all('links')));
  const first = [...boxes.values()].reduce((a, b) => b.kind !== 'group' && (a.kind === 'group' || b.y < a.y) ? b : a, { kind: 'group' }), dx = first.w ? snap(first.x, first.w) - first.x : 0, dy = first.h ? snap(first.y, first.h) - first.y : 0;
  commit([...[...boxes].map(([id, n]) => ['nodes/' + id, { ...n, x: n.x + dx, y: n.y + dy }]), ...[...paths].map(([id, path]) => ['links/' + id, { ...items.get('links/' + id), path }])]); fit();
}
function duplicate() { flush(); insert(copied()); if (sel) edit() }

/* ---- copy and paste ---- */
const CLIP = 'application/x-flowcharted';
// The selected boxes, everything inside selected groups, and the lines between them.
function copied() {
  const ids = new Set(whole(selected()));
  return { nodes: Object.fromEntries([...ids].map(i => [i, node(i)])), links: Object.fromEntries(all('links').filter(([, l]) => ids.has(l.a) && ids.has(l.b))) };
}
// Another page can put anything on the clipboard, so take only what this app knows. Null if there is nothing to use.
function readClip(text) {
  try {
    const d = JSON.parse(text), str = (v, n) => String(v ?? '').slice(0, n), one = (v, list) => { if (!list.includes(v)) throw 0; return v }, num = (v, a, b) => { if (!Number.isFinite(v)) throw 0; return Math.min(b, Math.max(a, v)) }, colors = Object.keys(PALETTE), lineOf = o => o.line !== undefined ? one(o.line, ['solid', 'dashed', 'dotted']) : o.dashed === true ? 'dashed' : 'solid';
    const nodes = Object.fromEntries(Object.entries(d.nodes).map(([i, n]) => { const line = lineOf(n); return [i, { kind: one(n.kind, Object.keys(SIZE)), label: str(n.label, 300), sub: str(n.sub, 600), color: one(n.color, colors), dashed: line === 'dashed', line, parent: str(n.parent, 100), x: num(n.x, -1e6, 1e6), y: num(n.y, -1e6, 1e6), w: num(n.w, 80, 1e4), h: num(n.h, 40, 1e4) }] }));
    const links = Object.fromEntries(Object.entries(d.links).filter(([, l]) => Object.hasOwn(nodes, l.a) && Object.hasOwn(nodes, l.b)).map(([i, l]) => { const line = lineOf(l); return [i, { a: l.a, b: l.b, label: str(l.label, 300), color: one(l.color, colors), dashed: line === 'dashed', line, arrow: one(l.arrow, ['end', 'both', 'none']), path: one(l.path, ['auto', 'left', 'right']) }] }));
    return Object.keys(nodes).length ? { nodes, links } : null;
  } catch { return null }
}
// Adds copied boxes where they were, or in the middle of the screen if that is out of sight, and never exactly on top of others.
function insert({ nodes, links }) {
  const list = Object.values(nodes); if (!list.length) return;
  if (items.size + list.length + Object.keys(links).length > 5000) return toast('That is more than one chart can hold.');
  const b = bounds(list), W = clear(), H = stage.clientHeight, cx = (b.x + b.w / 2) * view.k + view.x, cy = (b.y + b.h / 2) * view.k + view.y, taken = new Set(all('nodes').map(([, n]) => n.x + ',' + n.y));
  let dx = 0, dy = 0; if (cx < 0 || cx > W || cy < 0 || cy > H) { dx = near((W / 2 - cx) / view.k, GRID); dy = near((H / 2 - cy) / view.k, GRID) }
  while (list.some(n => taken.has(`${n.x + dx},${n.y + dy}`))) { dx += GRID; dy += GRID }
  const ids = new Map(Object.keys(nodes).map(i => [i, uid()])), groups = all('nodes').filter(([, n]) => n.kind === 'group');
  commit([...Object.entries(nodes).map(([i, o]) => { const n = { ...o, x: o.x + dx, y: o.y + dy }; n.parent = ids.get(o.parent) ?? home(null, n, groups); return ['nodes/' + ids.get(i), n] }),
    ...Object.values(links).map(l => ['links/' + uid(), { ...l, a: ids.get(l.a), b: ids.get(l.b) }])]);
  endLink(); // also clears a message that could cover the new boxes
  selectBoxes([...ids].filter(([i]) => !ids.has(nodes[i].parent)).map(x => x[1]));
}
const busy = e => /INPUT|SELECT|TEXTAREA/.test(e.target.tagName) || !chart || document.querySelector('dialog[open]');
function copy(e) {
  if (busy(e) || !selected().length) return; e.preventDefault(); const c = copied(), ids = Object.keys(c.nodes);
  e.clipboardData.setData(CLIP, JSON.stringify(c)); e.clipboardData.setData('text/plain', Object.values(c.nodes).map(n => n.label).join('\n')); // names, for other apps
  if (e.type === 'cut') remove(ids); toast(`${ids.length} ${ids.length === 1 ? 'box' : 'boxes'} ${e.type === 'cut' ? 'cut' : 'copied'}. Paste here or in another tab.`);
}
document.addEventListener('copy', copy); document.addEventListener('cut', copy);
document.addEventListener('paste', e => { if (busy(e)) return; e.preventDefault(); const c = readClip(e.clipboardData.getData(CLIP)); c ? insert(c) : toast('There are no copied boxes to paste.') });

function startLink() { flush(); linking = sel.slice(6); stage.classList.add('link'); $('hint').textContent = 'Pick the box to connect to, or press Escape' }
function endLink() { linking = null; stage.classList.remove('link'); $('hint').textContent = '' }
function finishLink(b) {
  const a = linking; endLink(); if (a === b || !node(a)) return;
  const id = uid(); commit([['links/' + id, { a, b, label: '', color: 'gray', dashed: false, line: 'solid', arrow: 'end', path: 'auto' }]]); select('links/' + id);
}
// The smallest group whose area holds the middle of the box.
function home(id, n, groups = all('nodes').filter(([, g]) => g.kind === 'group')) {
  const cx = n.x + n.w / 2, cy = n.y + n.h / 2, not = new Set(id && n.kind === 'group' ? [id, ...kids(id)] : []); let best = '', area = Infinity;
  for (const [i, g] of groups) if (!not.has(i) && cx > g.x && cx < g.x + g.w && cy > g.y && cy < g.y + g.h && g.w * g.h < area && g.w * g.h > n.w * n.h) { best = i; area = g.w * g.h }
  return best;
}
// Moves boxes from where they were. When dropped, each joins the group it now sits in, unless its own group moved along.
function shift(before, dx, dy) { for (const [k, n] of before) items.set(k, { ...n, x: n.x + dx, y: n.y + dy }) }
function land(before) {
  const ids = [...before.keys()].map(k => k.slice(6)), set = new Set(ids), groups = all('nodes').filter(([, n]) => n.kind === 'group');
  for (const i of ids.filter(i => !ups(i).some(u => set.has(u)))) items.set('nodes/' + i, { ...node(i), parent: home(i, node(i), groups) });
  commit(ids.map(i => ['nodes/' + i, node(i)]), before);
}
const spots = ids => new Map(ids.map(i => ['nodes/' + i, node(i)]));

/* ---- pointer and keys ---- */
const pts = new Map(); let pinch = null, cursor = null;
const at = e => { const r = stage.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top] };
const spread = () => { const [a, b] = [...pts.values()]; return { d: Math.hypot(a[0] - b[0], a[1] - b[1]), m: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2] } };
function revert() { for (const [k, v] of drag?.before ?? []) items.set(k, v); drag = null; $('area').hidden = true; draw() }
stage.addEventListener('pointerdown', e => {
  cursor = at(e);
  if (e.button || !chart) return; flush(); pts.set(e.pointerId, at(e)); stage.setPointerCapture(e.pointerId);
  if (pts.size === 2) { revert(); pinch = spread(); return } if (pts.size > 2) return;
  const el = e.target.closest('.node'), link = e.target.dataset?.link, [px, py] = at(e);
  if (linking && el) { finishLink(el.dataset.id); drag = { mode: 'none' }; return }
  if (e.shiftKey || e.ctrlKey || e.metaKey) { drag = { mode: 'area', id: el?.dataset.id, px, py, moved: false, shift: e.shiftKey, mod: e.ctrlKey || e.metaKey }; return }
  if (link) { select('links/' + link); drag = { mode: 'none' }; return }
  if (el) { const id = el.dataset.id, size = e.target.tagName === 'I', ids = size ? [id] : whole(picked.has(id) ? selected() : [id]); drag = { mode: size ? 'size' : 'move', id, px, py, before: spots(ids), moved: false }; return }
  drag = { mode: 'pan', px, py, x: view.x, y: view.y, moved: false }; stage.classList.add('pan');
});
stage.addEventListener('pointermove', e => {
  cursor = at(e);
  if (!pts.has(e.pointerId)) return; pts.set(e.pointerId, at(e));
  if (pinch && pts.size === 2) { const n = spread(); view.x += n.m[0] - pinch.m[0]; view.y += n.m[1] - pinch.m[1]; zoom(n.d / (pinch.d || 1), ...n.m); pinch = n; return }
  if (!drag || drag.mode === 'none') return; const [px, py] = at(e), dx = px - drag.px, dy = py - drag.py;
  if (!drag.moved && Math.hypot(dx, dy) < 4) return; drag.moved = true;
  if (drag.mode === 'pan') { view.x = drag.x + dx; view.y = drag.y + dy; place(); return }
  if (drag.mode === 'area') { Object.assign($('area').style, { left: Math.min(px, drag.px) + 'px', top: Math.min(py, drag.py) + 'px', width: Math.abs(dx) + 'px', height: Math.abs(dy) + 'px' }); $('area').hidden = false; return }
  const o = drag.before.get('nodes/' + drag.id);
  if (drag.mode === 'move') {
    const mx = snap(o.x + dx / view.k, o.w) - o.x, my = snap(o.y + dy / view.k, o.h) - o.y; shift(drag.before, mx, my); draw();
    els.get(home(drag.id, node(drag.id)))?.classList.add('over');
  } else { items.set('nodes/' + drag.id, { ...o, w: Math.max(96, near(o.w + dx / view.k, settings.snap ? GRID : 4)), h: Math.max(40, near(o.h + dy / view.k, settings.snap ? GRID / 3 : 4)) }); draw() }
});
function up(e) {
  if (!pts.delete(e.pointerId)) return; stage.classList.remove('pan');
  if (pinch) { if (pts.size < 2) pinch = null; drag = null; return }
  const d = drag; if (e.type === 'pointercancel') return revert();
  drag = null; if (!d || d.mode === 'none') return;
  if (d.mode === 'pan') { if (!d.moved) { endLink(); select(null) } return }
  if (d.mode === 'area') {
    $('area').hidden = true; if (!d.moved) { if (d.id) d.shift ? selectRange(d.id, d.mod) : toggle(d.id); return }
    const [px, py] = at(e), x1 = (Math.min(px, d.px) - view.x) / view.k, y1 = (Math.min(py, d.py) - view.y) / view.k, x2 = (Math.max(px, d.px) - view.x) / view.k, y2 = (Math.max(py, d.py) - view.y) / view.k;
    return selectBoxes([...selected(), ...all('nodes').filter(([, n]) => n.x >= x1 && n.y >= y1 && n.x + n.w <= x2 && n.y + n.h <= y2).map(n => n[0])]);
  }
  if (!d.moved) return select('nodes/' + d.id);
  const k = 'nodes/' + d.id; if (d.mode === 'move') land(d.before); else commit([[k, items.get(k)]], d.before);
  if (!picked.has(d.id)) select(k);
}
stage.addEventListener('pointerup', up); stage.addEventListener('pointercancel', up);
stage.addEventListener('pointerleave', () => { cursor = null });
stage.addEventListener('wheel', e => { e.preventDefault(); const [x, y] = at(e); if (e.ctrlKey || e.metaKey) zoom(Math.exp(-e.deltaY * .01), x, y); else { view.x -= e.deltaX; view.y -= e.deltaY; place() } }, { passive: false });
stage.addEventListener('dblclick', e => { if (!e.shiftKey && document.elementFromPoint(e.clientX, e.clientY)?.closest('.node, .hit') && sel) edit() });
addEventListener('keydown', e => {
  if ((e.key === '/' || e.key === '?') && !e.ctrlKey && !e.metaKey && !e.altKey) {
    if ($('help').open) { e.preventDefault(); $('help').close(); return }
    if (!busy(e)) { e.preventDefault(); openHelp(); return }
  }
  const mod = e.metaKey || e.ctrlKey, key = e.key.toLowerCase();
  if (mod && !e.shiftKey && !e.altKey && key === 'd' && chart && !document.querySelector('dialog[open]')) { e.preventDefault(); if (selected().length) duplicate(); return }
  if (mod && !e.altKey && key === 'g' && chart && !document.querySelector('dialog[open]')) { e.preventDefault(); e.shiftKey ? ungroupSelected() : groupSelected(cursor); return }
  if (busy(e)) return;
  if (e.key === 'Escape') { endLink(); select(null); return }
  if (mod && (key === 'z' || key === 'y')) { e.preventDefault(); key === 'y' || e.shiftKey ? redo() : undo(); return }
  if (mod && key === 'a') { e.preventDefault(); selectBoxes(all('nodes').map(x => x[0])); return }
  const dir = mod && !e.shiftKey && !e.altKey && { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
  if (dir) { e.preventDefault(); if (!e.repeat) branch(...dir); return }
  if (!mod && !e.altKey && !e.shiftKey && key === 'd' && (sel || picked.size)) { e.preventDefault(); cycleLine(); return }
  if (!mod && !e.altKey && !e.shiftKey && key === 'c' && (sel || picked.size)) { e.preventDefault(); cycleColor(); return }
  const shape = !mod && !e.altKey && !e.shiftKey && { 1: 'step', 2: 'decision', 3: 'terminal' }[e.key];
  if (shape) { e.preventDefault(); selected().length ? setKind(shape) : add(shape, cursor); return }
  const el = e.target.closest?.('.node');
  if (el && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); if (linking) finishLink(el.dataset.id); else if (e.shiftKey) selectRange(el.dataset.id, mod); else if (mod) toggle(el.dataset.id); else if (sel === 'nodes/' + el.dataset.id) edit(); else select('nodes/' + el.dataset.id); return }
  if (!sel && !picked.size || e.target.closest?.('button')) return;
  if (e.key === 'Enter' && sel && !picked.size) { e.preventDefault(); edit(); return }
  if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); remove(); return }
  const s = (settings.snap ? GRID : 8) * (e.shiftKey ? 5 : 1), m = { ArrowLeft: [-s, 0], ArrowRight: [s, 0], ArrowUp: [0, -s], ArrowDown: [0, s] }[e.key];
  if (m && selected().length) { e.preventDefault(); const before = spots(whole(selected())); shift(before, ...m); land(before) }
});
panel.addEventListener('submit', e => { e.preventDefault(); flush() });
panel.addEventListener('keydown', e => {
  if (e.key === 'Enter' && e.target.tagName === 'INPUT') { e.preventDefault(); flush(); return }
  if (e.key !== 'Escape') return;
  e.preventDefault(); e.stopPropagation();
  if ($('f-line-menu')?.matches(':popover-open')) { $('f-line-menu').hidePopover(); $('f-line')?.focus(); return }
  endLink(); document.activeElement?.blur();
});
addEventListener('keydown', e => { const key = (e.metaKey || e.ctrlKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase(), act = { s: saveNow, p: print }[key]; if (act) { e.preventDefault(); if (!document.querySelector('dialog[open]')) act() } });
for (const b of document.querySelectorAll('[data-add]')) b.onclick = () => b.dataset.add === 'group' && selected().length ? groupSelected() : add(b.dataset.add);
$('tidy').onclick = tidy; $('undo').onclick = undo; $('redo').onclick = redo; $('in').onclick = () => zoom(1.25); $('out').onclick = () => zoom(.8); $('fit').onclick = fit;

/* ---- opening charts ---- */
const showName = () => { $('name').value = chart?.name ?? ''; document.title = chart ? `${chart.name} · Flowcharted` : 'Flowcharted' };
$('name').addEventListener('change', () => { if (!chart) return; meta.name = chart.name = $('name').value.trim() || 'Untitled chart'; showName(); keepTabs(); push() }); // redrawing the tabs here would lose the click that ended the edit
$('name').addEventListener('keydown', e => { if (e.key === 'Enter') e.target.blur() });
// The tab on screen holds the name field, so its name can be changed in place.
function showTabs() {
  const name = $('name'); name.hidden = !chart;
  const list = tabs.map(t => {
    const tab = document.createElement('div'), x = document.createElement('button'), b = document.createElement('button'); tab.className = t === chart ? 'tab on' : 'tab';
    b.textContent = b.title = t.name; b.onclick = attempt(() => open(t.id)); x.className = 'x'; x.textContent = '×'; x.setAttribute('aria-label', `Close ${t.name}`); x.onclick = attempt(() => closeTab(t.id));
    tab.append(t === chart ? name : b, x); return tab;
  });
  $('tabs').replaceChildren(...list, ...(chart ? [] : [name])); $('tabs').querySelector('.on')?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  keepTabs();
}
function keepTabs() { $('tabs').querySelector('.on .x')?.setAttribute('aria-label', `Close ${chart.name}`); sessionStorage.setItem('tabs', JSON.stringify(tabs.map(({ id, name }) => ({ id, name })))) } // so a reload keeps them
function take(c) {
  const live = new Map([...Object.entries(c.nodes).map(([k, v]) => ['nodes/' + k, v]), ...Object.entries(c.links).map(([k, v]) => ['links/' + k, v])]);
  for (const k of [...items.keys()]) if (!live.has(k)) items.delete(k);
  for (const [k, v] of live) items.set(k, v);
  chart.name = c.name; chart.rev = c.rev; if (document.activeElement !== $('name')) showName();
  prune(); draw(); fillPanel();
}
function clearStage() { if (chart) Object.assign(chart, { past, future, view }); chart = null; items.clear(); sel = null; picked.clear(); anchor = null; drag = null; $('area').hidden = true; past = []; future = []; endLink(); history.replaceState(null, '', location.pathname); showName(); say(''); draw(); fillPanel() }
const STILL = 'The open chart has changes that are not saved yet. Try again in a moment.';
let asked = 0;
async function open(id, keepBox) {
  const turn = ++asked; let c;
  try { do { if (chart && !await settled()) throw new Error(STILL); c = await call('GET', 'charts/' + id); if (turn !== asked) return } while (unsaved()) } // an edit can arrive while loading
  catch (e) { if (e.status === 404) { tabs = tabs.filter(t => t.id !== id || t === chart); showTabs() } throw e }
  clearStage(); let t = tabs.find(t => t.id === id); if (!t) tabs.push(t = { id, past: [], future: [] });
  chart = t; past = t.past; future = t.future; take(c); showTabs(); history.replaceState(null, '', '#' + id); say('Saved');
  if (t.view) { view = t.view; place() } else fit(); if (!keepBox) $('start').close();
}
// Takes a chart off the screen without touching its file, and shows its neighbor.
async function drop(id, keepBox) {
  const i = tabs.findIndex(t => t.id === id); if (i < 0) return; const active = tabs[i] === chart; if (active) clearStage();
  tabs.splice(i, 1); showTabs(); if (active && tabs.length) await open(tabs[Math.min(i, tabs.length - 1)].id, keepBox);
}
async function closeTab(id) { if (chart?.id === id && !await settled()) throw new Error(STILL); await drop(id); if (!tabs.length) openStart() }
async function gone(id, text) { await drop(id).catch(() => {}); openStart(text) }
async function saveNow() { if (chart && await settled()) toast('Saved. Your charts also save by themselves as you work.') }
function toast(text) { $('hint').textContent = text; setTimeout(() => { if ($('hint').textContent === text) $('hint').textContent = '' }, 6000) }
// Picks up changes made in another tab or on another device.
async function refresh() {
  if (!chart || document.hidden || unsaved() || drag) return; const id = chart.id, before = writes;
  try {
    const c = await call('GET', `charts/${id}?rev=${chart.rev}`);
    if (c && chart?.id === id && writes === before && !unsaved() && !drag) take(c);
    if ($('status').className) say('Saved');
  } catch (e) { if (chart?.id !== id) return; if (e.status === 404) gone(id, e.message); else say('The server can’t be reached.', true) }
}
setInterval(refresh, 5000); document.addEventListener('visibilitychange', refresh);

const message = (text, bad) => { $('start-message').textContent = text; $('start-message').className = bad ? 'bad' : '' };
const attempt = f => async () => { try { message(''); await f() } catch (e) { $('start').open ? message(e.message, true) : openStart(e.message, true) } };
const when = iso => new Date(iso).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' });
async function openStart(text = '', bad) {
  message(text, bad); $('start-close').hidden = !chart; if (!$('start').open) $('start').showModal(); await list().catch(e => message(e.message, true));
}
async function list() {
  const { charts, trash, unreadable } = await call('GET', 'charts');
  const entry = (c, note, ...buttons) => { const li = document.createElement('li'); for (const [t, f, cls] of buttons) { const b = document.createElement('button'); b.onclick = attempt(f); if (cls) { b.className = cls; const n = document.createElement('b'), s = document.createElement('small'); n.textContent = c.name; s.textContent = note; b.append(n, s) } else { b.textContent = t; b.setAttribute('aria-label', `${t} ${c.name}`) } li.append(b) } return li };
  $('saved').replaceChildren(...charts.map(c => entry(c, `${c.boxes} ${c.boxes === 1 ? 'box' : 'boxes'}, changed ${when(c.updated)}`,
    ['Open', () => open(c.id), 'open'], ['Duplicate', async () => { if (chart) await settled(); await call('POST', `charts/${c.id}/duplicate`, {}); await list() }],
    ['Delete', async () => { if (chart?.id === c.id && !await settled()) throw new Error(STILL); await call('DELETE', 'charts/' + c.id); await drop(c.id, true).catch(() => {}); $('start-close').hidden = !chart; await list(); message(`“${c.name}” is in the trash.`) }])));
  if (!charts.length) $('saved').innerHTML = '<li>No charts yet.</li>';
  $('trash').hidden = !trash.length; $('backup').hidden = !charts.length;
  $('trashed').replaceChildren(...trash.map(c => { const li = entry(c, '', ['Restore', async () => { await call('POST', `trash/${c.id}/restore`, {}); await list(); message(`“${c.name}” is back.`) }]), n = document.createElement('span'); n.className = 'open'; n.textContent = c.name; li.prepend(n); return li }));
  if (unreadable.length) message(`These files in the charts folder could not be read and were left alone: ${unreadable.join(', ')}`, true);
}
for (const b of document.querySelectorAll('#menu button')) b.addEventListener('click', () => $('menu').hidePopover());
$('open').onclick = async () => { if (chart) await settled(); openStart() }; $('save').onclick = saveNow;
$('start-close').onclick = () => $('start').close(); $('start').addEventListener('cancel', e => { if (!chart) e.preventDefault() });
$('blank').onclick = $('new').onclick = $('plus').onclick = attempt(async () => open((await call('POST', 'charts', {})).id));
$('example').onclick = attempt(async () => open((await call('POST', 'charts', { example: true })).id));
$('import').onclick = $('import-file').onclick = () => $('file').click();
$('file').onchange = attempt(async () => {
  const f = $('file').files[0]; if (!f) return; const bytes = await f.arrayBuffer(); $('file').value = '';
  const csv = /\.csv$/i.test(f.name) && csvToChart(decode(bytes), f.name.slice(0, -4)), content = csv ? csv.chart : new TextDecoder().decode(bytes);
  const { charts } = await call('POST', 'import', content);
  if (charts.length === 1) { await open(charts[0].id); if (csv) $('hint').textContent = csv.note; return } await openStart(`${charts.length} charts imported.`);
});

/* ---- export ---- */
const tell = (text, bad) => { $('export-message').textContent = text; $('export-message').className = bad ? 'bad' : '' };
const choose = (name, value) => { document.querySelector(`input[name=${name}][value=${value}]`).checked = true };
const chosen = name => document.querySelector(`input[name=${name}]:checked`).value;
// Hands over a finished file: as a download, or into data/exports on the machine that runs the app.
async function deliver(blob, name, ext, where) {
  if (where === 'server') { const { file } = await call('POST', 'exports?name=' + encodeURIComponent(`${name}.${ext}`), blob); return toast(`Saved as data/exports/${file} on the machine running Flowcharted.`) }
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = `${name.replace(/[\\/:*?"<>|]/g, '-')}.${ext}`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 60000);
}
// The open chart as a file, with every change in it.
async function chartFile(name) { if (!await settled()) throw Object.assign(new Error(STILL), { status: 0 }); return new Blob([JSON.stringify({ ...await call('GET', `charts/${chart.id}/file`), name }, null, 1)], { type: 'application/json' }) }
const drawing = () => { const n = all('nodes'); return picture(chart.name, new Map(n), all('links').map(l => l[1]).filter(l => node(l.a) && node(l.b)), n.map(([id, v]) => [id, depth(id) * 2 + (v.kind === 'group' ? 0 : 1)]).sort((a, b) => a[1] - b[1]).map(x => x[0])) };
const MAKE = { pdf: async () => toPDF(chart.name, await drawing()), png: async () => toPNG(await drawing()), svg: async () => (await drawing()).blob, json: () => chartFile(chart.name) };
$('export').onclick = () => {
  flush(); const none = !all('nodes').length; choose('export-to', 'device'); for (const f of ['pdf', 'png', 'svg']) document.querySelector(`[name=format][value=${f}]`).disabled = none;
  choose('format', none ? 'json' : settings.format); tell(none ? 'A blank chart has no picture yet.' : ''); $('exporter').showModal();
};
$('export-close').onclick = () => $('exporter').close();
$('export-go').onclick = async () => {
  const ext = chosen('format');
  try { tell(''); await deliver(await MAKE[ext](), chart.name, ext, chosen('export-to')); $('exporter').close() } catch (e) { tell(e.status !== undefined ? e.message : 'The export did not work. Check the connection and try again.', true) }
};

/* ---- print, info, settings, help ---- */
async function print() {
  flush(); if (!chart) return; if (!all('nodes').length) return toast('A blank chart has nothing to print yet.');
  try {
    const { w, h, blob } = await drawing(), img = new Image(); img.src = URL.createObjectURL(blob); await img.decode();
    $('paper').replaceChildren(img); $('paper').className = w > h ? 'wide' : ''; document.body.classList.add('printing');
    addEventListener('afterprint', () => { document.body.classList.remove('printing'); $('paper').replaceChildren(); URL.revokeObjectURL(img.src) }, { once: true });
    window.print();
  } catch { toast('The chart could not be prepared for printing. Check the connection and try again.') }
}
$('print').onclick = print;
$('info').onclick = async () => {
  try {
    if (!await settled()) throw new Error(STILL); const c = await call('GET', 'charts/' + chart.id), count = (o, one, many) => { const n = Object.keys(o).length; return `${n} ${n === 1 ? one : many}` };
    const facts = { Name: c.name, Holds: `${count(c.nodes, 'box', 'boxes')}, ${count(c.links, 'line', 'lines')}`, Created: when(c.created), Changed: when(c.updated), File: `data/charts/${c.id}.json` };
    $('facts').replaceChildren(...Object.entries(facts).flatMap(([k, v]) => { const dt = document.createElement('dt'), dd = document.createElement('dd'); dt.textContent = k; dd.textContent = v; return [dt, dd] }));
    $('description').value = c.description; $('info-message').textContent = ''; $('info-box').showModal();
  } catch (e) { toast(e.message) }
};
$('info-form').onsubmit = async e => { e.preventDefault(); meta.description = $('description').value; if (await settled()) $('info-box').close(); else { $('info-message').className = 'bad'; $('info-message').textContent = 'Not saved yet. Trying again…' } };
$('settings-button').onclick = () => { flush(); $('set-snap').checked = settings.snap; $('set-theme').value = settings.theme; $('set-format').value = settings.format; $('settings').showModal() };
$('settings').onchange = () => { settings.snap = $('set-snap').checked; settings.theme = $('set-theme').value; settings.format = $('set-format').value; theme(); try { localStorage.setItem('settings', JSON.stringify(settings)) } catch { /* lasts until the page closes */ } };
// Loaded with the page, so Help still opens if the server goes away. If that failed, opening Help tries again.
async function loadGuide() {
  if ($('guide').childElementCount) return;
  try { const r = await fetch('guide.md'); if (!r.ok) throw 0; $('guide').replaceChildren(...topics(await r.text())) }
  catch { $('guide').textContent = 'The guide could not be loaded. Close Help and open it again.' }
}
loadGuide();
function openHelp() { flush(); loadGuide(); $('help').showModal(); call('GET', 'version').then(v => { $('version').textContent = v.version }, () => {}) }
$('help-button').onclick = openHelp;
for (const b of document.querySelectorAll('[data-close]')) b.onclick = () => b.closest('dialog').close();

const saverSays = text => { $('saver-message').textContent = text; $('saver-message').className = 'bad' };
$('save-as').onclick = () => { flush(); saverSays(''); choose('save-to', 'server'); $('saver-name').value = chart.name; $('saver').showModal(); $('saver-name').select() };
$('saver-close').onclick = () => $('saver').close();
$('saver-form').onsubmit = async e => {
  e.preventDefault(); const name = $('saver-name').value.trim() || 'Untitled chart'; saverSays('');
  try {
    if (chosen('save-to') === 'device') await deliver(await chartFile(name), name, 'json', 'device');
    else { if (!await settled()) throw new Error(STILL); const copy = await call('POST', `charts/${chart.id}/duplicate`, { name }); await open(copy.id); toast(`Saved as “${copy.name}”.`) }
    $('saver').close();
  } catch (e) { saverSays(e.message) }
};

// The bare address asks what to open. An address with a chart in it opens that chart.
place(); draw(); showName();
const wanted = location.hash.slice(1);
if (/^[a-z0-9]{12}$/.test(wanted)) {
  try { tabs = JSON.parse(sessionStorage.getItem('tabs') ?? '[]').map(t => ({ ...t, past: [], future: [] })) } catch { /* start with none */ }
  if (!tabs.some(t => t.id === wanted)) tabs = []; open(wanted).catch(e => openStart(e.message, true));
} else openStart();
