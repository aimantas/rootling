import * as model from './model.js';
import { View } from './view.js';
import { attachPointer } from './pointer.js';
import { findDrop, outward, step } from './spatial.js';
import { byId, byKey, commands, GROUPS } from './commands.js';
import { comboOf, types } from './keys.js';
import { caps, setupTips } from './tips.js';
import { icon } from './icons.js';
import { ACCENTS, THEMES, baseColors, clear, logo, onColor, swatches } from './palettes.js';
import { parseOutline, toMarkdown, toOpml, toOutline } from './io.js';
import { backupFile, mapFile, openFile } from './files.js';
import { addImage, fromDataUrl, sniff } from './images.js';
import { choices, h, swatch, tint, well } from './dom.js';
import { createLibrary } from './library.js';
import { createInspector } from './inspector.js';
import { createOutline } from './outline.js';
import { createTools, offerTools } from './agent.js';
import { toPng, toSvg } from './picture.js';
import { sampleDoc } from './sample.js';
import * as storage from './storage.js';

const $ = (sel) => document.querySelector(sel);
const CLIP = 'application/x-rootling';
const canvas = $('#canvas');
const phone = matchMedia('(max-width: 760px)');

const store = new model.Store(sampleDoc());
const view = new View(canvas, store);

const app = {
  store, view, picking: null, recall: new Map(), focus: null, filter: null, opened: false, swap: null, flush, save, catchUp,

  run(id) {
    const c = byId.get(id);
    if (!c?.run || !this.allows(c)) return;
    // When an unnamed new topic was thrown away, the selection is an older topic the command was not meant for.
    if (id !== 'edit' && this.commitEdit() === false && (c.needs || id === 'undo')) return;
    // A drag in progress has changed the map for show. It is put back before history moves.
    if (id === 'undo' || id === 'redo') pointer.cancel();
    c.run(this);
  },

  allows({ needs, id }) {
    const picked = store.selection.length > 0;
    const branch = store.selection.some((s) => s !== store.doc.root.id);
    if (id === 'undo') return store.canUndo;
    if (id === 'redo') return store.canRedo;
    if (id === 'sibling') return picked;
    return !needs || (needs === 'any' ? branch || Boolean(store.link) : needs === 'topic' ? picked : branch);
  },

  select(ids, { link = null, reveal = true } = {}) {
    store.select(ids, { link });
    if (reveal && store.current) view.reveal(store.current);
  },

  // Adding and naming ---------------------------------------------------------

  /** Add a topic and name it, as a single undo step. */
  addNamed(add) {
    const merge = `new:${model.uid()}`;
    const id = store.change(add, { merge });
    if (!id) return;
    this.select(id, { reveal: false });
    this.beginEdit(id, { merge });
  },

  addChild() { this.addNamed((doc) => model.addChild(doc, store.current)); },

  addSibling(where) {
    const { current } = store;
    if (!store.index.get(current)?.parent) {
      if (current === store.doc.root.id) this.addChild();
      else this.addFloating();
      return;
    }
    this.addNamed((doc) => model.addSibling(doc, current, model.createNode(), where));
  },

  addFloating(x, y) {
    if (x === undefined) {
      const box = view.layout.boxes.get(store.current);
      const r = canvas.getBoundingClientRect();
      const mid = view.toWorld(r.left + r.width / 2, r.top + r.height * 0.75);
      [x, y] = box && store.current !== store.doc.root.id ? [box.x + box.w / 2, box.y + box.h + 70] : [mid.x, mid.y];
    }
    this.addNamed((doc) => model.addFloating(doc, x, y));
  },

  wrap() {
    const ids = [...store.selection];
    this.addNamed((doc) => model.insertParent(doc, ids));
  },

  beginEdit(id, { merge = null, clear = false, all = false } = {}) {
    if (!id || view.editing === id) return;
    // Typing happens where the keys are: in the Outline when it has them, otherwise on the map.
    const listed = outline.focused;
    this.commitEdit();
    if (store.current !== id || store.selection.length > 1) store.select(id);
    const el = view.els.get(id);
    if (!el) return;
    const text = (listed && outline.field(id)) || el.querySelector('.text');
    view.editing = id;
    this.draft = { id, merge, text, before: store.node(id).text };
    text.closest('.topic, .entry').classList.add('editing');
    try { text.contentEditable = 'plaintext-only'; } catch { text.contentEditable = 'true'; }
    text.setAttribute('role', 'textbox');
    text.setAttribute('aria-label', 'Topic text');
    if (clear) text.textContent = '';
    text.focus({ preventScroll: true });
    const range = document.createRange();
    range.selectNodeContents(text);
    if (!all) range.collapse(false);
    getSelection().removeAllRanges();
    getSelection().addRange(range);
    view.render();
    view.reveal(id);
  },

  closeEdit() {
    const { draft } = this;
    this.draft = null;
    view.editing = null;
    const row = draft.text.closest('.entry');
    const el = row ?? draft.text.closest('.topic');
    el?.classList.remove('editing');
    draft.text.removeAttribute('contenteditable');
    draft.text.removeAttribute('role');
    draft.text.removeAttribute('aria-label');
    // Both pictures of the topic are drawn again from what is stored.
    for (const drawn of [el, view.els.get(draft.id)]) if (drawn) drawn.look = null;
    (row ? outline.list : canvas).focus({ preventScroll: true });
    setTimeout(catchUp);
    return draft;
  },

  /** Keep what was typed. Returns false when it was an empty new topic, which is dropped again. */
  commitEdit() {
    if (!this.draft) return true;
    const value = this.draft.text.innerText.replace(/ /g, ' ').replace(/\r/g, '').trim();
    const { id, merge, before } = this.closeEdit();
    if (!value && merge && !store.node(id)?.image) {
      this.unmake(id, merge);
      return false;
    }
    store.change((doc) => {
      const node = model.indexDoc(doc).get(id)?.node;
      if (!node) return;
      node.text = value || (node.image ? '' : before);
      if (node === doc.root && doc.title === before) doc.title = node.text;
    }, { merge });
    return true;
  },

  cancelEdit() {
    if (!this.draft) return;
    const { id, merge } = this.closeEdit();
    if (merge) this.unmake(id, merge);
    else { view.render(); outline.draw(); }
  },

  /** Take back a topic that was added and never named. */
  unmake(id, merge) {
    // Something else changed since it was added, a picture that finished loading for one. Then only the topic goes.
    if (!store.rollback(merge)) store.change((doc) => { model.remove(doc, [id]); });
  },

  // Changing ------------------------------------------------------------------

  remove(options) {
    if (store.link) {
      const { link } = store;
      store.change((doc) => { doc.links = doc.links.filter((l) => l.id !== link); });
      return;
    }
    const ids = [...store.selection];
    const next = store.change((doc) => model.remove(doc, ids, options));
    if (next) this.select(next);
  },

  duplicate() {
    const ids = [...store.selection];
    this.select(store.change((doc) => model.duplicate(doc, ids)));
  },

  drop(ids, target, copy) {
    const moved = store.change((doc) => model.move(doc, ids, target, { copy }));
    if (moved.length) this.select(moved);
  },

  carry(dir) {
    if (outline.focused) { outline.carry(dir); return; }
    const box = view.layout.boxes.get(store.current);
    if (!box) return;
    const ids = [...store.selection];
    if (box.kind === 'float') {
      const [dx, dy] = { left: [-20, 0], right: [20, 0], up: [0, -20], down: [0, 20] }[dir];
      store.change((doc) => { for (const f of doc.floating) if (ids.includes(f.id)) { f.x += dx; f.y += dy; } }, { merge: `nudge:${ids}` });
    } else {
      const out = outward(box);
      const back = { left: 'right', right: 'left', down: 'up' }[out];
      store.change((doc) => {
        if (dir === out) model.indent(doc, ids);
        else if (dir === back) model.outdent(doc, ids);
        else model.shift(doc, ids, dir === 'up' || dir === 'left' ? -1 : 1);
      });
    }
    view.reveal(store.current);
  },

  edit(ids, mutate, options) {
    store.change((doc) => {
      const index = model.indexDoc(doc);
      for (const id of ids) mutate(index.get(id).node);
    }, options);
  },

  cycleTask(ids) {
    const now = store.node(ids[0]).task;
    const next = now === 'todo' ? 'done' : now === 'done' ? undefined : 'todo';
    this.edit(ids, (n) => { if (next) n.task = next; else delete n.task; });
  },

  /** The checkbox itself only ticks and unticks. */
  tick(id) { this.edit([id], (n) => { n.task = n.task === 'done' ? 'todo' : 'done'; }); },

  setPriority(p) {
    const same = store.selection.every((id) => store.node(id).priority === p);
    this.edit(store.selection, (n) => { if (p && !same) n.priority = p; else delete n.priority; });
  },

  cyclePriority() { this.setPriority([1, 2, 3, null][store.node(store.current).priority ?? 0]); },

  setColor(c, merge = null) { this.edit(store.selection, (n) => { if (c == null) delete n.color; else n.color = c; }, { merge }); },

  /** The palette's colours and a free choice, for the toolbar and the panel. */
  topicSwatches(node) {
    const main = store.doc.root.children.includes(node);
    const own = typeof node.color === 'string';
    return [
      // Pressing the colour a topic already has gives it back its branch's colour.
      ...swatches(store.doc.palette, view.theme, store.doc.colors).map((hex, i) => swatch(`Colour ${i + 1}`, hex, node.color === i,
        () => { $('#colors').hidePopover(); $('#more').hidePopover(); this.setColor(node.color === i && !main ? null : i); }, `color:${i}`)),
      well('Any colour', own ? node.color : '#2f5fe0', own, (hex, merge) => this.setColor(hex, merge)),
    ];
  },

  setPalette(name) {
    store.change((doc) => {
      if (name === 'custom') doc.colors ??= storage.getPref('colors', null) ?? baseColors(doc);
      doc.palette = name;
    });
  },

  tintPalette(i, hex, merge) {
    store.change((doc) => { doc.colors[i] = hex; }, { merge });
    storage.setPref('colors', store.doc.colors);
  },

  get accent() { return storage.getPref('accent', ACCENTS[0][1]); },
  setAccent(hex) {
    storage.setPref('accent', hex);
    applyAccent();
  },

  nextColor() {
    const { color } = store.node(store.current);
    this.setColor(Number.isInteger(color) ? (color + 1) % model.COLOR_COUNT : 0);
  },

  toggleFold(ids) {
    const open = ids.filter((id) => store.node(id).children.length);
    if (!open.length) return;
    const fold = !store.node(open[0]).folded;
    this.edit(open, (n) => { if (fold) n.folded = true; else delete n.folded; });
  },

  /** Open the map down to a depth. Folds further down stay as they were, and a second press brings back the folds from before. */
  showLevels(n) {
    const inner = () => [...store.index.values()].filter((e) => e.node.children.length);
    const shut = () => inner().filter((e) => e.node.folded).map((e) => e.node.id);
    // Folds made by hand since the last time start a new memory.
    const kept = this.folds?.after === shut().join() ? this.folds : null;
    if (kept?.level === n) {
      this.edit(inner().map((e) => e.node.id), (node) => { if (kept.before.has(node.id)) node.folded = true; else delete node.folded; });
      this.folds = null;
    } else {
      const before = kept?.before ?? new Set(shut());
      this.edit(inner().filter((e) => e.depth <= n).map((e) => e.node.id), (node) => { if (store.index.get(node.id).depth === n) node.folded = true; else delete node.folded; });
      this.folds = { level: n, before, after: shut().join() };
    }
    if (!view.layout.boxes.has(store.current)) this.select(store.doc.root.id);
    view.fit();
  },

  foldAll() {
    const inner = [...store.index.values()].filter((e) => e.depth > 0 && e.node.children.length).map((e) => e.node);
    const fold = inner.some((n) => !n.folded);
    this.edit(inner.map((n) => n.id), (n) => { if (fold) n.folded = true; else delete n.folded; });
    if (!view.layout.boxes.has(store.current)) store.select(store.doc.root.id);
    view.fit();
  },

  setLayout(layout) {
    store.change((doc) => { doc.layout = layout; });
    view.fit();
  },

  toggleGroup() {
    const on = store.node(store.current).group === true;
    this.edit(store.selection, (n) => { if (on) delete n.group; else n.group = true; });
  },

  // Images --------------------------------------------------------------------

  /** What a drop at this point on the screen would do. */
  dropAt(clientX, clientY) {
    return findDrop(view.layout.boxes, view.toWorld(clientX, clientY), {
      folded: (id) => Boolean(store.node(id)?.folded), split: store.doc.layout === 'map',
    });
  },

  /** Store picture files and put them on the map. Without a place they go to the selected topic. */
  async placeImages(files, drop, swap = null) {
    const images = [];
    for (const file of files) {
      try { images.push(await addImage(file)); } catch (error) { toast(error.message); }
    }
    if (!images.length) return;
    if (swap && store.node(swap)) { this.edit([swap], (n) => { [n.image] = images; }); return; }
    const r = canvas.getBoundingClientRect();
    const to = drop ?? (store.current ? { parent: store.current, onto: true } : view.toWorld(r.left + r.width / 2, r.top + r.height / 2));
    const ids = store.change((doc) => model.placeImages(doc, images, to)).filter(Boolean);
    if (ids.length) this.select(ids);
  },

  dropPicture(from, drop) {
    const ids = store.change((doc) => model.moveImage(doc, from, drop)).filter(Boolean);
    if (ids.length) this.select(ids);
  },

  removeImage(id) {
    const node = store.node(id);
    if (!node.text && id !== store.doc.root.id && !node.children.length) {
      this.select(id);
      this.remove();
    } else this.edit([id], (n) => { delete n.image; n.text ||= 'Topic'; });
  },

  /** `swap` puts the chosen picture in place of the one the topic has. */
  pickImage(swap = false) {
    this.swap = swap ? store.current : null;
    $('#image-file').click();
  },

  // Advanced mode ---------------------------------------------------------------

  toggleAdvanced(open = $('#inspector').hidden) {
    $('#inspector').hidden = !open;
    $('.bar [data-cmd=advanced]').setAttribute('aria-pressed', open);
    storage.setPref('advanced', open);
    drawInspector();
    if (open && store.current) view.reveal(store.current);
  },

  /** Work out which topics stay bright while a filter or focus is on. */
  applyDim() {
    if (this.focus && !store.index.has(this.focus)) this.focus = null;
    let keep = null;
    if (this.focus) {
      keep = new Set();
      model.walk(store.node(this.focus), (n) => keep.add(n.id));
    }
    if (this.filter) {
      const { key, value } = this.filter;
      const hit = new Set([...store.index.values()].filter(({ node }) => (key === 'tag' ? node.tags?.includes(value) : node[key] === value)).map((e) => e.node.id));
      if (!hit.size) this.filter = null;
      else keep = keep ? new Set([...hit].filter((id) => keep.has(id))) : hit;
    }
    view.paintDim(keep);
  },

  setFilter(filter) {
    this.filter = filter;
    this.applyDim();
    drawInspector();
  },

  toggleFocus() {
    this.focus = this.focus || !store.current ? null : store.current;
    this.applyDim();
    if (this.focus) view.fitTo([...view.dimmed]);
    else view.fit();
    drawInspector();
  },

  // Moving around -------------------------------------------------------------

  go(dir, extend = false) {
    if (outline.focused && !this.picking) { outline.go(dir, extend); return; }
    const from = this.picking?.at ?? store.current ?? store.doc.root.id;
    const to = step(view.layout.boxes, from, dir, this.recall);
    if (!to) return;
    const { parent } = view.layout.boxes.get(to);
    if (parent) this.recall.set(parent, to);
    if (this.picking) this.aim(to);
    else if (!extend) this.select(to);
    // Going back over the last step lets go of it again.
    else if (store.selection.at(-2) === to) this.select(store.selection.slice(0, -1));
    else this.select([...store.selection.filter((id) => id !== to), to]);
  },

  /** Select every sibling from the first picked topic to this one. */
  selectRange(id) {
    const [from] = store.selection;
    const parent = store.index.get(id)?.parent;
    if (!parent || from === id || store.index.get(from)?.parent !== parent) return false;
    const { boxes } = view.layout;
    const row = parent.children.map((c) => c.id).filter((c) => boxes.get(c)?.side === boxes.get(id).side);
    const [a, b] = [row.indexOf(from), row.indexOf(id)];
    if (a < 0) return false;
    this.select([from, ...row.slice(Math.min(a, b), Math.max(a, b) + 1).filter((c) => c !== from && c !== id), id]);
    return true;
  },

  goCentre() {
    this.select(store.doc.root.id, { reveal: false });
    view.centreOn(store.doc.root.id);
  },

  selectAll() { this.select([...view.layout.boxes.keys()], { reveal: false }); },

  /** Unfold whatever hides a topic, then go to it. */
  jump(id) {
    const closed = [];
    for (let p = store.index.get(id)?.parent; p; p = store.index.get(p.id).parent) if (p.folded) closed.push(p.id);
    if (closed.length) this.edit(closed, (n) => { delete n.folded; });
    this.select(id);
    canvas.focus({ preventScroll: true });
  },

  // Relationship lines --------------------------------------------------------

  connect() {
    const [from, to] = store.selection;
    if (store.selection.length === 2) {
      store.change((doc) => model.connect(doc, from, to));
      return;
    }
    this.picking = { from: store.current, at: store.current };
    canvas.classList.add('picking');
    toast('Pick a topic to connect');
  },

  aim(id) {
    view.els.get(this.picking.at)?.classList.remove('receiving');
    this.picking.at = id;
    if (id !== this.picking.from) view.els.get(id).classList.add('receiving');
    canvas.setAttribute('aria-activedescendant', `t-${id}`);
    view.reveal(id);
  },

  finishConnect(id = this.picking.at) {
    const { from } = this.picking;
    this.cancelConnect();
    const link = store.change((doc) => model.connect(doc, from, id));
    if (link) this.select([], { link });
  },

  cancelConnect() {
    if (!this.picking) return false;
    view.els.get(this.picking.at)?.classList.remove('receiving');
    this.picking = null;
    canvas.classList.remove('picking');
    view.paintSelection();
    toast();
    return true;
  },

  editLabel(id) {
    const link = store.doc.links.find((l) => l.id === id);
    const text = view.lines.get(id)?.querySelector('text');
    if (!link || !text) return;
    const at = view.toScreen(Number(text.getAttribute('x')), Number(text.getAttribute('y')));
    const input = Object.assign(document.createElement('input'), { className: 'label-input', value: link.label ?? '', ariaLabel: 'Line label' });
    Object.assign(input.style, { left: `${at.x}px`, top: `${at.y - 4}px` });
    let open = true;
    const close = (keep) => {
      if (!open) return;
      open = false;
      const label = input.value.trim();
      input.remove();
      if (keep) store.change((doc) => { const l = doc.links.find((x) => x.id === id); if (!l) return; if (label) l.label = label; else delete l.label; });
      canvas.focus({ preventScroll: true });
    };
    input.addEventListener('blur', () => close(true));
    input.addEventListener('keydown', (e) => {
      if (e.isComposing) return;
      if (e.key === 'Enter' || e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(e.key === 'Enter'); }
    });
    document.body.append(input);
    input.select();
    input.focus();
  },

  // Panels --------------------------------------------------------------------

  openDetails() {
    const id = store.current;
    const node = store.node(id);
    const panel = $('#details');
    $('#detail-note').value = node.note ?? '';
    $('#detail-link').value = node.href ?? '';
    const box = view.layout.boxes.get(id);
    const at = view.toScreen(box.x, box.y + box.h);
    panel.dataset.id = id;
    panel.showPopover();
    panel.style.left = `${Math.max(12, Math.min(innerWidth - panel.offsetWidth - 12, at.x))}px`;
    panel.style.top = `${Math.max(12, Math.min(innerHeight - panel.offsetHeight - 12, at.y + 10))}px`;
    $('#detail-note').focus();
  },

  saveDetails() {
    const id = $('#details').dataset.id;
    if (!store.node(id)) return;
    const note = $('#detail-note').value.trim();
    const typed = $('#detail-link').value.trim();
    const href = model.safeHref(typed);
    if (typed && !href) toast('That link was not saved. Use a web or mail address.');
    this.edit([id], (n) => {
      if (note) n.note = note; else delete n.note;
      if (href) n.href = href; else if (!typed) delete n.href;
    });
  },

  /** Keep a note that is still open, before something else takes the screen. */
  closeDetails() {
    if (!$('#details').matches(':popover-open')) return;
    this.saveDetails();
    $('#details').hidePopover();
  },

  focusTools() { tools()[0]?.focus(); },

  toggleOutline(open = $('#outline').hidden) {
    if (!open && outline.focused) {
      this.commitEdit();
      canvas.focus({ preventScroll: true });
    }
    $('#outline').hidden = !open;
    $('[data-cmd=outline]').setAttribute('aria-pressed', open);
    storage.setPref('outline', open);
    outline.draw();
  },

  setTheme(theme) {
    storage.setPref('theme', theme);
    applyTheme(theme);
  },

  openHelp() { $('#help').showModal(); },

  /** Find anything, or pick the topic that the selection moves under. */
  openFinder({ moving = false } = {}) {
    const ids = model.topmost(store.doc, store.selection).filter((id) => id !== store.doc.root.id);
    mover = moving ? { ids, inside: new Set() } : null;
    if (moving) for (const id of ids) model.walk(store.node(id), (n) => mover.inside.add(n.id));
    $('#finder-input').placeholder = moving ? 'Move to which topic?' : 'Find a topic or command';
    $('#finder-input').value = '';
    $('#finder').showModal();
    drawFinder();
    storage.listMaps().then((maps) => { shelf = maps.filter((m) => !m.template); if ($('#finder-input').value) drawFinder(); });
  },

  // Maps and files ------------------------------------------------------------

  /** Put a map on the canvas. `at` is the stored revision it came from. */
  async show(doc, at) {
    this.commitEdit();
    this.closeDetails();
    if (!await flush()) {
      toast(`${store.doc.title} has changes that are not saved.`, 'Discard them', () => { settle(); this.show(doc, at); });
      if (!library.visible) history.replaceState(null, '', `#${store.doc.id}`);
      return;
    }
    settle(at);
    Object.assign(this, { focus: null, filter: null });
    this.recall.clear();
    store.load(doc);
    view.dimmed = null;
    view.pos.clear();
    view.render({ animate: false });
    view.fit(false);
    this.opened = true;
    library.close();
    drawAll();
    address(doc.id);
    canvas.focus({ preventScroll: true });
  },

  backToMap() {
    library.close();
    address(store.doc.id);
  },

  goHome() {
    this.commitEdit();
    address('');
    return library.open('start');
  },

  showMaps() {
    this.commitEdit();
    address('');
    return library.open();
  },

  async openMap(id) {
    if (this.opened && id === store.doc.id) { this.backToMap(); return; }
    const stored = await storage.openMap(id).catch(() => null);
    if (stored) await this.show(stored.doc, stored.rev);
    else {
      toast('That map is not in this browser.');
      if (!this.opened) await this.goHome();
    }
  },

  /** Save a new map into a project, open it and get ready to name it. */
  async createMap(doc, project = null, { named = false, branch = false } = {}) {
    const made = await storage.saveMap(doc, { project }).catch(() => null);
    await this.show(doc, made?.rev);
    if (store.doc !== doc) return;
    if (!made) save();
    if (!named) this.beginEdit(doc.root.id, { all: true });
    // The centre already has its name, so typing goes on with the first branch.
    else if (branch) this.addChild();
  },

  async renameMap(id, title) {
    if (this.opened && id === store.doc.id) {
      store.change((doc) => { doc.title = title; });
      await flush();
    } else await storage.renameMap(id, title);
  },

  async deleteMap(id) {
    await flush();
    const { title } = await storage.getMeta(id);
    const undo = await storage.deleteMap(id);
    if (id === store.doc.id) {
      // Nothing is open any more, so the library stays until another map is chosen.
      this.opened = false;
      settle();
      store.load(model.createDoc());
    }
    this.library.refresh();
    for (const b of document.querySelectorAll('.home-close')) b.hidden = !this.opened;
    toast(`Deleted ${title}`, 'Undo', async () => { await undo(); this.library.refresh(); });
  },

  async saveTemplate() {
    const done = await storage.saveMap({ ...store.doc, id: model.uid() }, { template: true, project: null }).catch(() => null);
    toast(done ? `${store.doc.title} is in your templates` : 'This browser could not save the template.');
  },

  pickFile() { $('#file').click(); },

  /** Open map files. Pictures among them are placed on the current map instead. */
  async openFiles(files, drop) {
    const kinds = await Promise.all(files.map((f) => (/\.(xmind|opml|xml|json|rootling|md|markdown|txt)$/i.test(f.name) ? null : sniff(f))));
    const pictures = files.filter((f, i) => kinds[i]);
    if (pictures.length && !this.library.visible) await this.placeImages(pictures, drop);
    const project = this.library.visible ? this.library.project : (await storage.getMeta(store.doc.id).catch(() => null))?.project ?? null;
    for (const file of files.filter((f, i) => !kinds[i])) {
      try {
        const { docs, restored } = await openFile(file);
        for (const doc of docs) {
          if (await storage.getMeta(doc.id)) doc.id = model.uid();
          const { rev: at } = await storage.saveMap(doc, { project });
          await this.show(doc, at);
        }
        if (restored !== undefined) {
          applyTheme(storage.getPref('theme', null));
          toast(restored ? `Restored ${restored} ${restored === 1 ? 'map' : 'maps'}` : 'Every map in that file is already here.');
        }
        if (docs.length > 1) toast(`Opened ${docs.length} maps`);
        if (!docs.length) this.library.refresh();
      } catch (error) {
        toast(error instanceof SyntaxError ? `${file.name} could not be read.` : error.message);
      }
    }
  },

  /** Put a file in the person's downloads: one map, one project, or everything. */
  async download(kind, { id = store.doc.id, project = null } = {}) {
    this.commitEdit();
    await flush();
    try {
      const open = this.opened && id === store.doc.id;
      const doc = open || project || kind === 'all' ? store.doc : await storage.loadMap(id);
      const drawn = async (draw) => {
        if (open) return draw(view);
        const copy = offscreen(doc);
        try { return await draw(copy); } finally { copy.canvas.remove(); }
      };
      const [body, type, ext] = await {
        json: async () => [await mapFile(doc), 'application/json', 'json'],
        project: async () => [await backupFile(project.id), 'application/json', 'json'],
        all: async () => [await backupFile(null, kept === edits ? null : store.doc), 'application/json', 'json'],
        md: () => [toMarkdown(doc), 'text/markdown', 'md'],
        opml: () => [toOpml(doc), 'text/x-opml', 'opml'],
        svg: async () => [(await drawn(toSvg)).svg, 'image/svg+xml', 'svg'],
        png: async () => [await drawn(toPng), 'image/png', 'png'],
      }[kind]();
      const title = kind === 'all' ? `Rootling maps ${new Date().toLocaleDateString('sv')}` : project?.name ?? doc.title;
      const a = document.createElement('a');
      a.href = URL.createObjectURL(new Blob([body], { type }));
      a.download = `${title.replace(/[\\/:*?"<>|\n]+/g, ' ').trim().slice(0, 80) || 'map'}.${ext}`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 10000);
    } catch (error) {
      toast(error.message);
    }
  },
};

