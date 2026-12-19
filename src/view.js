// Draws the document: topics are HTML, branches are SVG, the camera is a CSS transform.
import { boundsOf, groupBox, layoutDoc, shapeOf } from './layout.js';
import { branch, relation } from './geometry.js';
import { THEMES, colorsFor, onColor } from './palettes.js';
import { walk } from './model.js';
import { icon } from './icons.js';
import { imageUrl } from './images.js';
import { h } from './dom.js';

const SVG = 'http://www.w3.org/2000/svg';
const still = matchMedia('(prefers-reduced-motion: reduce)');
const ease = (t) => 1 - (1 - t) ** 3;
const today = () => new Date().toLocaleDateString('sv');
const shortDate = (iso) => new Date(`${iso}T00:00`).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
const ring = (p) => `<svg class="ring" viewBox="0 0 18 18" role="img" aria-label="${p}% done"><circle cx="9" cy="9" r="7"/><circle class="part" cx="9" cy="9" r="7" pathLength="100" stroke-dasharray="${p} 100"/></svg>`;
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

export class View {
  #raf = 0;
  #motion = null;
  #glide = null;

  constructor(canvas, store) {
    this.canvas = canvas;
    this.store = store;
    this.world = canvas.querySelector('.world');
    this.groups = canvas.querySelector('.groups');
    this.branches = canvas.querySelector('.branches');
    this.relations = canvas.querySelector('.relations');
    this.preview = canvas.querySelector('.preview');
    this.topics = canvas.querySelector('.topics');
    this.cam = { x: 0, y: 0, k: 1 };
    this.els = new Map();
    this.paths = new Map();
    this.lines = new Map();
    this.pos = new Map();
    this.layout = { boxes: new Map(), bounds: { x: 0, y: 0, w: 0, h: 0 } };
    this.theme = 'light';
    this.editing = null;
    this.dimmed = null;
    this.quick = false;
    this.wide = canvas.clientWidth;
  }

  // Camera --------------------------------------------------------------------

  toWorld(clientX, clientY) {
    const r = this.canvas.getBoundingClientRect();
    return { x: (clientX - r.left - this.cam.x) / this.cam.k, y: (clientY - r.top - this.cam.y) / this.cam.k };
  }

  toScreen(x, y) {
    const r = this.canvas.getBoundingClientRect();
    return { x: x * this.cam.k + this.cam.x + r.left, y: y * this.cam.k + this.cam.y + r.top };
  }

  setCamera(cam, smooth = false) {
    const target = { ...this.cam, ...cam };
    if (smooth && !this.quick && !still.matches && !document.hidden) {
      this.#glide = { from: { ...this.cam }, to: target, start: performance.now() };
      this.#run();
    } else {
      this.#glide = null;
      this.cam = target;
      this.#applyCamera();
    }
  }

