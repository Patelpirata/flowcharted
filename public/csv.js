// Turns a CSV file into a chart: one row per box, and one column that says which box it follows.
import { arrange } from './layout.js';

const ID = ['id', 'distinguishedname', 'employeeid', 'employeenumber', 'samaccountname', 'userprincipalname', 'email', 'mail', 'number', 'step'];
const NAME = ['name', 'displayname', 'fullname', 'label', 'task', 'activity', 'step', 'title'];
const DETAIL = ['title', 'jobtitle', 'role', 'position', 'detail', 'details', 'description', 'department'];
const FROM = ['manager', 'managerid', 'reportsto', 'supervisor', 'parent', 'parentid'];

// Excel and PowerShell do not always save as UTF-8.
export function decode(buffer) {
  const b = new Uint8Array(buffer);
  if (b[0] === 0xff && b[1] === 0xfe) return new TextDecoder('utf-16le').decode(b);
  try { return new TextDecoder('utf-8', { fatal: true }).decode(b) } catch { return new TextDecoder('windows-1252').decode(b) }
}

export function parse(text) {
  text = text.replace(/^\ufeff/, '').replace(/^#TYPE.*\r?\n/, ''); // PowerShell can add a #TYPE line
  const top = text.split(/\r?\n/, 1)[0].replace(/"[^"]*"/g, ''), mark = [',', ';', '\t'].reduce((a, b) => top.split(b).length > top.split(a).length ? b : a);
  const rows = []; let row = [], cell = '', quoted = false;
  const endCell = () => { row.push(cell.trim()); cell = '' }, endRow = () => { endCell(); if (row.some(Boolean)) rows.push(row); row = [] };
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) { if (c !== '"') cell += c; else if (text[i + 1] === '"') { cell += c; i++ } else quoted = false }
    else if (c === '"' && !cell.trim()) { quoted = true; cell = '' }
    else if (c === mark) endCell();
    else if (c === '\n' || c === '\r') endRow();
    else cell += c;
  }
  if (quoted) throw new Error('This CSV file has a quotation mark that is never closed.');
  endRow(); return rows;
}

export function csvToChart(text, name) {
  const [head = [], ...rows] = parse(text); if (!rows.length) throw new Error('This CSV file needs a row of column names and at least one row below it.');
  const titles = head.map(h => h.toLowerCase().replace(/[\s_-]/g, '')), columns = list => list.map(t => titles.indexOf(t)).filter(i => i >= 0);
  const label = columns(NAME)[0] ?? 0, detail = columns(DETAIL).filter(i => i !== label), from = columns(FROM), ids = columns(ID);
  const first = (row, list) => list.map(i => row[i]).find(Boolean) ?? '';

  // Finds the row that a cell refers to, by ID first, then by name. A value that fits two rows fits neither.
  const indexes = [...new Set([...ids, label])].map(i => { const m = new Map(); rows.forEach((r, n) => { const k = r[i]?.toLowerCase(); if (k) m.set(k, m.has(k) ? null : n) }); return m });
  const find = value => {
    const cn = value.match(/^CN=((?:\\.|[^,\\])+)/i)?.[1].replace(/\\(.)/g, '$1'); // Active Directory: "CN=Ann Lee,OU=Staff,DC=…"
    for (const v of [value, cn]) if (v) for (const m of indexes) if (m.get(v.toLowerCase()) != null) return m.get(v.toLowerCase());
  };
  let missed = 0;
  const parents = rows.map((r, i) => { const value = first(r, from); if (!value) return; const p = find(value); if (p === undefined) missed++; return p === i ? undefined : p });

  const boxes = rows.map(r => {
    const title = r[label] || first(r, ids), sub = first(r, detail), tall = Math.ceil(title.length / 20) * 20 + Math.ceil(sub.length / 24) * 17 + 16;
    return { kind: 'step', label: title, sub, x: 0, y: 0, w: 200, h: Math.max(56, Math.ceil(tall / 4) * 4) };
  });
  const links = new Map(parents.flatMap((p, i) => p === undefined ? [] : [['l' + i, { a: 'n' + p, b: 'n' + i }]])), tidy = arrange(new Map(boxes.map((b, i) => ['n' + i, b])), links);
  return {
    chart: { format: 'flowcharted', version: 1, name, nodes: Object.fromEntries(tidy.boxes), links: Object.fromEntries([...links].map(([id, l]) => [id, { ...l, path: tidy.paths.get(id) }])) },
    note: !from.length ? 'No Parent or Manager column was found, so the boxes are not connected.' : missed ? `${missed} ${missed === 1 ? 'connection' : 'connections'} did not match exactly one row and ${missed === 1 ? 'was' : 'were'} left out.` : ''
  };
}
