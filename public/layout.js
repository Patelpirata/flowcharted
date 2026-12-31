// Arranges a chart from top to bottom. Used by Tidy up and by CSV import.
const GAP = 64, PAD = 24;

// boxes: Map of id to {kind, parent, x, y, w, h}. links: Map of id to {a, b}.
// Returns new copies of the boxes, and the path that suits each line.
export function arrange(boxes, links) {
  const done = new Map(), paths = new Map(), inside = new Map(), edges = new Map(), add = (map, key, v) => map.has(key) ? map.get(key).push(v) : map.set(key, [v]);
  const home = id => { const p = boxes.get(id).parent; return p && boxes.has(p) ? p : '' };
  for (const id of boxes.keys()) add(inside, home(id), id);
  // A line between two groups counts as a line between the groups themselves, at the level that holds both.
  const chain = id => { const out = [], seen = new Set(); for (; id && !seen.has(id); id = home(id)) { seen.add(id); out.unshift(id) } return id ? [] : out }; // empty for groups inside each other
  for (const [id, l] of links) {
    paths.set(id, 'auto'); if (!boxes.has(l.a) || !boxes.has(l.b)) continue;
    const a = chain(l.a), b = chain(l.b); let i = 0; while (i < a.length && a[i] === b[i]) i++;
    if (i < a.length && i < b.length) add(edges, i ? a[i - 1] : '', { id, a: a[i], b: b[i] });
  }
  const shift = (id, dx, dy) => { const n = done.get(id); n.x += dx; n.y += dy; for (const k of inside.get(id) ?? []) shift(k, dx, dy) };
  const level = parent => {
    const ids = inside.get(parent) ?? [];
    for (const id of ids) {
      const n = { ...boxes.get(id) }; if (inside.has(id)) Object.assign(n, level(id)); done.set(id, n); // a group fits what it holds
    }
    const at = flow(ids, edges.get(parent) ?? [], done, paths), top = parent ? (boxes.get(parent).sub ? 64 : 44) : 0, pad = parent ? PAD : 0; let w = 0, h = 0;
    for (const id of ids) { const n = done.get(id), [x, y] = at.get(id); shift(id, x + pad - n.x, y + top - n.y); w = Math.max(w, n.x + n.w); h = Math.max(h, n.y + n.h) }
    return { x: 0, y: 0, w: Math.max(160, w + pad), h: h + pad };
  };
  // What a group holds is placed from 0,0, so the group itself has to start there too.
  level(''); return { boxes: done, paths };
}

// Places one level, and returns the position of each box in it.
function flow(ids, edges, box, paths) {
  const at = new Map(), out = new Map(ids.map(id => [id, []])), into = new Map(ids.map(id => [id, 0])), linked = new Set();
  const old = id => box.get(id), middle = id => old(id).x + old(id).w / 2;
  for (const e of edges) { linked.add(e.a).add(e.b); if (!out.get(e.a).includes(e.b)) { out.get(e.a).push(e.b); into.set(e.b, into.get(e.b) + 1) } }
  const all = ids.filter(id => linked.has(id)), starts = [...all.filter(id => !into.get(id)).sort((a, b) => middle(a) - middle(b)), ...all.toSorted((a, b) => old(a).y - old(b).y)];

  // Walk every line once. A line that leads back to a box still being walked closes a loop.
  const state = new Map(), back = new Set(), order = [];
  for (const start of starts) {
    if (state.has(start)) continue; state.set(start, 1);
    for (const stack = [[start, 0]]; stack.length;) {
      const top = stack.at(-1), next = out.get(top[0])[top[1]++];
      if (next === undefined) { state.set(top[0], 2); order.push(top[0]); stack.pop() }
      else if (!state.has(next)) { state.set(next, 1); stack.push([next, 0]) } else if (state.get(next) === 1) back.add(`${top[0]} ${next}`);
    }
  }
  // Each box goes one row below the lowest box that leads to it, and hangs from that box.
  const depth = new Map(all.map(id => [id, 0])), up = new Map();
  for (const a of order.reverse()) for (const b of out.get(a)) if (!back.has(`${a} ${b}`) && depth.get(a) >= depth.get(b)) { depth.set(b, depth.get(a) + 1); up.set(b, a) }
  const kids = new Map(all.map(id => [id, []])); for (const a of all) for (const b of out.get(a)) if (up.get(b) === a) kids.get(a).push(b);
  for (const list of kids.values()) list.sort((a, b) => middle(a) - middle(b));
  const tops = starts.filter((id, i) => !up.has(id) && starts.indexOf(id) === i), walk = [...tops]; for (let i = 0; i < walk.length; i++) walk.push(...kids.get(walk[i]));

  // Four or more boxes that lead nowhere stack in a column, which keeps a large team narrow.
  const stacked = id => kids.get(id)?.length > 3 && kids.get(id).every(k => !out.get(k).length && into.get(k) === 1);
  const rowH = [], rowY = [], wide = new Map(), left = new Map(); let y = 0, x = 0, low = 0;
  for (const id of walk) if (!stacked(up.get(id))) rowH[depth.get(id)] = Math.max(rowH[depth.get(id)] ?? 0, old(id).h);
  for (let d = 0; d < rowH.length; d++) { rowY[d] = y; y += (rowH[d] ??= 0) + GAP }
  for (const id of walk.toReversed()) { const k = kids.get(id), w = old(id).w; wide.set(id, stacked(id) ? Math.max(w, ...k.map(i => old(i).w)) : k.length ? Math.max(w, k.reduce((sum, i) => sum + wide.get(i) + GAP, -GAP)) : w) }
  for (const id of tops) { left.set(id, x); x += wide.get(id) + GAP }
  for (const id of walk) {
    const { w, h } = old(id), d = depth.get(id), k = kids.get(id), stack = stacked(id); if (!at.has(id)) at.set(id, [left.get(id) + (wide.get(id) - w) / 2, rowY[d] + (rowH[d] - h) / 2]);
    let across = left.get(id) + (stack ? 0 : (wide.get(id) - k.reduce((sum, i) => sum + wide.get(i) + GAP, -GAP)) / 2), down = rowY[d] + rowH[d] + GAP;
    for (const i of k) { left.set(i, across); if (stack) { at.set(i, [across + (wide.get(id) - old(i).w) / 2, down]); down += old(i).h + 24 } else across += wide.get(i) + GAP }
    low = Math.max(low, at.get(id)[1] + h + GAP);
  }
  // Boxes without any line go in a block underneath.
  const loose = ids.filter(id => !linked.has(id)), columns = Math.ceil(Math.sqrt(loose.length)), cellW = loose.reduce((m, id) => Math.max(m, old(id).w), 0) + 24, cellH = loose.reduce((m, id) => Math.max(m, old(id).h), 0) + 24;
  loose.forEach((id, n) => at.set(id, [n % columns * cellW, low + Math.floor(n / columns) * cellH]));

  const center = id => at.get(id)[0] + old(id).w / 2;
  for (const { id, a, b } of edges) {
    const loop = back.has(`${a} ${b}`), gap = center(b) - center(a);
    if (loop) paths.set(id, gap < 0 ? 'right' : 'left'); // around the outside, back up
    else if (up.get(b) === a) paths.set(id, stacked(a) ? 'left' : 'auto');
    else if (depth.get(b) - depth.get(a) > 1) paths.set(id, gap < 0 ? 'left' : 'right'); // past the rows in between
  }
  return at;
}
