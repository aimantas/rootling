// The document and every operation on it. No DOM in here, so it can be tested in Node.
//
// doc  = { format, version, id, title, layout, palette, colors?: [8 hex], spacing?, line?, root, floating: [node], links: [link] }
// node = { id, text, children, folded?, side?, color?: palette index or hex, note?, href?, task?, priority?, x?, y?,
//          image?: { id, w, h }, tags?, due?, progress?, group?, size?, shape?, bold?, italic? }
// link = { id, from, to, label?, bend? }

import { isHex } from './palettes.js';

export const LAYOUTS = ['map', 'right', 'down'];
export const PALETTES = ['bright', 'harbour', 'ember', 'ink', 'custom'];
export const COLOR_COUNT = 8;
export const SPACINGS = ['compact', 'normal', 'roomy'];
export const LINES = ['curved', 'straight', 'angled'];
export const SHAPES = ['line', 'box', 'pill', 'plain'];
export const SIZES = ['s', 'm', 'l', 'xl'];
const MAX_DEPTH = 400;

export const uid = () => Math.random().toString(36).slice(2, 10).padEnd(8, '0');

export const createNode = (text = '', extra = {}) => ({ id: uid(), text, children: [], ...extra });

export function createDoc(title = 'Untitled map') {
  return {
    format: 'rootling', version: 1, id: uid(), title,
    layout: 'map', palette: 'bright',
    root: createNode(title), floating: [], links: [],
  };
}

export const treesOf = (doc) => [doc.root, ...doc.floating];

export function walk(node, visit, parent = null, depth = 0) {
  visit(node, parent, depth);
  for (const child of node.children) walk(child, visit, node, depth + 1);
}

export function walkDoc(doc, visit) {
  for (const tree of treesOf(doc)) walk(tree, (n, p, d) => visit(n, p, d, tree));
}

export function indexDoc(doc) {
  const index = new Map();
  walkDoc(doc, (node, parent, depth, tree) => index.set(node.id, { node, parent, depth, tree }));
  return index;
}

const contains = (node, id) => node.id === id || node.children.some((c) => contains(c, id));

/** Selected ids without those already covered by a selected ancestor, in document order. */
export function topmost(doc, ids) {
  const wanted = new Set(ids);
  const out = [];
  const visit = (node) => {
    if (wanted.has(node.id)) out.push(node.id);
    else node.children.forEach(visit);
  };
  treesOf(doc).forEach(visit);
  return out;
}

/** Copy topics under new ids, along with the lines that run between them. */
export function copyTopics(nodes, links = []) {
  const ids = new Map();
  const copies = nodes.map((node) => {
    const copy = structuredClone(node);
    walk(copy, (n) => { ids.set(n.id, uid()); n.id = ids.get(n.id); });
    return copy;
  });
  return {
    nodes: copies,
    links: links.filter((l) => ids.has(l.from) && ids.has(l.to)).map((l) => ({ ...structuredClone(l), id: uid(), from: ids.get(l.from), to: ids.get(l.to) })),
  };
}

function listHolding(doc, id) {
  const entry = indexDoc(doc).get(id);
  if (!entry) return null;
  return entry.parent ? entry.parent.children : entry.node === doc.root ? null : doc.floating;
}

function detach(doc, id) {
  const list = listHolding(doc, id);
  if (!list) return null;
  return list.splice(list.findIndex((n) => n.id === id), 1)[0];
}

const sideOf = (node) => (node.side === 'left' ? 'left' : 'right');

export function lighterSide(doc) {
  const count = (side) => doc.root.children.filter((c) => c.side === side).length;
  return count('right') <= count('left') ? 'right' : 'left';
}

function nextColor(doc) {
  const used = Array(COLOR_COUNT).fill(0);
  for (const c of doc.root.children) if (Number.isInteger(c.color)) used[c.color] += 1;
  return used.indexOf(Math.min(...used));
}

/** Main topics own a side and a colour. Everything deeper inherits both. */
function settle(doc, node, parent, side) {
  if (parent === doc.root) {
    node.side = side ?? node.side ?? lighterSide(doc);
    node.color ??= nextColor(doc);
  } else if (node.side) {
    delete node.side;
    delete node.color;
  }
  delete node.x;
  delete node.y;
}

