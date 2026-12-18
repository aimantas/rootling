// Arrow-key movement and drop targets, worked out from the laid-out boxes. No DOM.

const mid = (b) => ({ x: b.x + b.w / 2, y: b.y + b.h / 2 });
const childrenOf = (boxes, id) => [...boxes.values()].filter((b) => b.parent === id);

/** Which way a topic grows: its arrow key for "go to child". */
export const outward = (box) => (box.axis === 'y' ? 'down' : box.side < 0 ? 'left' : 'right');
const opposite = { left: 'right', right: 'left', up: 'down', down: 'up' };

/** The topic an arrow key should move to, or null. `recall` maps parent id to the child last visited. */
export function step(boxes, id, dir, recall = new Map()) {
  const box = boxes.get(id);
  if (!box) return null;
  const sideways = dir === 'left' || dir === 'right';
  const open = box.axis === 'x' && box.side === 0 && sideways;
  if (open || dir === outward(box)) {
    const kids = childrenOf(boxes, id).filter((k) => !open || outward(k) === dir);
    const known = kids.find((k) => k.id === recall.get(id));
    if (known) return known.id;
    if (kids.length) return nearest(kids, mid(box), box.axis === 'x' ? 'y' : 'x').id;
  } else if (dir === opposite[outward(box)] && box.parent) {
    return box.parent;
  }
  const along = sideways === (box.axis === 'x');
  const ahead = (b) => {
    const [from, to] = [mid(box), mid(b)];
    const d = { x: to.x - from.x, y: to.y - from.y };
    const forward = (sideways ? d.x : d.y) * (dir === 'left' || dir === 'up' ? -1 : 1);
    return { b, forward, across: Math.abs(sideways ? d.y : d.x) };
  };
  const others = [...boxes.values()].filter((b) => b.id !== id).map(ahead).filter((o) => o.forward > 1);
  const peers = along ? [] : others.filter(({ b }) => b.tree === box.tree && b.depth === box.depth && b.side === box.side);
  if (peers.length) return peers.reduce((a, b) => (b.forward < a.forward ? b : a)).b.id;
  const cone = others.filter((o) => o.across <= o.forward * 1.6 && (!along || o.b.tree !== box.tree));
  if (!cone.length) return null;
  return cone.reduce((a, b) => (b.forward + b.across < a.forward + a.across ? b : a)).b.id;
}

const nearest = (list, point, axis) => list.reduce((a, b) => (
  Math.abs(mid(b)[axis] - point[axis]) < Math.abs(mid(a)[axis] - point[axis]) ? b : a));

export const LANDING = 92;

/** Every place a dragged topic could land, as sibling gaps and empty child spots. */
export function slots(boxes, { excluded = new Set(), folded = () => false, split = false } = {}) {
  const out = [];
  const under = new Map();
  for (const box of boxes.values()) if (box.parent) (under.get(box.parent) ?? under.set(box.parent, []).get(box.parent)).push(box);
  for (const box of boxes.values()) {
    if (excluded.has(box.id) || folded(box.id)) continue;
    const down = box.axis === 'y';
    const { reach } = box;
    const dirs = down ? [1] : box.side !== 0 ? [box.side] : split && box.kind === 'root' ? [1, -1] : [1];
    const all = (under.get(box.id) ?? []).filter((k) => !excluded.has(k.id));
    for (const dir of dirs) {
      const kids = all.filter((k) => down || k.side === dir);
      // `inner` runs away from the parent, `cross` runs along the row of siblings.
      const inner = down
        ? (kids[0]?.y ?? box.y + box.h + reach)
        : dir > 0 ? (kids[0]?.x ?? box.x + box.w + reach) : (kids[0] ? kids[0].x + kids[0].w : box.x - reach);
      const lo = (k) => (down ? k.x : k.y);
      const hi = (k) => (down ? k.x + k.w : k.y + k.h);
      const pad = down ? 9 : 6;
      for (let i = 0; i <= kids.length; i += 1) {
        const [prev, next] = [kids[i - 1], kids[i]];
        const cross = !kids.length ? (down ? mid(box).x : mid(box).y)
          : !prev ? lo(next) - pad : !next ? hi(prev) + pad : (hi(prev) + lo(next)) / 2;
        out.push({
          parent: box.id, before: next?.id, after: prev?.id, dir, axis: box.axis,
          side: box.kind === 'root' && split ? (dir > 0 ? 'right' : 'left') : undefined,
          x: down ? cross : inner, y: down ? inner : cross,
        });
      }
    }
  }
  return out;
}

/** Decide where a drop at `point` would land. Falls back to a free spot on the canvas. */
export function findDrop(boxes, point, options = {}) {
  const { excluded = new Set(), folded = () => false, reach = 120 } = options;
  const spots = slots(boxes, options);
  for (const box of boxes.values()) {
    if (excluded.has(box.id)) continue;
    const u = (point.x - box.x) / box.w;
    const v = (point.y - box.y) / box.h;
    if (u < 0 || u > 1 || v < 0 || v > 1) continue;
    const across = box.axis === 'y' ? u : v;
    if (box.parent && (across < 0.25 || across > 0.75)) break;
    if (folded(box.id)) return { parent: box.id, onto: true };
    const dir = box.side === 0 && options.split && box.kind === 'root' ? (u < 0.5 ? -1 : 1) : undefined;
    const own = spots.filter((s) => s.parent === box.id && (dir === undefined || s.dir === dir));
    return { ...own.at(-1), onto: true };
  }
  let best = null;
  for (const s of spots) {
    // The landing area is as long as a short topic and as thick as a line.
    const dx = s.axis === 'y' ? Math.max(0, Math.abs(point.x - s.x) - 8)
      : Math.max(0, (s.x - point.x) * s.dir, (point.x - s.x) * s.dir - LANDING);
    const dy = s.axis === 'y' ? Math.max(0, s.y - point.y, point.y - s.y - 34) : Math.abs(point.y - s.y);
    const d = Math.hypot(dx, dy);
    if (d <= reach && (!best || d < best.d)) best = { ...s, d };
  }
  return best ?? { x: point.x, y: point.y };
}