/** Draw a map that is not open, out of sight, so it can be turned into a picture. */
function offscreen(doc) {
  const host = canvas.cloneNode(true);
  for (const part of ['.groups', '.branches', '.relations', '.preview', '.topics']) host.querySelector(part).replaceChildren();
  Object.assign(host.style, { inset: 'auto', left: '-20000px', top: '0', width: '1200px', height: '800px', visibility: 'hidden' });
  host.inert = true;
  canvas.after(host);
  const copy = new View(host, new model.Store(doc));
  copy.theme = view.theme;
  // The clone starts with the zoom of the open map.
  copy.setCamera({ x: 0, y: 0, k: 1 });
  copy.render({ animate: false });
  return copy;
}

// Saving ------------------------------------------------------------------------

let timer = 0;
let saving = Promise.resolve(true);
// How many changes were made to the open map, and how many of those are stored.
let edits = 0;
let kept = 0;
// The stored revision the open map is based on. Undefined when nothing is stored yet.
let rev;
// Another tab has saved a newer version of the open map.
let behind = false;

function save() {
  edits += 1;
  clearTimeout(timer);
  timer = setTimeout(flush, 300);
}

/** Forget unsaved changes, because another map takes over from here. */
function settle(at) {
  clearTimeout(timer);
  kept = edits;
  rev = at;
  behind = false;
  saved(true);
  storage.clearDraft();
}

