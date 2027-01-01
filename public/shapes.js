// How a chart looks: colors, shapes, lines, and the picture made for export.
export const PALETTE = { // [line, fill] on light, then on dark
  gray: ['#7a828d', '#ffffff', '#8b95a3', '#1a1f27'], blue: ['#0a5cff', '#edf3ff', '#6fa0ff', '#16233f'],
  green: ['#007a44', '#e9f7f0', '#3fcb87', '#11291f'], orange: ['#c65300', '#fff3e8', '#ff9d47', '#33220f'],
  red: ['#d3201b', '#fdeeee', '#ff7a72', '#371b1b'], purple: ['#7440c8', '#f4effc', '#b592f5', '#261c3a']
};
export const SIZE = { step: [192, 56], decision: [192, 112], terminal: [144, 48], group: [336, 240] };
const NS = 'http://www.w3.org/2000/svg';
export const svg = (tag, attrs = {}, ...kids) => { const e = document.createElementNS(NS, tag); for (const k in attrs) e.setAttribute(k, attrs[k]); e.append(...kids); return e };
const paint = light => c => light ? PALETTE[c] : [`var(--${c}-line)`, `var(--${c}-fill)`];
export const setColors = () => { for (const [c, [a, b, d, e]] of Object.entries(PALETTE)) { document.documentElement.style.setProperty(`--${c}-line`, `light-dark(${a},${d})`); document.documentElement.style.setProperty(`--${c}-fill`, `light-dark(${b},${e})`) } };

const lineOf = o => o.line ?? (o.dashed ? 'dashed' : 'solid');
export function outline(n, light) {
  const [line, fill] = paint(light)(n.color), { w, h } = n, style = { fill, stroke: line, 'stroke-width': 2, 'stroke-linejoin': 'round' }, ls = lineOf(n);
  if (n.kind === 'group') style['fill-opacity'] = .55;
  if (ls === 'dashed') style['stroke-dasharray'] = '7 5';
  else if (ls === 'dotted') { style['stroke-dasharray'] = '2 5'; style['stroke-linecap'] = 'round' }
  if (n.kind === 'decision') return svg('path', { d: `M${w / 2} 0L${w} ${h / 2}L${w / 2} ${h}L0 ${h / 2}z`, ...style });
  return svg('rect', { width: w, height: h, rx: n.kind === 'terminal' ? Math.min(w, h) / 2 : 10, ...style });
}

