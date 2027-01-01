// The chart file format, and the folder of files that holds the charts.
import fs from 'node:fs';
import path from 'node:path';
import { randomBytes } from 'node:crypto';

export const VERSION = 1;
export const KINDS = ['step', 'decision', 'terminal', 'group'];
export const COLORS = ['gray', 'blue', 'green', 'orange', 'red', 'purple'];
const ARROWS = ['end', 'both', 'none'], PATHS = ['auto', 'left', 'right'], LINES = ['solid', 'dashed', 'dotted'];
const MAX_ITEMS = 5000;

export class Bad extends Error { constructor(message, status = 400) { super(message); this.status = status } }

/* ---- checking ---- */
const isObject = v => v !== null && typeof v === 'object' && !Array.isArray(v);
const ITEM_ID = /^[A-Za-z0-9][\w.-]{0,99}$/;
function text(v, max, what, lines) {
  if (v === undefined) return '';
  if (typeof v !== 'string') throw new Bad(`${what} must be text.`);
  // Control characters and broken pairs would make an exported SVG unreadable.
  return v.toWellFormed().replace(lines ? /[\u0000-\u0009\u000b-\u001f\u007f\ufffe\uffff]/g : /[\u0000-\u001f\u007f\ufffe\uffff]/g, ' ').slice(0, max);
}
function pick(v, list, what) {
  if (v === undefined) return list[0];
  if (!list.includes(v)) throw new Bad(`${what} is not one this app knows.`);
  return v;
}
function number(v, min, max, what) {
  if (typeof v !== 'number' || !Number.isFinite(v)) throw new Bad(`${what} must be a number.`);
  return Math.min(max, Math.max(min, v));
}
const itemId = (v, what) => { if (typeof v !== 'string' || !ITEM_ID.test(v)) throw new Bad(`${what} is not valid.`); return v };

const lineStyle = d => d.line !== undefined ? pick(d.line, LINES, 'A line style') : d.dashed === true ? 'dashed' : 'solid';
function cleanNode(d) {
  if (!isObject(d)) throw new Bad('A box is not valid.');
  const line = lineStyle(d);
  return {
    kind: pick(d.kind, KINDS, 'A shape'), label: text(d.label, 300, 'A name'), sub: text(d.sub, 600, 'A detail'),
    color: pick(d.color, COLORS, 'A color'), dashed: line === 'dashed', line, parent: d.parent ? itemId(d.parent, 'A group reference') : '',
    x: number(d.x, -1e6, 1e6, 'A position'), y: number(d.y, -1e6, 1e6, 'A position'),
    w: number(d.w, 80, 1e4, 'A width'), h: number(d.h, 40, 1e4, 'A height')
  };
}
function cleanLink(d) {
  if (!isObject(d)) throw new Bad('A line is not valid.');
  const line = lineStyle(d);
  return {
    a: itemId(d.a, 'The start of a line'), b: itemId(d.b, 'The end of a line'), label: text(d.label, 300, 'A label'),
    color: pick(d.color, COLORS, 'A color'), dashed: line === 'dashed', line,
    arrow: pick(d.arrow, ARROWS, 'An arrow'), path: pick(d.path, PATHS, 'A path')
  };
}
function cleanSet(set, clean) {
  if (set === undefined) return {};
  if (!isObject(set)) throw new Bad('The chart is not valid.');
  return Object.fromEntries(Object.entries(set).map(([id, d]) => [itemId(id, 'An item name'), clean(d)]));
}
const about = v => text(v, 2000, 'The description', true);
const chartName = v => text(v, 120, 'The chart name').trim() || 'Untitled chart';
const date = v => typeof v === 'string' && !Number.isNaN(Date.parse(v)) ? new Date(v).toISOString() : new Date().toISOString();

// Checks one chart and returns a clean copy, or throws Bad.
export function cleanChart(d) {
  if (!isObject(d) || d.format !== 'flowcharted') throw new Bad('This is not a flow chart file.');
  if (!Number.isInteger(d.version) || d.version < 1) throw new Bad('The file has no valid format version.');
  if (d.version > VERSION) throw new Bad('This file was made by a newer version of the app. Update the app, then import it again.');
  const nodes = cleanSet(d.nodes, cleanNode), links = cleanSet(d.links, cleanLink);
  if (Object.keys(nodes).length + Object.keys(links).length > MAX_ITEMS) throw new Bad(`A chart can hold at most ${MAX_ITEMS} items.`);
  // A line or group reference can outlive its box when two tabs edit at once. Neither can be seen, so tidy them away.
  for (const [id, l] of Object.entries(links)) if (!Object.hasOwn(nodes, l.a) || !Object.hasOwn(nodes, l.b)) delete links[id];
  for (const n of Object.values(nodes)) if (n.parent && !Object.hasOwn(nodes, n.parent)) n.parent = '';
  return { format: 'flowcharted', version: VERSION, name: chartName(d.name), description: about(d.description), created: date(d.created), updated: date(d.updated), nodes, links };
}