/** Write pending changes now. Resolves to false while something could not be stored. */
function flush() {
  clearTimeout(timer);
  saving = saving.then(write);
  return saving;
}

async function write() {
  while (kept < edits) {
    const [n, { doc }] = [edits, store];
    try {
      const done = await storage.saveMap(doc, {}, rev);
      if (!done.clash) {
        ({ rev } = done);
        kept = n;
        behind = false;
      } else if (done.clash.doc && storage.same(done.clash.doc, doc)) {
        ({ rev } = done.clash);
        kept = n;
        behind = false;
      } else await split(!done.clash.doc);
    } catch {
      saved(false);
      return false;
    }
  }
  saved(true);
  // Words still being typed are in no stored version. A tab that is out of sight can be closed without a warning, so they stay in the draft.
  if (document.hidden && app.opened && (app.draft || $('#details').matches(':popover-open'))) storage.leaveDraft(asTyped(), rev);
  else storage.clearDraft();
  return true;
}

/** The map changed in two tabs at once. This tab's version goes on as a map of its own, so neither is lost. */
async function split(gone) {
  const { id, title } = store.doc;
  const project = (await storage.getMeta(id))?.project ?? null;
  store.doc.id = model.uid();
  if (!gone) store.doc.title = `${title} (copy)`;
  const n = edits;
  ({ rev } = await storage.saveMap(store.doc, { project }));
  kept = n;
  behind = false;
  if (!library.visible) history.replaceState(null, '', `#${store.doc.id}`);
  drawStrip();
  toast(gone ? `${title} was deleted in another tab. Your changes are kept as a new map.`
    : `${title} also changed in another tab. Your version is kept as ${store.doc.title}.`, 'OK', () => {});
}

