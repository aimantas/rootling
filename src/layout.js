// Turns a document plus measured topic sizes into boxes on an endless plane.
// The main topic is centred on 0,0. Pure functions, no DOM.

const ACROSS = { root: [74, 24], main: [40, 12], float: [40, 12], sub: [30, 8] };
const DOWN = { root: [52, 30], main: [40, 18], float: [40, 18], sub: [34, 16] };
const kindBelow = (kind) => (kind === 'root' ? 'main' : 'sub');
const shown = (node) => (node.folded ? [] : node.children);

const FACTOR = { compact: 0.7, normal: 1, roomy: 1.6 };
const GROUP_PAD = 11;
/** Where a branch starts along its parent's edge, from -0.5 to 0.5. */
const portOf = (i, kids) => (i + 0.5) / kids.length - 0.5;
const pad = (node) => (node.group ? GROUP_PAD * 2 : 0);

/** The outline a topic is drawn with, once defaults are applied. */
export const shapeOf = (node, kind, layout) => node.shape ?? (kind === 'sub' && layout !== 'down' ? 'line' : 'box');

const gaps = (table, doc) => Object.fromEntries(Object.entries(table)
  .map(([kind, pair]) => [kind, pair.map((g) => Math.round(g * (FACTOR[doc.spacing] ?? 1)))]));

export function layoutDoc(doc, sizeOf) {
  const boxes = new Map();
  const place = doc.layout === 'down' ? placeDown : placeAcross;
  const gap = gaps(doc.layout === 'down' ? DOWN : ACROSS, doc);
  place(boxes, doc.root, 'root', 0, 0, sizeOf, gap, doc.layout === 'map');
  for (const f of doc.floating) place(boxes, f, 'float', f.x, f.y, sizeOf, gap, false);
  const groups = groupsOf(doc, boxes);
  const edges = groups.map((g) => groupBox(g, (id) => boxes.get(id)));
  return { boxes, groups, bounds: boundsOf([...boxes.values(), ...edges]), layout: doc.layout };
}

/** Visible members of every grouped branch, outermost first. */
function groupsOf(doc, boxes) {
  const groups = [];
  const visit = (node, open) => {
    if (!boxes.has(node.id)) return;
    const inside = node.group ? [...open, { id: node.id, members: [] }] : open;
    if (node.group) groups.push(inside.at(-1));
    for (const g of inside) g.members.push(node.id);
    for (const child of shown(node)) visit(child, inside);
  };
  for (const tree of [doc.root, ...doc.floating]) visit(tree, []);
  return groups;
}

export function groupBox(group, boxOf) {
  const b = boundsOf(group.members.map(boxOf));
  return { x: b.x - GROUP_PAD, y: b.y - GROUP_PAD + 2, w: b.w + GROUP_PAD * 2, h: b.h + GROUP_PAD * 2 - 4 };
}

export function boundsOf(boxes) {
  let [x0, y0, x1, y1] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const b of boxes) {
    x0 = Math.min(x0, b.x); y0 = Math.min(y0, b.y);
    x1 = Math.max(x1, b.x + b.w); y1 = Math.max(y1, b.y + b.h);
  }
  return x0 === Infinity ? { x: 0, y: 0, w: 0, h: 0 } : { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
}

function placeAcross(boxes, tree, treeKind, cx, cy, sizeOf, gap, split) {
  const span = new Map();
  const stack = (kids, kind) => kids.reduce((sum, k) => sum + measure(k, kindBelow(kind)), 0)
    + Math.max(0, kids.length - 1) * gap[kind][1];
  const measure = (node, kind) => {
    const s = Math.max(sizeOf(node.id).h, stack(shown(node), kind)) + pad(node);
    span.set(node.id, s);
    return s;
  };
  const put = (node, kind, parent, depth, side, edge, y, port = 0) => {
    const { w, h } = sizeOf(node.id);
    const x = side === 0 ? edge - w / 2 : side > 0 ? edge : edge - w;
    const shape = shapeOf(node, kind);
    boxes.set(node.id, { id: node.id, parent, depth, kind, side, axis: 'x', tree: tree.id, shape, reach: gap[kind][0], port, x, y: y - h / 2, w, h });
    const lanes = side !== 0 ? [[side, shown(node)]] : [
      [1, shown(node).filter((c) => !split || c.side !== 'left')],
      [-1, shown(node).filter((c) => split && c.side === 'left')],
    ];
    for (const [dir, kids] of lanes) {
      const next = dir > 0 ? x + w + gap[kind][0] : x - gap[kind][0];
      let top = y - (kids.reduce((sum, k) => sum + span.get(k.id), 0) + Math.max(0, kids.length - 1) * gap[kind][1]) / 2;
      for (const [i, kid] of kids.entries()) {
        put(kid, kindBelow(kind), node.id, depth + 1, dir, next, top + span.get(kid.id) / 2, portOf(i, kids));
        top += span.get(kid.id) + gap[kind][1];
      }
    }
  };
  measure(tree, treeKind);
  put(tree, treeKind, null, 0, 0, cx, cy);
}

function placeDown(boxes, tree, treeKind, cx, cy, sizeOf, gap) {
  const span = new Map();
  const rows = [];
  const measure = (node, kind, depth) => {
    const { w, h } = sizeOf(node.id);
    rows[depth] = { h: Math.max(rows[depth]?.h ?? 0, h), gap: gap[kind][0] };
    const kids = shown(node);
    const inner = kids.reduce((sum, k) => sum + measure(k, kindBelow(kind), depth + 1), 0)
      + Math.max(0, kids.length - 1) * gap[kind][1];
    span.set(node.id, { outer: Math.max(w, inner) + pad(node), inner });
    return span.get(node.id).outer;
  };
  measure(tree, treeKind, 0);
  const tops = [cy - sizeOf(tree.id).h / 2];
  rows.forEach((row, i) => { tops[i + 1] = tops[i] + row.h + row.gap; });
  const put = (node, kind, parent, depth, x, port = 0) => {
    const { w, h } = sizeOf(node.id);
    const shape = shapeOf(node, kind, 'down');
    boxes.set(node.id, { id: node.id, parent, depth, kind, side: 1, axis: 'y', tree: tree.id, shape, reach: gap[kind][0], port, x: x - w / 2, y: tops[depth], w, h });
    let left = x - span.get(node.id).inner / 2;
    for (const [i, kid] of shown(node).entries()) {
      const { outer } = span.get(kid.id);
      put(kid, kindBelow(kind), node.id, depth + 1, left + outer / 2, portOf(i, shown(node)));
      left += outer + gap[kind][1];
    }
  };
  put(tree, treeKind, null, 0, cx);
}