// The first prototype saved one unnamed chart as {"nodes/id": …, "links/id": …}.
function fromPrototype(d) {
  const out = { format: 'flowcharted', version: 1, name: 'Imported chart', nodes: {}, links: {} };
  for (const [key, v] of Object.entries(d)) {
    const [set, id] = key.split('/');
    if (!isObject(v)) throw new Bad('This is not a flow chart file.');
    if (set === 'nodes') out.nodes[id] = {
      kind: v.kind === 'group' ? 'group' : 'step', label: v.label, sub: v.sub, parent: v.parent, dashed: v.on === false,
      color: v.kind === 'group' ? 'blue' : v.kind === 'cloud' ? 'orange' : 'gray', x: v.x ?? 0, y: v.y ?? 0, w: v.w ?? 176, h: v.h ?? 56
    };
    else out.links[id] = {
      a: v.a, b: v.b, label: v.label, dashed: v.on === false, arrow: ['tunnel', 'traffic'].includes(v.kind) ? 'end' : 'none',
      color: v.kind === 'tunnel' ? 'orange' : v.kind === 'traffic' ? 'green' : 'gray'
    };
  }
  return out;
}

// One chart, a backup of all charts, or a prototype file. Returns clean charts, or throws Bad.
export function readImport(d) {
  if (!isObject(d)) throw new Bad('This is not a flow chart file.');
  if (d.format === 'flowcharted-backup') {
    if (d.version !== 1) throw new Bad('This backup was made by a newer version of the app. Update the app, then import it again.');
    if (!Array.isArray(d.charts) || !d.charts.length) throw new Bad('This backup holds no charts.');
    return d.charts.map(cleanChart);
  }
  const keys = Object.keys(d);
  if (!d.format && keys.length && keys.every(k => /^(nodes|links)\/[^/]+$/.test(k))) return [cleanChart(fromPrototype(d))];
  return [cleanChart(d)];
}