/** Show what another tab saved, as soon as nothing here is in the middle of changing. */
async function catchUp() {
  const quiet = () => behind && app.opened && kept === edits && !view.editing && !pointer.busy;
  if (!quiet()) return;
  const { id } = store.doc;
  const now = await storage.openMap(id).catch(() => null);
  if (!now || !quiet() || store.doc.id !== id) return;
  behind = false;
  rev = now.rev;
  const keep = store.selection;
  store.load(now.doc);
  store.select(keep);
  view.render();
  drawAll();
}

storage.onChange(({ id, gone }) => {
  if (library.visible) library.refresh();
  if (!app.opened || id !== store.doc.id) return;
  if (!gone) {
    behind = true;
    catchUp();
  } else if (kept === edits && !view.editing) {
    const { title } = store.doc;
    app.opened = false;
    settle();
    store.load(model.createDoc());
    app.goHome();
    toast(`${title} was deleted in another tab.`);
  }
});

/** A failed save stays on screen until one works, because the only copy is in this tab. */
function saved(ok) { $('#unsaved').hidden = ok; }
$('#unsaved').addEventListener('click', () => app.download('json'));
addEventListener('beforeunload', (e) => { if (!$('#unsaved').hidden) e.preventDefault(); });

/** The open map including text still being typed into a topic or a note. */
function asTyped() {
  const doc = structuredClone(store.doc);
  const index = model.indexDoc(doc);
  if (app.draft) { const node = index.get(app.draft.id)?.node; if (node) node.text = app.draft.text.innerText.trim() || node.text; }
  const note = $('#details').matches(':popover-open') && index.get($('#details').dataset.id)?.node;
  if (note && $('#detail-note').value.trim()) note.note = $('#detail-note').value.trim();
  return doc;
}