/* ---- lines ---- */
// Where a line may touch each shape: anywhere along a flat side, only the points of a diamond.
const span = (start, size, inset) => size > inset * 2 ? [start + inset, start + size - inset] : [start + size / 2, start + size / 2];
const alongX = n => span(n.x, n.w, n.kind === 'decision' ? 1e9 : n.kind === 'terminal' ? n.h / 2 : 14);
const alongY = n => span(n.y, n.h, n.kind === 'decision' || n.kind === 'terminal' ? 1e9 : 14);
function between(a, b, aMid, bMid) {
  const lo = Math.max(a[0], b[0]), hi = Math.min(a[1], b[1]);
  return lo <= hi ? Math.min(hi, Math.max(lo, a[1] - a[0] < b[1] - b[0] ? aMid : bMid)) : null;
}
export function route(a, b, path, others = []) {
  const ax = a.x + a.w / 2, ay = a.y + a.h / 2, bx = b.x + b.w / 2, by = b.y + b.h / 2;
  if (path === 'left' || path === 'right') {
    const right = path === 'right', edge = n => right ? n.x + n.w : n.x, top = Math.min(ay, by), bottom = Math.max(ay, by), far = right ? Math.max : Math.min;
    const near = n => far(edge(a), edge(b), edge(n)) === edge(n) && (right ? n.x < far(edge(a), edge(b)) + 28 : n.x + n.w > far(edge(a), edge(b)) - 28);
    const x = far(edge(a), edge(b), ...others.filter(n => n.kind !== 'group' && n.y < bottom && n.y + n.h > top && near(n)).map(edge)) + (right ? 28 : -28);
    return ay === by ? null : [[edge(a), ay], [x, ay], [x, by], [edge(b), by]];
  }
  const down = Math.max(b.y - (a.y + a.h), a.y - (b.y + b.h)), side = Math.max(b.x - (a.x + a.w), a.x - (b.x + b.w));
  if (down < 8 && side < 8) return null; // touching or overlapping
  if (down >= 24 || side < 8) {
    const y1 = by > ay ? a.y + a.h : a.y, y2 = by > ay ? b.y : b.y + b.h, x = between(alongX(a), alongX(b), ax, bx), m = (y1 + y2) / 2;
    return x !== null ? [[x, y1], [x, y2]] : [[ax, y1], [ax, m], [bx, m], [bx, y2]];
  }
  const x1 = bx > ax ? a.x + a.w : a.x, x2 = bx > ax ? b.x : b.x + b.w, y = between(alongY(a), alongY(b), ay, by), m = (x1 + x2) / 2;
  return y !== null ? [[x1, y], [x2, y]] : [[x1, ay], [m, ay], [m, by], [x2, by]];
}
function head([px, py], [x, y], fill) { // an arrowhead at x,y pointing away from px,py
  const d = Math.hypot(x - px, y - py) || 1, ux = (x - px) / d, uy = (y - py) / d, bx = x - ux * 12, by = y - uy * 12;
  return svg('path', { d: `M${x} ${y}L${bx - uy * 6} ${by + ux * 6}L${bx + uy * 6} ${by - ux * 6}z`, fill });
}
// A line as drawn: its path, arrowheads and label. Null when its two boxes touch.
export function wire(l, a, b, others, light) {
  const p = route(a, b, l.path, others); if (!p) return null;
  const [line] = paint(light)(l.color), d = 'M' + p.map(q => q.join(' ')).join('L'), g = svg('g'), ls = lineOf(l);
  const dash = ls === 'dashed' ? { 'stroke-dasharray': '7 6' } : ls === 'dotted' ? { 'stroke-dasharray': '2 6', 'stroke-linecap': 'round' } : {};
  g.append(svg('path', { d, fill: 'none', stroke: line, 'stroke-width': 2.5, 'stroke-linejoin': 'round', ...dash }));
  if (l.arrow !== 'none') g.append(head(p.at(-2), p.at(-1), line));
  if (l.arrow === 'both') g.append(head(p[1], p[0], line));
  if (l.label) {
    const i = p.length === 4 ? 1 : 0, t = svg('text', { x: (p[i][0] + p[i + 1][0]) / 2, y: (p[i][1] + p[i + 1][1]) / 2 + 4, 'text-anchor': 'middle', 'font-size': 13, 'font-weight': 600, fill: light ? '#111' : 'var(--ink)', stroke: light ? '#fff' : 'var(--bg)', 'stroke-width': 5, 'stroke-linejoin': 'round', 'paint-order': 'stroke' });
    t.textContent = l.label; g.append(t);
  }
  return { g, d, p };
}