/** Put a node under a parent. `before` and `after` are sibling ids; without them it goes last. */
export function insert(doc, node, { parent, before, after, side }) {
  const target = indexDoc(doc).get(parent)?.node;
  if (!target) return null;
  settle(doc, node, target, side);
  const at = (id) => (id ? target.children.findIndex((c) => c.id === id) : -1);
  let i = at(before);
  if (i < 0 && at(after) >= 0) i = at(after) + 1;
  target.children.splice(i < 0 ? target.children.length : i, 0, node);
  return node.id;
}

export function addChild(doc, parentId, node = createNode()) {
  const parent = indexDoc(doc).get(parentId)?.node;
  if (!parent) return null;
  delete parent.folded;
  return insert(doc, node, { parent: parentId });
}

export function addSibling(doc, id, node = createNode(), where = 'after') {
  const entry = indexDoc(doc).get(id);
  if (!entry?.parent) return null;
  return insert(doc, node, { parent: entry.parent.id, [where]: id, side: entry.node.side });
}

export function addFloating(doc, x, y, node = createNode()) {
  delete node.side;
  Object.assign(node, { x: Math.round(x), y: Math.round(y) });
  doc.floating.push(node);
  return node.id;
}

/** Wrap topics that share a parent in a new topic. */
export function insertParent(doc, ids, node = createNode()) {
  const index = indexDoc(doc);
  const top = topmost(doc, ids);
  const first = index.get(top[0]);
  if (!first?.parent || top.some((id) => index.get(id).parent !== first.parent)) return null;
  insert(doc, node, { parent: first.parent.id, before: top[0], side: first.node.side });
  if (first.node.color != null) node.color = first.node.color;
  for (const id of top) insert(doc, detach(doc, id), { parent: node.id });
  return node.id;
}

/** Move (or copy) topics to a parent, or to a free spot when the target has no parent. */
export function move(doc, ids, target, { copy = false } = {}) {
  const index = indexDoc(doc);
  const top = topmost(doc, ids).filter((id) => id !== doc.root.id || copy);
  if (!top.length) return [];
  // Nothing is taken out of the map before its new place is known to exist.
  if (target.parent && !index.has(target.parent)) return [];
  if (target.parent && !copy && top.some((id) => contains(index.get(id).node, target.parent))) return [];
  const copied = copy && copyTopics(top.map((id) => index.get(id).node), doc.links);
  if (copied) doc.links.push(...copied.links);
  const nodes = copied ? copied.nodes : top.map((id) => detach(doc, id));
  // What was moved stays in sight, so it can be selected and moved again.
  if (target.parent) delete index.get(target.parent)?.node.folded;
  let { after } = target;
  nodes.forEach((node, i) => {
    if (!target.parent) {
      addFloating(doc, target.x, target.y + i * 60, node);
      return;
    }
    insert(doc, node, { ...target, after });
    after = node.id;
  });
  return nodes.map((n) => n.id);
}

/** Delete topics and say what should be selected next. */
export function remove(doc, ids, { keepChildren = false } = {}) {
  const index = indexDoc(doc);
  const top = topmost(doc, ids).filter((id) => id !== doc.root.id);
  if (!top.length) return null;
  const gone = new Set(top);
  const { parent, node } = index.get(top[0]);
  const siblings = (parent ? parent.children : doc.floating)
    .filter((s) => !parent || parent !== doc.root || sideOf(s) === sideOf(node));
  const at = siblings.indexOf(node);
  const near = siblings.slice(at).find((s) => !gone.has(s.id))
    ?? siblings.slice(0, at).reverse().find((s) => !gone.has(s.id));
  let next = near?.id ?? parent?.id ?? doc.root.id;
  for (const id of top) {
    const { node: victim, parent: home } = index.get(id);
    if (keepChildren && home && victim.children.length) {
      next = victim.children[0].id;
      for (const child of [...victim.children]) insert(doc, child, { parent: home.id, before: id, side: victim.side });
    } else if (keepChildren && victim.children.length) {
      // Under a floating topic there is no parent to move up to, so its children float themselves.
      next = victim.children[0].id;
      victim.children.forEach((child, i) => {
        if (victim.color != null) child.color ??= victim.color;
        addFloating(doc, victim.x, victim.y + i * 60, child);
      });
    }
    detach(doc, id);
  }
  return next;
}

