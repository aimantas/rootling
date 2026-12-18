// SVG path shapes for branches and relationship lines.
const r = (n) => Math.round(n * 10) / 10;
const at = (a, b, t) => a + (b - a) * t;

/** Where a branch leaves its parent and meets its child. Branches spread along the edge of the centre. */
export function ends(a, b, line) {
  const spread = a.kind === 'root' && line !== 'angled' ? (b.port ?? 0) * 0.6 : 0;
  if (b.axis === 'y') {
    return { s: { x: a.x + a.w * (0.5 + spread), y: a.kind === 'root' ? a.y + a.h - 8 : a.y + a.h }, e: { x: b.x + b.w / 2, y: b.y } };
  }
  const d = b.side;
  const level = (box) => (box.shape === 'line' ? box.y + box.h - 1 : box.y + box.h / 2);
  return {
    s: { x: (d > 0 ? a.x + a.w : a.x) - (a.kind === 'root' ? d * 8 : 0), y: level(a) + a.h * spread },
    e: { x: d > 0 ? b.x : b.x + b.w, y: level(b) },
  };
}

function handles(s, e, axis, line) {
  if (line === 'straight') {
    return [{ x: at(s.x, e.x, 1 / 3), y: at(s.y, e.y, 1 / 3) }, { x: at(s.x, e.x, 2 / 3), y: at(s.y, e.y, 2 / 3) }];
  }
  return axis === 'y'
    ? [{ x: s.x, y: at(s.y, e.y, 0.55) }, { x: e.x, y: at(s.y, e.y, 0.45) }]
    : [{ x: at(s.x, e.x, 0.55), y: s.y }, { x: at(s.x, e.x, 0.45), y: e.y }];
}

/** Right angles with softened corners. */
function elbow(s, e, axis) {
  const down = axis === 'y';
  const [a, b] = down
    ? [{ x: s.x, y: (s.y + e.y) / 2 }, { x: e.x, y: (s.y + e.y) / 2 }]
    : [{ x: (s.x + e.x) / 2, y: s.y }, { x: (s.x + e.x) / 2, y: e.y }];
  const turn = Math.min(9, Math.hypot(b.x - a.x, b.y - a.y) / 2, Math.hypot(a.x - s.x, a.y - s.y));
  const near = (from, to) => {
    const len = Math.hypot(to.x - from.x, to.y - from.y) || 1;
    return `${r(from.x + ((to.x - from.x) / len) * turn)} ${r(from.y + ((to.y - from.y) / len) * turn)}`;
  };
  return `M${r(s.x)} ${r(s.y)}L${near(a, s)}Q${r(a.x)} ${r(a.y)} ${near(a, b)}L${near(b, a)}Q${r(b.x)} ${r(b.y)} ${near(b, e)}L${r(e.x)} ${r(e.y)}`;
}

export function curve(s, e, axis, line) {
  if (line === 'angled') return elbow(s, e, axis);
  const [a, b] = handles(s, e, axis, line);
  return `M${r(s.x)} ${r(s.y)}C${r(a.x)} ${r(a.y)} ${r(b.x)} ${r(b.y)} ${r(e.x)} ${r(e.y)}`;
}

/** A filled branch that starts thick at the centre and thins out. */
export function taper(s, e, axis, line, from = 7, to = 2.5) {
  const [a, b] = handles(s, e, axis, line);
  const left = [];
  const right = [];
  for (let i = 0; i <= 18; i += 1) {
    const t = i / 18;
    const u = 1 - t;
    const p = (k) => u * u * u * s[k] + 3 * u * u * t * a[k] + 3 * u * t * t * b[k] + t * t * t * e[k];
    const q = (k) => 3 * u * u * (a[k] - s[k]) + 6 * u * t * (b[k] - a[k]) + 3 * t * t * (e[k] - b[k]);
    const [x, y, dx, dy] = [p('x'), p('y'), q('x'), q('y')];
    const len = Math.hypot(dx, dy) || 1;
    const half = at(from, to, t) / 2;
    left.push(`${r(x - (dy / len) * half)} ${r(y + (dx / len) * half)}`);
    right.unshift(`${r(x + (dy / len) * half)} ${r(y - (dx / len) * half)}`);
  }
  return `M${left.join('L')}L${right.join('L')}Z`;
}

/** Path for the branch into `b`, and whether it is a filled shape. */
export function branch(a, b, line = 'curved') {
  const { s, e } = ends(a, b, line);
  return b.kind === 'main' && line !== 'angled'
    ? { d: taper(s, e, b.axis, line), filled: true }
    : { d: curve(s, e, b.axis, line), filled: false };
}

const centre = (b) => ({ x: b.x + b.w / 2, y: b.y + b.h / 2 });

/** A relationship line between two boxes, trimmed to their edges, with an arrowhead. */
export function relation(a, b, bend) {
  const [p, q] = [centre(a), centre(b)];
  const [dx, dy] = [q.x - p.x, q.y - p.y];
  // Unless it was bent by hand, the line curves away from the central topic at 0,0.
  const lean = dy * (p.x + q.x) - dx * (p.y + q.y) < 0 ? -0.24 : 0.24;
  const off = bend ?? { x: dy * lean, y: -dx * lean };
  const peak = { x: (p.x + q.x) / 2 + off.x, y: (p.y + q.y) / 2 + off.y };
  const c = { x: 2 * peak.x - (p.x + q.x) / 2, y: 2 * peak.y - (p.y + q.y) / 2 };
  const on = (t) => ({
    x: (1 - t) ** 2 * p.x + 2 * (1 - t) * t * c.x + t * t * q.x,
    y: (1 - t) ** 2 * p.y + 2 * (1 - t) * t * c.y + t * t * q.y,
  });
  const inside = (box, pt) => pt.x > box.x - 7 && pt.x < box.x + box.w + 7 && pt.y > box.y - 5 && pt.y < box.y + box.h + 5;
  let [t0, t1] = [0, 1];
  while (t0 < 0.48 && inside(a, on(t0))) t0 += 0.01;
  while (t1 > 0.52 && inside(b, on(t1))) t1 -= 0.01;
  const [s, e] = [on(t0), on(t1)];
  // Control point of the trimmed piece.
  const k = {
    x: (1 - t0) * (1 - t1) * p.x + (t0 + t1 - 2 * t0 * t1) * c.x + t0 * t1 * q.x,
    y: (1 - t0) * (1 - t1) * p.y + (t0 + t1 - 2 * t0 * t1) * c.y + t0 * t1 * q.y,
  };
  const angle = Math.atan2(e.y - k.y, e.x - k.x);
  const wing = (turn) => `${r(e.x - 10 * Math.cos(angle + turn))} ${r(e.y - 10 * Math.sin(angle + turn))}`;
  return {
    d: `M${r(s.x)} ${r(s.y)}Q${r(k.x)} ${r(k.y)} ${r(e.x)} ${r(e.y)}`,
    arrow: `M${wing(0.45)}L${r(e.x)} ${r(e.y)}L${wing(-0.45)}`,
    peak, middle: { x: (p.x + q.x) / 2, y: (p.y + q.y) / 2 },
  };
}