// A closing tab may not finish a database write, so leave a copy that the next visit picks up.
document.addEventListener('visibilitychange', () => {
  if (!document.hidden) {
    if (kept === edits) storage.clearDraft();
    catchUp();
    return;
  }
  if (app.opened && (kept < edits || app.draft || $('#details').matches(':popover-open'))) storage.leaveDraft(asTyped(), rev);
  flush();
});
addEventListener('pagehide', () => {
  app.commitEdit();
  if ($('#details').matches(':popover-open')) app.saveDetails();
  if (kept < edits) storage.leaveDraft(store.doc, rev);
  flush();
});

// Interface ---------------------------------------------------------------------

let toastTimer = 0;
function toast(message = '', action, run) {
  const el = $('#toast');
  // Everything outside an open dialog is out of reach, the toast's button included.
  const home = document.querySelector('dialog[open]') ?? document.body;
  if (el.parentNode !== home) home.append(el);
  clearTimeout(toastTimer);
  el.replaceChildren(...(message ? [message] : []));
  if (action) {
    const b = Object.assign(document.createElement('button'), { textContent: action });
    b.addEventListener('click', () => { toast(); run(); });
    el.append(b);
  }
  el.classList.toggle('open', Boolean(message));
  if (message && !app.picking) toastTimer = setTimeout(() => toast(), action ? 8000 : 3500);
}

function applyAccent() {
  const { accent } = app;
  const vars = { hero: accent, 'on-hero': onColor(accent), accent: view.theme === 'dark' ? clear(accent, 'dark', 4.5, THEMES.dark.panel) : clear(accent, 'light', 3) };
  for (const [name, value] of Object.entries(vars)) document.documentElement.style.setProperty(`--${name}`, value);
  for (const img of document.querySelectorAll('img.logo')) img.src = logo(accent);
  $('#favicon').href = logo(accent);
  if (tint.busy) return;
  drawStyle();
  if (library.visible) library.refresh();
}
// Another tab changed how the app looks.
addEventListener('storage', (e) => { if (['rootling:accent', 'rootling:theme'].includes(e.key)) applyTheme(storage.getPref('theme', null)); });

const system = matchMedia('(prefers-color-scheme: dark)');
function applyTheme(choice) {
  view.theme = choice === 'light' || choice === 'dark' ? choice : system.matches ? 'dark' : 'light';
  document.documentElement.dataset.theme = view.theme;
  applyAccent();
  view.render({ animate: false });
  drawAll();
  if (library.visible) library.refresh();
}
system.addEventListener('change', () => applyTheme(storage.getPref('theme', null)));

for (const b of document.querySelectorAll('[data-cmd]')) {
  const c = byId.get(b.dataset.cmd);
  b.type = 'button';
  if (c.icon && !b.hasAttribute('data-text')) {
    b.innerHTML = icon(c.icon);
    if (b.hasAttribute('data-short')) b.append(h('span', {}, c.short));
    b.setAttribute('aria-label', c.label);
  } else b.textContent = c.label;
  if (!b.hasAttribute('data-text')) {
    b.dataset.tip = c.label;
    if (c.keys) b.dataset.keys = c.keys[0];
  } else if (b.closest('.menu')) {
    b.replaceChildren(h('span', {}, b.dataset.text || c.label), ...(c.keys ? [caps(c.keys[0])] : []));
  }
  // Keep the canvas focused so the keyboard carries on after a click.
  b.addEventListener('mousedown', (e) => e.preventDefault());
  b.addEventListener('click', () => {
    b.closest('[popover]')?.hidePopover();
    app.run(c.id);
  });
}
for (const el of document.querySelectorAll('[data-icon]')) el.innerHTML = icon(el.dataset.icon);

function drawStrip() {
  const { selection, link, doc } = store;
  $('#strip').classList.toggle('open', selection.length > 0 || Boolean(link));
  // Enter on the centre adds a child, so a second button for the same thing is left out.
  $('#strip [data-cmd=sibling]').hidden = store.current === doc.root.id;
  for (const b of document.querySelectorAll('[data-cmd]')) b.disabled = !app.allows(byId.get(b.dataset.cmd));
  if (!tint.busy) for (const el of document.querySelectorAll('#swatches, #more .swatches')) el.replaceChildren(...(selection.length ? app.topicSwatches(store.node(store.current)) : []));
  $('#color-button').style.setProperty('--branch', view.colors?.get(store.current) ?? 'currentColor');
  $('#color-button').disabled = !selection.length;
  $('#title').textContent = doc.title;
  if (!library.visible) document.title = `${doc.title} · Rootling`;
}