  #applyCamera() {
    const { x, y, k } = this.cam;
    this.world.style.transform = `translate(${x}px, ${y}px) scale(${k})`;
    // The selection ring keeps its width on screen. Whole steps, so that zooming stays cheap.
    const ring = clamp(Math.round(2 / k) / 2, 0.5, 4);
    if (ring !== this.ring) this.world.style.setProperty('--ring', this.ring = ring);
    const grid = 28 * (k < 0.5 ? k * 2 : k);
    this.canvas.style.backgroundSize = `${grid}px ${grid}px`;
    this.canvas.style.backgroundPosition = `${x}px ${y}px`;
    this.onCamera?.(this.cam);
  }

  /** Keep the middle of the map in the middle when the window or a panel changes the width. */
  resized() {
    const dx = (this.canvas.clientWidth - this.wide) / 2;
    this.wide = this.canvas.clientWidth;
    if (this.#glide) for (const cam of [this.#glide.from, this.#glide.to]) cam.x += dx;
    else if (dx) this.panBy(dx, 0);
  }

  panBy(dx, dy) { this.setCamera({ x: this.cam.x + dx, y: this.cam.y + dy }); }

  zoomAt(factor, clientX, clientY, smooth = false) {
    const r = this.canvas.getBoundingClientRect();
    const [px, py] = [(clientX ?? r.left + r.width / 2) - r.left, (clientY ?? r.top + r.height / 2) - r.top];
    const k = clamp(this.cam.k * factor, 0.15, 3);
    const f = k / this.cam.k;
    this.setCamera({ k, x: px - (px - this.cam.x) * f, y: py - (py - this.cam.y) * f }, smooth);
  }

  /** Space the floating toolbars take from the canvas. */
  get inset() { return { top: 72, bottom: Math.max(84, (this.covered?.() ?? 0) + 16), side: 28 }; }

  fitTo(ids) { this.fit(true, boundsOf(ids.map((id) => this.layout.boxes.get(id)).filter(Boolean))); }

  fit(smooth = true, b = this.layout.bounds) {
    const { clientWidth: w, clientHeight: h } = this.canvas;
    this.wide = w;
    const { top, bottom, side } = this.inset;
    const k = clamp(Math.min((w - side * 2) / (b.w || 1), (h - top - bottom) / (b.h || 1)), 0.15, 1.15);
    this.setCamera({ k, x: w / 2 - (b.x + b.w / 2) * k, y: top + (h - top - bottom) / 2 - (b.y + b.h / 2) * k }, smooth);
  }

  centreOn(id, smooth = true) {
    const b = this.layout.boxes.get(id);
    if (!b) return;
    const { clientWidth: w, clientHeight: h } = this.canvas;
    this.wide = w;
    this.setCamera({ x: w / 2 - (b.x + b.w / 2) * this.cam.k, y: h / 2 - (b.y + b.h / 2) * this.cam.k }, smooth);
  }

  /** Pan just enough to bring a topic into the clear part of the canvas. */
  reveal(id, smooth = true) {
    const b = this.layout.boxes.get(id);
    if (!b) return;
    const cam = this.#glide?.to ?? this.cam;
    const { clientWidth: w, clientHeight: h } = this.canvas;
    const { top, bottom, side } = this.inset;
    const nudge = (start, size, lo, hi) => (start < lo ? lo - start : start + size > hi ? Math.max(hi - start - size, lo - start) : 0);
    const dx = nudge(b.x * cam.k + cam.x, b.w * cam.k, side, w - side);
    const dy = nudge(b.y * cam.k + cam.y, b.h * cam.k, top, h - bottom);
    if (dx || dy) this.setCamera({ k: cam.k, x: cam.x + dx, y: cam.y + dy }, smooth);
  }

  // Topics --------------------------------------------------------------------

  render({ animate = true } = {}) {
    const { doc } = this.store;
    this.colors = colorsFor(doc, this.theme);
    this.canvas.dataset.layout = doc.layout;
    const live = new Set();
    const visit = (node, kind, depth) => {
      live.add(node.id);
      this.#paint(node, kind, depth);
      if (!node.folded) for (const c of node.children) visit(c, kind === 'root' ? 'main' : 'sub', depth + 1);
    };
    visit(doc.root, 'root', 0);
    for (const f of doc.floating) visit(f, 'float', 0);
    for (const [id, el] of this.els) {
      if (live.has(id)) continue;
      el.remove();
      this.els.delete(id);
      this.pos.delete(id);
      this.paths.get(id)?.remove();
      this.paths.delete(id);
    }
    const sizes = new Map([...this.els].map(([id, el]) => [id, { w: el.offsetWidth, h: el.offsetHeight }]));
    this.layout = layoutDoc(doc, (id) => sizes.get(id));
    for (const box of this.layout.boxes.values()) {
      const { dataset } = this.els.get(box.id);
      dataset.grow = box.axis === 'y' ? 'down' : box.side < 0 ? 'left' : 'right';
    }
    this.#syncLines(doc);
    this.groups.replaceChildren(...this.layout.groups.map((g) => {
      const rect = document.createElementNS(SVG, 'rect');
      rect.style.color = this.colors.get(g.id);
      rect.setAttribute('rx', 16);
      return rect;
    }));
    this.paintDim();
    this.paintSelection();
    this.#moveTo(animate);
  }

  #paint(node, kind, depth) {
    let el = this.els.get(node.id);
    if (!el) {
      el = document.createElement('div');
      el.id = `t-${node.id}`;
      el.dataset.id = node.id;
      el.setAttribute('role', 'treeitem');
      el.innerHTML = `<span class="pic" hidden><img alt="" draggable="false"><button class="unpic" tabindex="-1" aria-label="Remove image" data-tip="Remove image">${icon('close')}</button><i class="grip"></i></span>`
        + '<span class="row"><span class="marks"></span><span class="text"></span><span class="extras"></span></span><span class="labels"></span><button class="knob" tabindex="-1"></button>';
      this.els.set(node.id, el);
      this.topics.append(el);
    }
    let hidden = 0;
    if (node.folded) walk(node, () => { hidden += 1; });
    const { children, ...own } = node;
    const shape = shapeOf(node, kind, this.store.doc.layout);
    const look = JSON.stringify([own, kind, depth, shape, hidden, children.length > 0, this.colors.get(node.id), today()]);
    if (el.look === look) return;
    el.look = look;
    el.className = ['topic', kind, `is-${shape}`, node.task === 'done' && 'done', node.image && 'has-pic', node.image && !node.text && 'only-pic',
      node.size && `size-${node.size}`, node.bold && 'bold', node.italic && 'italic', this.editing === node.id && 'editing'].filter(Boolean).join(' ');
    const color = this.colors.get(node.id);
    el.style.setProperty('--branch', color);
    el.style.setProperty('--on-branch', onColor(color));
    // The central topic is ink until it is given a colour.
    const dyed = kind === 'root' && node.color != null;
    el.style.setProperty('--root', dyed ? color : '');
    el.style.setProperty('--on-root', dyed ? onColor(color) : '');
    el.setAttribute('aria-level', depth + 1);
    if (node.children.length) el.setAttribute('aria-expanded', !node.folded);
    else el.removeAttribute('aria-expanded');
    const [marks, text, extras] = el.querySelector('.row').children;
    const [labels, knob] = [el.querySelector('.labels'), el.querySelector('.knob')];
    this.#picture(el.querySelector('.pic'), node);
    marks.innerHTML = (node.task ? `<button class="check" tabindex="-1" aria-label="Task ${node.task === 'done' ? 'done' : 'to do'}"></button>` : '')
      + (node.priority ? `<b class="priority p${node.priority}" aria-label="Priority ${node.priority}">${node.priority}</b>` : '')
      + (node.progress !== undefined ? ring(node.progress) : '');
    labels.replaceChildren(
      ...(node.due ? [h('span', { className: `due${node.due < today() && node.task !== 'done' ? ' late' : ''}` }, shortDate(node.due))] : []),
      ...(node.tags ?? []).map((t) => h('span', { className: 'tag' }, t)),
    );
    if (this.editing !== node.id && text.textContent !== node.text) text.textContent = node.text;
    extras.replaceChildren();
    if (node.href) {
      const a = document.createElement('a');
      Object.assign(a, { href: node.href, target: '_blank', rel: 'noopener noreferrer', tabIndex: -1, innerHTML: icon('link') });
      a.dataset.tip = node.href.length > 60 ? `${node.href.slice(0, 58)}…` : node.href;
      a.setAttribute('aria-label', 'Open link');
      extras.append(a);
    }
    if (node.note) extras.insertAdjacentHTML('beforeend', `<button class="noted" tabindex="-1" aria-label="Open note" data-tip="Open note">${icon('note')}</button>`);
    knob.hidden = !node.children.length;
    knob.textContent = hidden ? hidden - 1 : '';
    knob.setAttribute('aria-label', node.folded ? 'Unfold' : 'Fold');
    knob.dataset.tip = node.folded ? `Unfold ${hidden - 1}` : 'Fold';
  }

  #picture(pic, node) {
    const { image } = node;
    pic.hidden = !image;
    if (!image) { delete pic.dataset.image; return; }
    const img = pic.firstChild;
    Object.assign(pic.style, { width: `${image.w}px`, height: `${image.h}px` });
    img.alt = node.text || 'Image';
    if (pic.dataset.image === image.id) return;
    pic.dataset.image = image.id;
    img.removeAttribute('src');
    imageUrl(image.id).then((url) => {
      if (pic.dataset.image !== image.id) return;
      if (url) img.src = url;
      pic.classList.toggle('missing', !url);
    });
  }

  /** Fade everything outside `keep`, a set of topic ids. Null shows all. */
  paintDim(keep = this.dimmed) {
    this.dimmed = keep;
    for (const [id, el] of this.els) el.classList.toggle('dim', Boolean(keep) && !keep.has(id));
    for (const [id, p] of this.paths) p.classList.toggle('dim', Boolean(keep) && !keep.has(id));
  }

  paintSelection() {
    const { selection, link, current } = this.store;
    const picked = new Set(selection);
    for (const [id, el] of this.els) {
      el.classList.toggle('selected', picked.has(id));
      el.classList.toggle('also', picked.has(id) && id !== current);
      el.setAttribute('aria-selected', picked.has(id));
    }
    for (const [id, g] of this.lines) g.classList.toggle('selected', id === link);
    if (current && this.els.has(current)) this.canvas.setAttribute('aria-activedescendant', `t-${current}`);
    else this.canvas.removeAttribute('aria-activedescendant');
  }

  // Movement ------------------------------------------------------------------

  #moveTo(animate) {
    const { boxes } = this.layout;
    const from = new Map();
    for (const box of boxes.values()) {
      const known = this.pos.get(box.id);
      // New topics grow out of their parent.
      const home = this.pos.get(box.parent) ?? box;
      from.set(box.id, known ?? { x: home.x, y: home.y });
    }
    if (!animate || this.quick || still.matches || document.hidden || !this.pos.size) {
      this.#motion = null;
      for (const b of boxes.values()) this.pos.set(b.id, { x: b.x, y: b.y });
      this.#draw();
      return;
    }
    this.#motion = { from, start: performance.now() };
    for (const [id, p] of from) this.pos.set(id, p);
    this.#draw();
    this.#run();
  }

  #run() {
    if (this.#raf) return;
    const tick = (now) => {
      this.#raf = 0;
      if (this.#motion) {
        const t = clamp((now - this.#motion.start) / 150, 0, 1);
        for (const b of this.layout.boxes.values()) {
          const f = this.#motion.from.get(b.id) ?? b;
          this.pos.set(b.id, { x: f.x + (b.x - f.x) * ease(t), y: f.y + (b.y - f.y) * ease(t) });
        }
        if (t === 1) this.#motion = null;
        this.#draw();
      }
      if (this.#glide) {
        const { from, to, start } = this.#glide;
        const t = clamp((now - start) / 170, 0, 1);
        const mix = (key) => from[key] + (to[key] - from[key]) * ease(t);
        this.cam = { x: mix('x'), y: mix('y'), k: mix('k') };
        if (t === 1) this.#glide = null;
        this.#applyCamera();
      }
      if (this.#motion || this.#glide) this.#run();
    };
    this.#raf = requestAnimationFrame(tick);
  }

  /** A box at the place it is drawn right now, which differs from the layout mid-animation. */
  drawn(id) {
    const box = this.layout.boxes.get(id);
    return box && { ...box, ...this.pos.get(id) };
  }

  #draw() {
    for (const box of this.layout.boxes.values()) {
      const p = this.pos.get(box.id);
      this.els.get(box.id).style.transform = `translate(${p.x}px, ${p.y}px)`;
      if (!box.parent) {
        this.paths.get(box.id)?.remove();
        this.paths.delete(box.id);
        continue;
      }
      let path = this.paths.get(box.id);
      if (!path) {
        path = document.createElementNS(SVG, 'path');
        path.dataset.child = box.id;
        this.branches.append(path);
        this.paths.set(box.id, path);
      }
      const shape = branch(this.drawn(box.parent), this.drawn(box.id), this.store.doc.line);
      const dim = this.dimmed && !this.dimmed.has(box.id) ? ' dim' : '';
      const lifted = path.classList.contains('lifted') ? ' lifted' : '';
      path.setAttribute('d', shape.d);
      path.setAttribute('class', `${shape.filled ? 'filled' : box.kind === 'main' ? 'stroked thick' : 'stroked'}${dim}${lifted}`);
      path.style.color = this.colors.get(box.id);
    }
    this.layout.groups.forEach((g, i) => {
      const b = groupBox(g, (id) => this.drawn(id));
      const rect = this.groups.children[i];
      for (const [k, v] of Object.entries({ x: b.x, y: b.y, width: b.w, height: b.h })) rect?.setAttribute(k, v);
    });
    for (const l of this.store.doc.links) {
      const g = this.lines.get(l.id);
      const [a, b] = [this.drawn(l.from), this.drawn(l.to)];
      if (!g) continue;
      g.style.display = a && b ? '' : 'none';
      if (!a || !b) continue;
      const shape = relation(a, b, l.bend);
      g.children[0].setAttribute('d', shape.d);
      g.children[1].setAttribute('d', shape.d);
      g.children[2].setAttribute('d', shape.arrow);
      g.children[3].setAttribute('x', shape.peak.x);
      g.children[3].setAttribute('y', shape.peak.y + 4);
    }
  }

  redraw() { this.#draw(); }

  #syncLines(doc) {
    const keep = new Set(doc.links.map((l) => l.id));
    for (const [id, g] of this.lines) if (!keep.has(id)) { g.remove(); this.lines.delete(id); }
    for (const l of doc.links) {
      let g = this.lines.get(l.id);
      if (!g) {
        g = document.createElementNS(SVG, 'g');
        g.dataset.link = l.id;
        g.innerHTML = '<path class="hit"/><path class="line"/><path class="arrow"/><text text-anchor="middle"/>';
        this.lines.set(l.id, g);
        this.relations.append(g);
      }
      g.children[3].textContent = l.label ?? '';
    }
    // A line cannot be walked to with the keyboard, so both of its topics say where it goes.
    const name = (id) => this.store.node(id)?.text || 'a picture';
    const said = new Map();
    const say = (id, words) => said.set(id, [...(said.get(id) ?? []), words]);
    for (const l of doc.links) {
      say(l.from, `Line to ${name(l.to)}${l.label ? `: ${l.label}` : ''}`);
      say(l.to, `Line from ${name(l.from)}${l.label ? `: ${l.label}` : ''}`);
    }
    for (const [id, el] of this.els) {
      const words = said.get(id)?.join('. ') ?? '';
      if ((el.getAttribute('aria-description') ?? '') === words) continue;
      if (words) el.setAttribute('aria-description', words);
      else el.removeAttribute('aria-description');
    }
  }

  // Drag preview ----------------------------------------------------------------

  /** Show where a drop would land: a short bar joined to its new parent. */
  showDrop(drop) {
    for (const el of this.topics.querySelectorAll('.receiving')) el.classList.remove('receiving');
    this.preview.replaceChildren();
    if (!drop?.parent) return;
    const parent = this.layout.boxes.get(drop.parent);
    this.els.get(drop.parent).classList.toggle('receiving', Boolean(drop.onto));
    if (drop.x === undefined) return;
    const down = drop.axis === 'y';
    const box = down
      ? { x: drop.x - 4, y: drop.y, w: 8, h: 32, axis: 'y', side: 1, kind: 'bar' }
      : { x: drop.dir > 0 ? drop.x : drop.x - 72, y: drop.y - 4, w: 72, h: 8, axis: 'x', side: drop.dir, kind: 'bar' };
    const path = document.createElementNS(SVG, 'path');
    path.setAttribute('d', branch(parent, box, this.store.doc.line).d);
    const bar = document.createElementNS(SVG, 'rect');
    for (const [k, v] of Object.entries({ x: box.x, y: box.y, width: box.w, height: box.h, rx: 4 })) bar.setAttribute(k, v);
    this.preview.append(path, bar);
  }

  get palette() { return THEMES[this.theme]; }
}