/** Reorder among siblings on the same side. dir is -1 or 1. */
export function shift(doc, ids, dir, { lanes = true } = {}) {
  const index = indexDoc(doc);
  const top = topmost(doc, ids);
  const parent = index.get(top[0])?.parent;
  if (!parent || top.some((id) => index.get(id).parent !== parent)) return false;
  // On the map the two sides of the centre are separate rows. A list has one.
  const lane = lanes && parent === doc.root && doc.layout === 'map' ? sideOf(index.get(top[0]).node) : null;
  const peers = parent.children.filter((c) => !lane || sideOf(c) === lane);
  const spots = top.map((id) => peers.findIndex((p) => p.id === id)).filter((i) => i >= 0);
  const edge = peers[dir < 0 ? Math.min(...spots) - 1 : Math.max(...spots) + 1];
  if (!edge) return false;
  const list = parent.children;
  const nodes = top.map((id) => detach(doc, id));
  list.splice(list.indexOf(edge) + (dir < 0 ? 0 : 1), 0, ...nodes);
  return true;
}

/** Make topics children of the sibling above them. */
export function indent(doc, ids, { lanes = true } = {}) {
  const index = indexDoc(doc);
  const top = topmost(doc, ids);
  const { parent, node } = index.get(top[0]) ?? {};
  if (!parent) return false;
  const peers = parent.children.filter((c) => !lanes || parent !== doc.root || doc.layout !== 'map' || sideOf(c) === sideOf(node));
  const host = peers[peers.indexOf(node) - 1];
  if (!host || top.includes(host.id)) return false;
  move(doc, top, { parent: host.id });
  return true;
}

/** Make topics siblings of their parent. Main topics cross to the other side instead. */
export function outdent(doc, ids) {
  const index = indexDoc(doc);
  const top = topmost(doc, ids);
  const { parent, node } = index.get(top[0]) ?? {};
  if (!parent) return false;
  if (parent === doc.root) {
    if (doc.layout !== 'map') return false;
    const side = sideOf(node) === 'left' ? 'right' : 'left';
    for (const id of top) if (index.get(id).parent === doc.root) index.get(id).node.side = side;
    return true;
  }
  const grand = index.get(parent.id).parent;
  if (!grand) return false;
  move(doc, top, { parent: grand.id, after: parent.id, side: parent.side });
  return true;
}

export function duplicate(doc, ids) {
  const index = indexDoc(doc);
  const top = topmost(doc, ids).filter((id) => id !== doc.root.id);
  const { nodes, links } = copyTopics(top.map((id) => index.get(id).node), doc.links);
  doc.links.push(...links);
  return top.map((id, i) => {
    const { node, parent } = index.get(id);
    const copy = nodes[i];
    if (!parent) return addFloating(doc, node.x + 40, node.y + 60, copy);
    return insert(doc, copy, { parent: parent.id, after: id, side: node.side });
  });
}

export function connect(doc, from, to) {
  if (from === to || doc.links.some((l) => (l.from === from && l.to === to) || (l.from === to && l.to === from))) return null;
  const link = { id: uid(), from, to };
  doc.links.push(link);
  return link.id;
}

// Images ----------------------------------------------------------------------

/** Put images where they were dropped: on a topic, between topics, or free on the canvas. */
export function placeImages(doc, images, drop) {
  const target = drop.parent && indexDoc(doc).get(drop.parent)?.node;
  if (drop.parent && !target) return [];
  const rest = [...images];
  const out = [];
  if (drop.onto && !target.image) {
    target.image = rest.shift();
    out.push(target.id);
  }
  if (drop.onto && rest.length) delete target.folded;
  let { after } = drop;
  rest.forEach((image, i) => {
    const node = createNode('', { image });
    if (!target) out.push(addFloating(doc, drop.x + i * 48, drop.y + i * 48, node));
    else if (drop.onto) out.push(insert(doc, node, { parent: target.id }));
    else {
      out.push(insert(doc, node, { ...drop, after }));
      after = node.id;
    }
  });
  return out;
}