/* ---- files ---- */
const FILE = /^([a-z0-9]{12})\.json$/;
export class Store {
  constructor(dir) {
    this.charts = new Map(); this.unreadable = [];
    this.dir = path.join(dir, 'charts'); this.trashDir = path.join(dir, 'trash'); this.exportsDir = path.join(dir, 'exports');
    fs.mkdirSync(this.dir, { recursive: true }); fs.mkdirSync(this.trashDir, { recursive: true });
    fs.accessSync(this.dir, fs.constants.W_OK); // fail at start, not on the first edit
    for (const f of fs.readdirSync(this.dir)) {
      if (!f.endsWith('.json') || f.startsWith('.')) continue;
      try {
        if (!FILE.test(f)) throw new Error('unexpected file name');
        this.charts.set(f.slice(0, -5), { ...cleanChart(JSON.parse(fs.readFileSync(path.join(this.dir, f), 'utf8'))), rev: Date.now() });
      } catch (e) { this.unreadable.push(f); console.error(`Left alone, could not read ${f}: ${e.message}`) }
    }
  }
  file(id) { return path.join(this.dir, id + '.json') }
  get(id) { const c = this.charts.get(id); if (!c) throw new Bad('This chart no longer exists.', 404); return c }
  data(id) { const { rev, ...chart } = this.get(id); return chart }
  // Writes a new file, then swaps it in, so a crash cannot leave a half-written chart.
  write(id, chart) {
    const { rev, ...data } = chart, tmp = this.file(id) + '.tmp', fd = fs.openSync(tmp, 'w');
    try { fs.writeFileSync(fd, JSON.stringify(data, null, 1)); fs.fsyncSync(fd) } finally { fs.closeSync(fd) }
    fs.renameSync(tmp, this.file(id));
    this.charts.set(id, { ...data, rev: Math.max(Date.now(), (this.charts.get(id)?.rev ?? 0) + 1) });
    return { id, name: data.name, rev: this.charts.get(id).rev };
  }
  list() {
    return [...this.charts].map(([id, c]) => ({ id, name: c.name, updated: c.updated, boxes: Object.keys(c.nodes).length }))
      .sort((a, b) => b.updated.localeCompare(a.updated));
  }
  freeName(name) {
    const used = new Set([...this.charts.values()].map(c => c.name)); if (!used.has(name)) return name;
    let n = 2; while (used.has(`${name} (${n})`)) n++; return `${name} (${n})`;
  }
  add(charts) {
    const done = [];
    try {
      for (const c of charts) done.push(this.write(randomBytes(6).toString('hex'), { ...c, name: this.freeName(c.name) }));
    } catch (e) { for (const { id } of done) { this.charts.delete(id); fs.rmSync(this.file(id), { force: true }) } throw e }
    return done;
  }
  create(name) { return this.add([cleanChart({ format: 'flowcharted', version: VERSION, name })])[0] }
  duplicate(id, name) { const now = new Date().toISOString(), c = this.data(id); return this.add([{ ...c, name: name === undefined ? c.name : chartName(name), created: now, updated: now }])[0] }
  // Puts an exported file in the exports folder. Never overwrites one.
  saveExport(name, content) {
    const m = text(name ?? undefined, 300, 'The file name').match(/^(.*)\.(pdf|png|svg|json)$/s); if (!m) throw new Bad('This kind of file cannot be saved.');
    let base = m[1].replace(/[\\/:*?"<>|]/g, '-').replace(/^[.\s]+|[.\s]+$/g, '') || 'Untitled chart'; while (Buffer.byteLength(base) > 200) base = [...base].slice(0, -1).join('');
    fs.mkdirSync(this.exportsDir, { recursive: true });
    for (let n = 1; ; n++) {
      const file = `${base}${n > 1 ? ` (${n})` : ''}.${m[2]}`, full = path.join(this.exportsDir, file); let fd;
      try { fd = fs.openSync(full, 'wx') } catch (e) { if (e.code === 'EEXIST') continue; throw e }
      try { fs.writeFileSync(fd, content) } catch (e) { fs.rmSync(full, { force: true }); throw e } finally { fs.closeSync(fd) }
      return { file };
    }
  }
  // changes: {"nodes/id": box or null, "links/id": line or null}. All of them are saved, or none.
  change(id, { name, description, changes }) {
    const chart = this.get(id), nodes = { ...chart.nodes }, links = { ...chart.links };
    if (changes !== undefined && !isObject(changes)) throw new Bad('The change is not valid.');
    for (const [key, v] of Object.entries(changes ?? {})) {
      const m = key.match(/^(nodes|links)\/(.+)$/); if (!m) throw new Bad('The change is not valid.');
      const set = m[1] === 'nodes' ? nodes : links; itemId(m[2], 'An item name');
      if (v === null) delete set[m[2]]; else set[m[2]] = (m[1] === 'nodes' ? cleanNode : cleanLink)(v);
    }
    if (Object.keys(nodes).length + Object.keys(links).length > MAX_ITEMS) throw new Bad(`A chart can hold at most ${MAX_ITEMS} items.`);
    return this.write(id, { ...chart, name: name === undefined ? chart.name : chartName(name), description: description === undefined ? chart.description : about(description), updated: new Date().toISOString(), nodes, links });
  }
  remove(id) { this.get(id); fs.renameSync(this.file(id), path.join(this.trashDir, id + '.json')); this.charts.delete(id) }
  trash() {
    return fs.readdirSync(this.trashDir).filter(f => FILE.test(f)).flatMap(f => {
      const file = path.join(this.trashDir, f);
      try { return [{ id: f.slice(0, -5), name: cleanChart(JSON.parse(fs.readFileSync(file, 'utf8'))).name, deleted: fs.statSync(file).ctime.toISOString() }] } catch { return [] }
    }).sort((a, b) => b.deleted.localeCompare(a.deleted));
  }
  restore(id) {
    const file = path.join(this.trashDir, id + '.json');
    if (!FILE.test(id + '.json') || !fs.existsSync(file) || this.charts.has(id)) throw new Bad('This chart is not in the trash.', 404);
    const chart = cleanChart(JSON.parse(fs.readFileSync(file, 'utf8')));
    const saved = this.write(id, { ...chart, name: this.freeName(chart.name) }); fs.rmSync(file); return saved;
  }
  backup() { return { format: 'flowcharted-backup', version: 1, made: new Date().toISOString(), charts: [...this.charts.keys()].map(id => this.data(id)) } }
}