// A right click on a topic, on the map or in the Outline, opens its menu where the pointer is.
function openContext(e, id) {
  if (!id || app.draft || app.picking) return;
  e.preventDefault();
  if (!store.selection.includes(id)) app.select(id, { reveal: false });
  const menu = $('#context');
  menu.showPopover();
  const { width, height } = menu.getBoundingClientRect();
  menu.style.left = `${Math.max(8, Math.min(innerWidth - width - 8, e.clientX))}px`;
  menu.style.top = `${Math.max(8, Math.min(innerHeight - height - 8, e.clientY))}px`;
}

$('#more').addEventListener('beforetoggle', (e) => { if (e.newState === 'open') e.target.style.left = `${$('#strip').getBoundingClientRect().left}px`; });
const tools = () => [...$('#strip').querySelectorAll('button:not(:disabled)')].filter((b) => b.offsetWidth);
$('#strip').addEventListener('keydown', (e) => {
  const list = tools();
  const at = list.indexOf(document.activeElement);
  const to = { ArrowRight: at + 1, ArrowLeft: at - 1 + list.length, Home: 0, End: list.length - 1 }[e.key];
  if (e.key === 'Escape') canvas.focus({ preventScroll: true });
  else if (to === undefined) return;
  else list[to % list.length].focus();
  e.preventDefault();
  e.stopPropagation();
});

function drawStyle() {
  if (tint.busy) return;
  const { doc } = store;
  const named = { named: true };
  const label = (text) => h('h3', {}, text);
  const bars = (colors) => `<em>${colors.slice(0, 4).map((c) => `<i style="background:${c}"></i>`).join('')}</em>`;
  const capital = (s) => s[0].toUpperCase() + s.slice(1);
  const change = (key, none) => (v) => { store.change((d) => { if (v === none) delete d[key]; else d[key] = v; }); };
  const own = doc.colors ?? storage.getPref('colors', null) ?? baseColors(doc);
  // The app's own look is offered in the map's Style menu and on the start screen.
  const look = () => [
    label('App colour'),
    h('div', { className: 'swatches' }, ACCENTS.map(([name, hex]) => swatch(name, hex, hex === app.accent, () => app.setAccent(hex))),
      well('Any app colour', app.accent, !ACCENTS.some(([, hex]) => hex === app.accent), (hex) => app.setAccent(hex))),
    label('Theme'),
    choices('Theme', [['light', 'Light', icon('sun')], ['dark', 'Dark', icon('moon')], [null, 'System', icon('screen')]], storage.getPref('theme', null), (v) => app.setTheme(v), named),
  ];
  $('#style').replaceChildren(
    label('Layout'),
    choices('Layout', [['map', 'Both sides', icon('map')], ['right', 'To the right', icon('right')], ['down', 'Top down', icon('down')]], doc.layout, (v) => app.setLayout(v), named),
    label('Lines'),
    choices('Lines', model.LINES.map((l) => [l, capital(l), icon(`line-${l}`)]), doc.line ?? 'curved', change('line', 'curved'), named),
    label('Spacing'),
    choices('Spacing', model.SPACINGS.map((s) => [s, capital(s)]), doc.spacing ?? 'normal', change('spacing', 'normal')),
    label('Branch colours'),
    choices('Colours', model.PALETTES.map((p) => [p, capital(p), bars(swatches(p, view.theme, own))]), doc.palette, (v) => app.setPalette(v), named),
    ...(doc.palette === 'custom' ? [h('div', { className: 'swatches mine' }, doc.colors.map((hex, i) => well(`Change colour ${i + 1}`, hex, true, (v, merge) => app.tintPalette(i, v, merge))))] : []),
    ...look(),
  );
  $('#look').replaceChildren(...look());
}
tint.done = () => {
  drawAll();
  if (library.visible) library.refresh();
};

const library = createLibrary({ app, view, toast });
app.library = library;
const drawInspector = createInspector({ app, store, view, host: $('#inspector') });
const outline = createOutline({ app, store, view, host: $('#outline'), phone });
canvas.addEventListener('contextmenu', (e) => openContext(e, e.target.closest('.topic')?.dataset.id));
outline.list.addEventListener('contextmenu', (e) => openContext(e, e.target.closest('.entry')?.dataset.id));

function drawAll() {
  drawStrip();
  drawStyle();
  outline.draw();
  drawInspector();
}

for (const group of GROUPS) {
  const section = document.createElement('section');
  section.append(Object.assign(document.createElement('h3'), { textContent: group }));
  for (const c of commands.filter((x) => x.group === group && x.keys)) {
    const row = document.createElement('div');
    row.append(c.label, caps(c.keys[0]));
    section.append(row);
  }
  $('#help-list').append(section);
}

let found = [];
let active = 0;
let shelf = [];
let mover = null;

/** How well a topic answers a search: 0 is best. Says which tag or note it was found by. */
function match(node, q) {
  const text = node.text.toLowerCase();
  const at = text.indexOf(q);
  if (at >= 0) return { rank: at === 0 ? 0 : /[\p{L}\p{N}]/u.test(text[at - 1]) ? 2 : 1 };
  const tag = node.tags?.find((t) => t.toLowerCase().includes(q.replace(/^#/, '')));
  if (tag) return { rank: 3, hint: `#${tag}` };
  return node.note?.toLowerCase().includes(q) ? { rank: 4, hint: 'In its note' } : null;
}
function marked(text, q) {
  const at = q ? text.toLowerCase().indexOf(q) : -1;
  return at < 0 ? [text] : [text.slice(0, at), h('mark', {}, text.slice(at, at + q.length)), text.slice(at + q.length)];
}
function drawFinder() {
  const q = $('#finder-input').value.trim().toLowerCase();
  const go = (id) => (mover ? app.drop(mover.ids, { parent: id }) : app.jump(id));
  const topics = q || mover ? [...store.index.values()].filter((e) => !mover?.inside.has(e.node.id))
    .map((e) => ({ e, hit: match(e.node, q) })).filter((x) => x.hit).sort((a, b) => a.hit.rank - b.hit.rank).slice(0, 30)
    .map(({ e, hit }) => ({ label: e.node.text || 'Image', hint: hit.hint ?? e.parent?.text ?? '', color: view.colors.get(e.node.id), run: () => go(e.node.id) })) : [];
  const actions = mover ? [] : commands.filter((c) => c.run && !c.hidden && c.id !== 'find' && app.allows(c) && c.label.toLowerCase().includes(q))
    .map((c) => ({ label: c.label, keys: c.keys?.[0], run: () => app.run(c.id) }));
  const maps = q && !mover ? shelf.filter((m) => m.id !== store.doc.id && m.title.toLowerCase().includes(q)).slice(0, 8)
    .map((m) => ({ label: m.title, hint: 'Map', run: () => app.openMap(m.id) })) : [];
  found = [...topics, ...maps, ...actions];
  active = 0;
  $('#finder-list').replaceChildren(...found.map((f, i) => {
    const li = Object.assign(document.createElement('li'), { id: `found-${i}`, role: 'option' });
    const label = Object.assign(document.createElement('span'), { className: 'label' });
    label.append(...marked(f.label, q));
    if (f.color) { li.classList.add('topic-hit'); li.style.setProperty('--branch', f.color); }
    li.append(label);
    if (f.hint) li.append(Object.assign(document.createElement('span'), { className: 'hint', textContent: f.hint }));
    if (f.keys) li.append(caps(f.keys));
    li.addEventListener('pointermove', () => point(i, false));
    li.addEventListener('click', () => choose(i));
    return li;
  }));
  if (!found.length) $('#finder-list').append(h('li', { className: 'none', role: 'presentation' }, 'No matches'));
  point(0);
}
function point(i, scroll = true) {
  active = Math.max(0, Math.min(found.length - 1, i));
  if (!found.length) { $('#finder-input').removeAttribute('aria-activedescendant'); return; }
  [...$('#finder-list').children].forEach((li, n) => li.setAttribute('aria-selected', n === active));
  $('#finder-input').setAttribute('aria-activedescendant', `found-${active}`);
  if (scroll) $('#finder-list').children[active]?.scrollIntoView({ block: 'nearest' });
}
function choose(i) {
  const hit = found[i];
  if (!hit) return;
  $('#finder').close();
  canvas.focus({ preventScroll: true });
  hit.run();
}
$('#finder-input').addEventListener('input', drawFinder);
$('#finder-input').addEventListener('keydown', (e) => {
  if (e.isComposing) return;
  const move = { ArrowDown: 1, ArrowUp: -1 }[e.key];
  if (move) { e.preventDefault(); point(active + move); }
  if (e.key === 'Enter') { e.preventDefault(); choose(active); }
});
for (const d of document.querySelectorAll('dialog')) {
  d.addEventListener('click', (e) => { if (e.target === d) d.close(); });
  d.addEventListener('close', () => { if (d.contains($('#toast'))) document.body.append($('#toast')); if (!view.editing) canvas.focus({ preventScroll: true }); });
}

$('#title').addEventListener('click', () => app.showMaps());
$('#go-home').addEventListener('click', () => app.goHome());
$('#details').addEventListener('toggle', (e) => {
  if (e.newState === 'closed') { app.saveDetails(); canvas.focus({ preventScroll: true }); }
});
$('#details').addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && !e.isComposing && (e.target.id === 'detail-link' || e.metaKey || e.ctrlKey)) { e.preventDefault(); $('#details').hidePopover(); }
});
$('#file').addEventListener('change', (e) => { app.openFiles([...e.target.files]); e.target.value = ''; });
$('#image-file').addEventListener('change', (e) => { app.placeImages([...e.target.files], undefined, app.swap); e.target.value = ''; });