/* ---- picture ---- */
export function bounds(nodes, wires = []) {
  const xs = nodes.flatMap(n => [n.x, n.x + n.w]).concat(wires.flatMap(p => p.map(q => q[0]))), ys = nodes.flatMap(n => [n.y, n.y + n.h]).concat(wires.flatMap(p => p.map(q => q[1])));
  const min = v => v.reduce((a, b) => Math.min(a, b)), max = v => v.reduce((a, b) => Math.max(a, b));
  return { x: min(xs), y: min(ys), w: max(xs) - min(xs), h: max(ys) - min(ys) };
}
const pen = document.createElement('canvas').getContext('2d');
function wrap(str, font, width) {
  pen.font = font; const lines = []; let line = '';
  const fits = s => pen.measureText(s).width <= width;
  for (let word of str.split(/\s+/).filter(Boolean)) {
    if (line && fits(line + ' ' + word)) { line += ' ' + word; continue }
    if (line) lines.push(line);
    while (!fits(word) && word.length > 1) { let k = word.length - 1; while (k > 1 && !fits(word.slice(0, k))) k--; lines.push(word.slice(0, k)); word = word.slice(k) }
    line = word;
  }
  return line ? [...lines, line] : lines;
}
function words(n) {
  const group = n.kind === 'group', width = n.w * (n.kind === 'decision' ? .6 : 1) - (n.kind === 'decision' ? 0 : 24), room = n.h - 8;
  let lines = [...wrap(n.label, `${group ? 800 : 600} 15px Figtree`, width).map(t => [t, 15, group ? 800 : 600, '#111', 20]), ...wrap(n.sub, '400 13px Figtree', width).map(t => [t, 13, 400, '#5b6068', 17])];
  let height = 0; lines = lines.filter((l, i) => (height + l[4] <= room || !i) && (height += l[4]));
  let y = group ? 8 : (n.h - height) / 2;
  return lines.map(([t, size, weight, fill, step]) => { const e = svg('text', { x: group ? 12 : n.w / 2, y: y + step * .74, 'font-size': size, 'font-weight': weight, fill, 'text-anchor': group ? 'start' : 'middle' }); e.textContent = t; y += step; return e });
}
// The whole chart as one standalone SVG, font included, always in light colors.
export async function picture(name, nodes, links, order) {
  await document.fonts.load('600 15px Figtree');
  const font = new Uint8Array(await (await fetch('figtree.woff2')).arrayBuffer()); let bin = ''; for (const x of font) bin += String.fromCharCode(x);
  const all = [...nodes.values()], drawn = links.flatMap(l => wire(l, nodes.get(l.a), nodes.get(l.b), all, true) ?? []);
  const b = bounds(all, drawn.map(w => w.p)), pad = 24, w = Math.ceil(b.w + pad * 2), h = Math.ceil(b.h + pad * 2);
  const title = svg('title'); title.textContent = name;
  const css = svg('style'); css.textContent = `@font-face{font-family:Figtree;font-weight:300 900;src:url(data:font/woff2;base64,${btoa(bin)})}text{font-family:Figtree,system-ui,sans-serif}`;
  const root = svg('svg', { xmlns: NS, width: w, height: h, viewBox: `${b.x - pad} ${b.y - pad} ${w} ${h}` }, title, css, svg('rect', { x: b.x - pad, y: b.y - pad, width: w, height: h, fill: '#fff' }));
  for (const n of order.map(id => nodes.get(id))) root.append(svg('g', { transform: `translate(${n.x} ${n.y})` }, outline(n, true), ...words(n)));
  root.append(...drawn.map(d => d.g));
  return { w, h, blob: new Blob([new XMLSerializer().serializeToString(root)], { type: 'image/svg+xml' }) };
}
async function pixels({ w, h, blob }, scale) {
  const url = URL.createObjectURL(blob), img = new Image();
  try {
    img.src = url; await img.decode();
    const k = Math.min(scale, 8000 / Math.max(w, h)), c = document.createElement('canvas'); c.width = Math.round(w * k); c.height = Math.round(h * k);
    c.getContext('2d').drawImage(img, 0, 0, c.width, c.height); return c;
  } finally { URL.revokeObjectURL(url) }
}
export async function toPNG(pic) {
  const c = await pixels(pic, 2); return new Promise((ok, no) => c.toBlob(b => b ? ok(b) : no(new Error('no picture')), 'image/png'));
}
// A one-page PDF the size of the chart, holding a sharp, lossless picture of it.
export async function toPDF(name, pic) {
  const c = await pixels(pic, 3), { width, height } = c, rgba = c.getContext('2d').getImageData(0, 0, width, height).data, rgb = new Uint8Array(width * height * 3);
  for (let i = 0, j = 0; i < rgba.length; i += 4) { rgb[j++] = rgba[i]; rgb[j++] = rgba[i + 1]; rgb[j++] = rgba[i + 2] }
  const image = new Uint8Array(await new Response(new Blob([rgb]).stream().pipeThrough(new CompressionStream('deflate'))).arrayBuffer());
  const k = Math.min(.75, 14400 / Math.max(pic.w, pic.h)), W = (pic.w * k).toFixed(2), H = (pic.h * k).toFixed(2), draw = `${W} 0 0 ${H} 0 0 cm /I Do`; // 14400 is the largest page PDF allows
  const title = ('\ufeff' + name).split('').map(x => x.charCodeAt(0).toString(16).padStart(4, '0')).join('');
  const parts = [], at = []; let size = 0; const put = x => { const b = typeof x === 'string' ? new TextEncoder().encode(x) : x; parts.push(b); size += b.length };
  const object = (dict, stream) => { at.push(size); put(`${at.length} 0 obj\n${dict}\n`); if (stream) { put('stream\n'); put(stream); put('\nendstream\n') } put('endobj\n') };
  put('%PDF-1.4\n');
  object('<</Type/Catalog/Pages 2 0 R>>'); object('<</Type/Pages/Kids[3 0 R]/Count 1>>');
  object(`<</Type/Page/Parent 2 0 R/MediaBox[0 0 ${W} ${H}]/Contents 4 0 R/Resources<</XObject<</I 5 0 R>>>>>>`);
  object(`<</Length ${draw.length}>>`, draw);
  object(`<</Type/XObject/Subtype/Image/Width ${width}/Height ${height}/ColorSpace/DeviceRGB/BitsPerComponent 8/Filter/FlateDecode/Length ${image.length}>>`, image);
  object(`<</Title<${title}>>>`);
  const start = size; put(`xref\n0 ${at.length + 1}\n0000000000 65535 f \n${at.map(n => String(n).padStart(10, '0') + ' 00000 n \n').join('')}trailer\n<</Size ${at.length + 1}/Root 1 0 R/Info 6 0 R>>\nstartxref\n${start}\n%%EOF\n`);
  return new Blob(parts, { type: 'application/pdf' });
}
