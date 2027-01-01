// Serves the editor and saves charts as files. No dependencies.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { Store, Bad, readImport } from './charts.js';

const PORT = process.env.PORT || 8090, store = new Store(process.env.DATA_DIR || '/data');
const example = JSON.parse(fs.readFileSync(new URL('./example.json', import.meta.url), 'utf8'));
const { version } = JSON.parse(fs.readFileSync(new URL('./package.json', import.meta.url), 'utf8'));
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.woff2': 'font/woff2', '.txt': 'text/plain; charset=utf-8', '.svg': 'image/svg+xml', '.md': 'text/markdown; charset=utf-8' };
const PUBLIC = new URL('./public/', import.meta.url);
// A NAS or computer can add its own folders and hidden files here, such as @eaDir or .DS_Store. Skip them.
const files = fs.readdirSync(PUBLIC, { withFileTypes: true }).filter(f => f.isFile() && !f.name.startsWith('.') && TYPES[path.extname(f.name)]).map(f => f.name);
const pages = new Map(files.map(f => [f === 'index.html' ? '/' : '/' + f, [fs.readFileSync(new URL(f, PUBLIC)), TYPES[path.extname(f)]]]));
const HEADERS = {
  'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer', 'Cache-Control': 'no-cache',
  'Content-Security-Policy': "default-src 'self'; img-src 'self' blob: data:; font-src 'self' data:; frame-ancestors 'none'; base-uri 'none'; form-action 'self'"
};

// A page on another website, open in the same browser, must not be able to change charts.
function fromElsewhere(req) {
  const site = req.headers['sec-fetch-site'], origin = req.headers.origin;
  if (site) return site !== 'same-origin' && site !== 'none'; // sent only over HTTPS and on localhost
  if (!origin) return false; // not a browser
  try { return new URL(origin).host !== req.headers.host } catch { return true }
}
async function bytes(req, limit) {
  const parts = []; let size = 0;
  for await (const c of req) { size += c.length; if (size <= limit) parts.push(c) } // read to the end, so the reply arrives
  if (size > limit) throw new Bad('This file is too large.', 413);
  return Buffer.concat(parts);
}
async function body(req, limit) {
  if (!/^application\/json\b/.test(req.headers['content-type'] ?? '')) throw new Bad('Send JSON.', 415);
  const content = await bytes(req, limit); try { return JSON.parse(content.toString('utf8')) } catch { throw new Bad('This file is not valid JSON.') }
}
const download = (name, data) => ({
  data, headers: { 'Content-Disposition': `attachment; filename="${name.replace(/[^\w .()-]/g, '_')}.json"; filename*=UTF-8''${encodeURIComponent(name).replace(/['()*]/g, c => '%' + c.charCodeAt(0).toString(16))}.json` }
});

async function api(req, method, parts, query) {
  const [top, id, action] = parts, is = (m, ...p) => method === m && p.length === parts.length && p.every((x, i) => x === '*' || x === parts[i]);
  if (is('GET', 'charts')) return { data: { charts: store.list(), trash: store.trash(), unreadable: store.unreadable } };
  if (is('POST', 'charts')) { const b = await body(req, 1e4); return { data: b?.example ? store.add(readImport(example))[0] : store.create(b?.name) } }
  if (is('GET', 'charts', '*')) { const c = store.get(id); return query.get('rev') === String(c.rev) ? { status: 204 } : { data: { ...c, id } } }
  if (is('PATCH', 'charts', '*')) return { data: store.change(id, await body(req, 1e7) ?? {}) };
  if (is('DELETE', 'charts', '*')) { store.remove(id); return { data: {} } }
  if (is('GET', 'charts', '*', 'file')) return download(store.get(id).name, store.data(id));
  if (is('POST', 'charts', '*', 'duplicate')) return { data: store.duplicate(id, (await body(req, 1e4))?.name) };
  if (is('POST', 'trash', '*', 'restore')) return { data: store.restore(id) };
  if (is('GET', 'version')) return { data: { version } };
  if (is('GET', 'backup')) return download('flowcharted-backup-' + new Date().toISOString().slice(0, 10), store.backup());
  if (is('POST', 'exports')) return { data: store.saveExport(query.get('name'), await bytes(req, 1e8)) };
  if (is('POST', 'import')) return { data: { charts: store.add(readImport(await body(req, 1e8))) } };
  throw new Bad('Not found.', 404);
}

const server = http.createServer(async (req, res) => {
  const send = (status, type, content, extra) => { res.writeHead(status, { ...HEADERS, ...(type && { 'Content-Type': type }), ...extra }); res.end(content) };
  try {
    const url = new URL(req.url, 'http://x'), method = req.method === 'HEAD' ? 'GET' : req.method;
    if (method === 'GET' && pages.has(url.pathname)) { const [content, type] = pages.get(url.pathname); return send(200, type, content) }
    if (!url.pathname.startsWith('/api/')) throw new Bad('Not found.', 404);
    if (method !== 'GET' && fromElsewhere(req)) throw new Bad('Changes from other websites are refused.', 403);
    const { status = 200, data, headers } = await api(req, method, url.pathname.slice(5).split('/'), url.searchParams);
    send(status, data && 'application/json', data && JSON.stringify(data, null, headers ? 1 : 0), headers);
  } catch (e) {
    if (!e.status) console.error(e);
    send(e.status ?? 500, 'application/json', JSON.stringify({ error: e.status ? e.message : 'The chart could not be saved. Check the disk space and the folder’s permissions.' }));
  }
}).listen(PORT, () => console.log(`Flowcharted on port ${server.address().port}, ${store.charts.size} charts`));
for (const s of ['SIGTERM', 'SIGINT']) process.on(s, () => { server.close(() => process.exit()); server.closeIdleConnections(); setTimeout(() => process.exit(), 1000) });