// Keyboard ----------------------------------------------------------------------

const pointer = attachPointer({ canvas, view, store, app });

document.addEventListener('keydown', (e) => {
  // A held key moves faster than an animation, so positions jump instead.
  view.quick = e.repeat;
  // Already dealt with, for example Enter in the finder, which may have opened a topic for typing.
  if (e.defaultPrevented) return;
  if (app.draft) {
    if (e.isComposing || e.keyCode === 229) return;
    const combo = comboOf(e);
    if (combo === 'Enter') { e.preventDefault(); app.commitEdit(); }
    // Keep writing: the next topic opens as soon as this one has a name.
    else if (combo === 'Mod+Enter') {
      e.preventDefault();
      if (app.commitEdit() && store.current) app.run('sibling');
    } else if (combo === 'Escape') { e.preventDefault(); app.cancelEdit(); }
    else if (combo === 'Tab') {
      e.preventDefault();
      app.commitEdit();
      if (store.current) app.run('child');
    } else if (combo === 'Mod+S') { e.preventDefault(); app.run('save'); }
    return;
  }
  if (library.visible) {
    const combo = comboOf(e);
    // In a text field Alt types letters such as ñ.
    if (e.isComposing || (e.target.matches('input, textarea, select') && !/^(Mod|F\d)/.test(combo))) return;
    const c = byKey.get(combo);
    if (['new', 'open', 'help'].includes(c?.id) && !document.querySelector('dialog[open]')) { e.preventDefault(); c.run(app); }
    return;
  }
  if (e.target.closest?.('input, textarea, select, dialog, [popover]')) return;
  const combo = comboOf(e);
  const onCanvas = e.target === canvas || e.target === document.body || e.target === outline.list;
  if (combo === 'Escape') {
    if (pointer.cancel() || outline.cancel() || app.cancelConnect()) e.preventDefault();
    else if (onCanvas) app.select([]);
    return;
  }
  if (app.picking && combo === 'Enter') { e.preventDefault(); app.finishConnect(); return; }
  if (store.link && (combo === 'Enter' || combo === 'F2' || combo === 'Space')) { e.preventDefault(); app.editLabel(store.link); return; }
  const c = byKey.get(combo);
  // With nothing selected, Tab leaves the canvas like any other control.
  if (c && (onCanvas || combo.startsWith('Mod')) && (combo !== 'Tab' || store.selection.length)) {
    e.preventDefault();
    app.run(c.id);
    return;
  }
  if (onCanvas && types(e) && store.current && !app.picking) app.beginEdit(store.current, { clear: true });
});

canvas.addEventListener('input', () => view.render({ animate: false }));
canvas.addEventListener('focusout', (e) => { if (app.draft && e.target === app.draft.text) app.commitEdit(); });
canvas.addEventListener('scroll', () => { canvas.scrollTop = 0; canvas.scrollLeft = 0; });

// Clipboard and dropped files ---------------------------------------------------

const free = () => !app.draft && !library.visible && !document.querySelector('dialog[open]') && [canvas, document.body, outline.list].includes(document.activeElement);

for (const kind of ['copy', 'cut']) {
  document.addEventListener(kind, (e) => {
    if (!free() || !store.selection.length) return;
    const nodes = model.topmost(store.doc, store.selection).map((id) => store.node(id));
    e.preventDefault();
    e.clipboardData.setData('text/plain', nodes.length === 1 && !nodes[0].children.length ? nodes[0].text : toOutline(nodes));
    const { links } = store.doc;
    e.clipboardData.setData(CLIP, JSON.stringify({ nodes, links }));
    if (kind === 'cut') app.remove();
  });
}

function addForest(nodes, parent, links = []) {
  const ids = store.change((doc) => {
    const home = model.indexDoc(doc).get(parent)?.node;
    if (home) delete home.folded;
    doc.links.push(...links);
    return nodes.map((n) => model.insert(doc, n, { parent }));
  });
  app.select(ids);
}

/** Topics in pasted or dropped text, or none when there is more than a map can hold. */
function outlineOf(text) {
  try { return parseOutline(text); } catch (error) { toast(error.message); return []; }
}

document.addEventListener('paste', (e) => {
  if (!free()) return;
  if (e.clipboardData.files.length) { e.preventDefault(); app.openFiles([...e.clipboardData.files]); return; }
  let [nodes, links] = [[], []];
  try {
    const clip = JSON.parse(e.clipboardData.getData(CLIP) || 'null');
    // Checked like any file, two levels down, where topics carry no side of their own.
    const safe = clip && model.normalize({ root: { children: [{ children: clip.nodes }] }, links: clip.links });
    if (safe) ({ nodes, links } = model.copyTopics(safe.root.children[0].children, safe.links));
    for (const n of nodes) delete n.side;
  } catch { /* Not ours, read it as text. */ }
  if (!nodes.length) nodes = outlineOf(e.clipboardData.getData('text/plain'));
  if (!nodes.length) return;
  e.preventDefault();
  addForest(nodes, store.current ?? store.doc.root.id, links);
});