/** Take an image off one topic and drop it elsewhere. Two topics with images swap them. */
export function moveImage(doc, from, drop) {
  const index = indexDoc(doc);
  const source = index.get(from)?.node;
  if (!source?.image || (drop.parent === from && drop.onto) || (drop.parent && !index.has(drop.parent))) return [];
  const { image } = source;
  const target = drop.onto && index.get(drop.parent)?.node;
  if (target?.image) {
    source.image = target.image;
    target.image = image;
    return [target.id];
  }
  delete source.image;
  return placeImages(doc, [image], drop);
}

export function imageIds(doc) {
  const ids = new Set();
  walkDoc(doc, (n) => { if (n.image) ids.add(n.image.id); });
  return ids;
}

export function allTags(doc) {
  const tags = new Set();
  walkDoc(doc, (n) => n.tags?.forEach((t) => tags.add(t)));
  return [...tags].sort((a, b) => a.localeCompare(b));
}

export const cleanTag = (value) => String(value).trim().replace(/^#/, '').replace(/[\s#]+/g, '-').slice(0, 40);

export function safeHref(value) {
  const text = String(value ?? '').trim();
  if (!text) return '';
  const guess = /^[a-z][a-z0-9+.-]*:/i.test(text) ? text : `https://${text}`;
  try {
    const url = new URL(guess);
    return ['http:', 'https:', 'mailto:'].includes(url.protocol) ? url.href : '';
  } catch {
    return '';
  }
}

const validId = (id) => typeof id === 'string' && /^[\w-]{1,64}$/.test(id);

/** Rebuild a document from untrusted JSON, keeping only fields we know. */
export function normalize(raw) {
  if (!raw || typeof raw !== 'object' || !raw.root) throw new Error('This file does not contain a map.');
  const seen = new Set();
  const num = (v) => (Number.isFinite(v) ? v : 0);
  // Past the deepest level topics are put side by side, so that none are lost.
  const level = (kids) => {
    const out = [];
    for (const todo = [...kids]; todo.length;) {
      const n = todo.shift();
      out.push({ ...n, children: [] });
      if (Array.isArray(n?.children)) todo.unshift(...n.children);
    }
    return out;
  };
  const clean = (n, depth) => {
    const id = validId(n?.id) && !seen.has(n.id) ? n.id : uid();
    seen.add(id);
    const node = { id, text: String(n?.text ?? ''), children: [] };
    if (n?.folded === true) node.folded = true;
    if (n?.side === 'left' || n?.side === 'right') node.side = n.side;
    if (Number.isInteger(n?.color) && n.color >= 0 && n.color < COLOR_COUNT) node.color = n.color;
    else if (isHex(n?.color)) node.color = n.color.toLowerCase();
    if (n?.note) node.note = String(n.note);
    if (safeHref(n?.href)) node.href = safeHref(n.href);
    if (n?.task === 'todo' || n?.task === 'done') node.task = n.task;
    if ([1, 2, 3].includes(n?.priority)) node.priority = n.priority;
    if (validId(n?.image?.id) && n.image.w > 0 && n.image.h > 0) {
      node.image = { id: n.image.id, w: Math.min(1200, num(n.image.w)), h: Math.min(2400, num(n.image.h)) };
    }
    const tags = Array.isArray(n?.tags) ? [...new Set(n.tags.map(cleanTag).filter(Boolean))] : [];
    if (tags.length) node.tags = tags;
    if (typeof n?.due === 'string' && /^\d{4}-\d\d-\d\d$/.test(n.due)) node.due = n.due;
    if (Number.isFinite(n?.progress)) node.progress = Math.round(Math.min(100, Math.max(0, n.progress)));
    if (SIZES.includes(n?.size) && n.size !== 'm') node.size = n.size;
    if (SHAPES.includes(n?.shape)) node.shape = n.shape;
    for (const flag of ['group', 'bold', 'italic']) if (n?.[flag] === true) node[flag] = true;
    if (Array.isArray(n?.children)) node.children = (depth < MAX_DEPTH ? n.children : level(n.children)).map((c) => clean(c, depth + 1));
    return node;
  };
  const doc = createDoc(String(raw.title || raw.root.text || 'Untitled map'));
  if (validId(raw.id)) doc.id = raw.id;
  if (LAYOUTS.includes(raw.layout)) doc.layout = raw.layout;
  if (Array.isArray(raw.colors) && raw.colors.length === COLOR_COUNT && raw.colors.every(isHex)) doc.colors = raw.colors.map((c) => c.toLowerCase());
  if (PALETTES.includes(raw.palette) && (raw.palette !== 'custom' || doc.colors)) doc.palette = raw.palette;
  if (SPACINGS.includes(raw.spacing)) doc.spacing = raw.spacing;
  if (LINES.includes(raw.line)) doc.line = raw.line;
  doc.root = clean(raw.root, 0);
  doc.floating = (Array.isArray(raw.floating) ? raw.floating : [])
    .map((f) => Object.assign(clean(f, 0), { x: num(f?.x), y: num(f?.y) }));
  for (const child of doc.root.children) settle(doc, child, doc.root);
  doc.links = (Array.isArray(raw.links) ? raw.links : [])
    .filter((l) => l && seen.has(l.from) && seen.has(l.to) && l.from !== l.to)
    .map((l) => ({
      id: validId(l.id) ? l.id : uid(), from: l.from, to: l.to,
      ...(l.label ? { label: String(l.label) } : {}),
      ...(l.bend ? { bend: { x: num(l.bend.x), y: num(l.bend.y) } } : {}),
    }));
  return doc;
}

/** Holds the current document, the selection and undo history. */
export class Store {
  #listeners = new Set();
  #past = [];
  #future = [];

  constructor(doc) { this.load(doc); }

  load(doc) {
    this.doc = doc;
    this.#past = [];
    this.#future = [];
    this.index = indexDoc(doc);
    this.selection = [doc.root.id];
    this.link = null;
    this.#emit({ loaded: true });
  }

  subscribe(fn) { this.#listeners.add(fn); }
  #emit(event) { for (const fn of this.#listeners) fn(event); }

  node(id) { return this.index.get(id)?.node; }
  get current() { return this.selection.at(-1) ?? null; }
  get canUndo() { return this.#past.length > 0; }
  get canRedo() { return this.#future.length > 0; }

  /** Run a mutation as one undo step. Steps sharing a `merge` key collapse into one. */
  change(mutate, { merge = null } = {}) {
    const before = JSON.stringify(this.doc);
    const selection = [...this.selection];
    const result = mutate(this.doc);
    this.index = indexDoc(this.doc);
    this.doc.links = this.doc.links.filter((l) => this.index.has(l.from) && this.index.has(l.to));
    const dirty = JSON.stringify(this.doc) !== before;
    if (dirty) {
      if (!merge || this.#past.at(-1)?.merge !== merge) this.#past.push({ doc: before, selection, merge, future: merge ? this.#future : [] });
      if (this.#past.length > 200) this.#past.shift();
      this.#future = [];
    }
    this.#tidySelection();
    // `dirty` is false when the mutation left the map as it was: nothing to store, nothing to undo.
    this.#emit({ changed: true, dirty });
    return result;
  }

  select(ids, { link = null } = {}) {
    this.selection = [...new Set([ids].flat())].filter((id) => this.index.has(id));
    this.link = link;
    this.#emit({ selected: true });
  }

  undo() { this.#travel(this.#past, this.#future); }
  redo() { this.#travel(this.#future, this.#past); }

  /** Undo the last step and forget it, for topics that were never given a name. With a `merge` key, only when that step is the last one. */
  rollback(merge) {
    if (merge !== undefined && this.#past.at(-1)?.merge !== merge) return false;
    this.#travel(this.#past, null);
    return true;
  }

  #travel(from, to) {
    const step = from.pop();
    if (!step) return;
    if (to) to.push({ doc: JSON.stringify(this.doc), selection: [...this.selection] });
    else this.#future = step.future;
    // The map may have been saved under another id since then.
    this.doc = Object.assign(JSON.parse(step.doc), { id: this.doc.id });
    this.index = indexDoc(this.doc);
    this.selection = step.selection;
    this.#tidySelection();
    this.#emit({ changed: true, dirty: true });
  }

  #tidySelection() {
    this.selection = this.selection.filter((id) => this.index.has(id));
    if (!this.doc.links.some((l) => l.id === this.link)) this.link = null;
  }
}