const carriesPicture = (data) => [...data.items].some((i) => i.type.startsWith('image/')) || (!data.items.length && data.types.includes('Files'));

/** A picture dragged over from another web page. */
function droppedPicture(html, link) {
  const src = new DOMParser().parseFromString(html, 'text/html').querySelector('img')?.src || link;
  return src ? pictureFrom(src) : null;
}

/** A picture behind a link. Another site has to allow this one to read it. */
async function pictureFrom(src) {
  if (src.startsWith('data:')) return fromDataUrl(src);
  try {
    const blob = await (await fetch(src, { credentials: 'omit', referrerPolicy: 'no-referrer' })).blob();
    return await sniff(blob) ? blob : null;
  } catch {
    return null;
  }
}

addEventListener('dragover', (e) => {
  e.preventDefault();
  if (library.visible || !canvas.contains(e.target)) { view.showDrop(null); return; }
  // Show the landing spot for anything that will become a topic or a picture.
  if (carriesPicture(e.dataTransfer)) view.showDrop(app.dropAt(e.clientX, e.clientY));
});
addEventListener('dragleave', (e) => { if (!e.relatedTarget) view.showDrop(null); });
addEventListener('drop', async (e) => {
  e.preventDefault();
  view.showDrop(null);
  const { dataTransfer: data } = e;
  if (data.types.includes('application/x-rootling-map')) return;
  const [files, text, html, link] = [[...data.files], data.getData('text/plain'), data.getData('text/html'), data.getData('text/uri-list')];
  if (files.length) { app.openFiles(files, library.visible ? undefined : app.dropAt(e.clientX, e.clientY)); return; }
  if (library.visible) return;
  const spot = app.dropAt(e.clientX, e.clientY);
  if (/<img\s/i.test(html) || /\.(png|jpe?g|gif|webp|avif|svg)(\?|$)/i.test(link)) {
    const blob = await droppedPicture(html, link);
    if (blob) app.placeImages([blob], spot);
    else toast('That site does not share its pictures. Save the image, then drop the file here.');
    return;
  }
  const nodes = outlineOf(text);
  if (!nodes.length) return;
  if (spot.onto) addForest(nodes, spot.parent);
  else app.select(store.change((doc) => nodes.map((n, i) => (spot.parent ? model.insert(doc, n, { ...spot, after: i ? nodes[i - 1].id : spot.after }) : model.addFloating(doc, spot.x, spot.y + i * 60, n)))));
});

// Start -------------------------------------------------------------------------

// On a phone the Advanced panel covers the bottom of the map.
view.covered = () => (phone.matches ? $('#inspector').offsetHeight : 0);
view.onCamera = (cam) => { $('#zoom').textContent = `${Math.round(cam.k * 100)}%`; };
/** A topic hidden in a folded branch stands in for that branch. */
function visible(id) {
  let at = id;
  while (at && !view.layout.boxes.has(at)) at = store.index.get(at)?.parent?.id;
  return at;
}
store.subscribe((event) => {
  if (event.loaded) {
    pointer.cancel();
    outline.cancel();
    app.folds = null;
    return;
  }
  if (event.changed) {
    // A drag aims at places in the map as it was before this change.
    pointer.cancel();
    outline.cancel();
    view.render();
    const { boxes } = view.layout;
    if (store.selection.some((id) => !boxes.has(id))) store.select(store.selection.map(visible));
    if (app.focus || app.filter) app.applyDim();
    if (event.dirty) save();
    drawStyle();
  } else view.paintSelection();
  drawStrip();
  outline.draw();
  drawInspector();
});

// AI agents -----------------------------------------------------------------------

// When the person last typed. An agent waits for a thought to be finished.
let typed = 0;
document.addEventListener('input', () => { typed = performance.now(); }, true);

async function quiet(signal) {
  const pause = () => performance.now() - typed < (document.hasFocus() ? 5000 : 1000);
  const busy = () => pointer.busy || ((view.editing || $('#details').matches(':popover-open') || document.querySelector('.label-input, .rename')) && pause());
  for (const end = performance.now() + 15000; busy();) {
    if (performance.now() > end) throw new Error('The person is changing the map right now. Try again in a moment.');
    await new Promise((done) => { setTimeout(done, 100); });
    signal?.throwIfAborted();
  }
  app.commitEdit();
  app.closeDetails();
}

let started;
const agent = {
  ready: new Promise((done) => { started = done; }),
  open: () => (app.opened ? store.doc : null),
  selected: () => (library.visible ? [] : store.selection),
  maps: storage.listMaps,
  projects: storage.listProjects,
  load: storage.loadMap,

  async show(id, topic) {
    await quiet();
    await app.openMap(id);
    if (!app.opened || store.doc.id !== id) throw new Error('The map on the screen has changes that this browser could not store, so it stays open. The person has to decide about them.');
    if (topic) app.jump(topic);
  },

  async create(doc, name) {
    await quiet();
    await app.createMap(doc, name && await projectCalled(name), { named: true });
    if (store.doc !== doc) throw new Error('The map on the screen has changes that this browser could not store, so it stays open. The person has to decide about them.');
    await stored();
  },

  async change(mutate, message, signal) {
    await quiet(signal);
    if (!app.opened) throw new Error('No map is open. Use open_map or create_map first.');
    if (library.visible) app.backToMap();
    const before = edits;
    const at = store.change(mutate);
    const shown = at && visible(at);
    if (shown) view.reveal(shown);
    if (edits > before) toast(message(), 'Undo', () => app.run('undo'));
    await stored();
    return store.doc;
  },

  async file(id, name) {
    await storage.patchMap(id, { project: name && await projectCalled(name) });
    if (library.visible) library.refresh();
  },

  async picture(source) {
    const blob = await pictureFrom(source);
    return blob ? addImage(blob) : null;
  },
};

async function stored() {
  if (!await flush()) throw new Error('The change is on the screen, but this browser could not store it. Tell the person to download the map.');
}

/** The id of the project with this name, which is made when there is none. */
async function projectCalled(name) {
  const known = (await storage.listProjects()).find((p) => p.name.toLowerCase() === name.toLowerCase());
  if (known) return known.id;
  const id = model.uid();
  await storage.saveProject({ id, name, created: Date.now() });
  return id;
}

offerTools(createTools(agent));

// Starting up ---------------------------------------------------------------------

setupTips();
try {
  await storage.recover();
  setTimeout(() => storage.sweepImages(model.imageIds).catch(() => {}), 5000);
} catch {
  toast('This browser is blocking storage, so maps cannot be saved here. Download them to keep your work.');
}

applyTheme(storage.getPref('theme', null));
// On a phone a panel would cover the map, so it only opens when asked.
if (!phone.matches) {
  if (storage.getPref('outline', false)) app.toggleOutline(true);
  if (storage.getPref('advanced', false)) app.toggleAdvanced(true);
}

/** The open map is in the address, so reload, Back and bookmarks return to it. */
function address(id) {
  const url = `${location.pathname}${location.search}${id ? `#${id}` : ''}`;
  if (url !== `${location.pathname}${location.search}${location.hash}`) history.pushState(null, '', url);
}
async function route() {
  const id = location.hash.slice(1);
  if (id) await app.openMap(id);
  else await library.open('start');
}
addEventListener('popstate', () => { app.commitEdit(); route(); });
await route();
document.body.classList.remove('booting');
view.fit(false);
new ResizeObserver(() => view.resized()).observe(canvas);
started();
