// The Outline: the map as an indented list. It shows and changes the same topics as the canvas, with the same keys.
// Rows are kept from one draw to the next, so a change touches only the rows it changed.
import * as model from './model.js';
import { h } from './dom.js';
import { icon } from './icons.js';

/** How far a level is indented, in px. The same number is in styles.css. */
const STEP = 16;

export function createOutline({ app, store, view, host, phone }) {
  const list = h('div', { className: 'rows', role: 'tree', tabIndex: 0 });
  list.setAttribute('aria-label', 'Outline');
  list.setAttribute('aria-multiselectable', 'true');
  const mark = h('i', { className: 'dropline', hidden: true });
  host.append(h('button', { type: 'button', className: 'shut', innerHTML: icon('close'), onclick: () => app.toggleOutline(false) }), list, mark);
  host.firstChild.setAttribute('aria-label', 'Close');

  const rows = new Map();
  let order = [];
  let lit = new Set();
  let last = null;
  let drag = null;
  // A press that was already dealt with, so the click that follows it is not a tap.
  let pressed = false;

  function rowFor(id) {
    let row = rows.get(id);
    if (!row) {
      row = h('div', { className: 'entry', id: `o-${id}`, role: 'treeitem', data: { id } },
        h('button', { type: 'button', className: 'twist', tabIndex: -1 }), h('span', { className: 'words' }), h('small'));
      row.setAttribute('aria-selected', 'false');
      rows.set(id, row);
    }
    return row;
  }

  function paint(node, depth) {
    const row = rowFor(node.id);
    let inside = 0;
    if (node.folded) model.walk(node, () => { inside += 1; });
    const color = view.colors.get(node.id);
    const look = [node.text, depth, color, node.children.length > 0, inside, node.task === 'done', Boolean(node.image)].join('\u0001');
    if (row.look === look) return;
    row.look = look;
    row.style.setProperty('--depth', depth);
    row.style.setProperty('--branch', color);
    row.className = ['entry', depth === 0 && 'top', node.task === 'done' && 'done', ...['editing', 'lifted'].filter((c) => row.classList.contains(c))].filter(Boolean).join(' ');
    row.setAttribute('aria-level', depth + 1);
    if (node.children.length) row.setAttribute('aria-expanded', String(!node.folded));
    else row.removeAttribute('aria-expanded');
    const [twist, words, count] = row.children;
    twist.disabled = !node.children.length;
    twist.setAttribute('aria-label', node.folded ? 'Unfold' : 'Fold');
    words.dataset.empty = node.image ? 'Picture' : '…';
    if (!words.isContentEditable && words.textContent !== node.text) words.textContent = node.text;
    count.textContent = inside ? inside - 1 : '';
  }

  function draw() {
    if (host.hidden) return;
    const seen = [];
    const visit = (node, depth) => {
      seen.push(node.id);
      paint(node, depth);
      if (!node.folded) for (const c of node.children) visit(c, depth + 1);
    };
    for (const tree of model.treesOf(store.doc)) visit(tree, 0);
    const live = new Set(seen);
    for (const [id, row] of rows) if (!live.has(id)) { row.remove(); rows.delete(id); }
    // Only rows that are out of place are moved.
    let at = list.firstChild;
    for (const id of seen) {
      const row = rows.get(id);
      if (row === at) at = at.nextSibling;
      else list.insertBefore(row, at);
    }
    order = seen;
    const picked = new Set(store.selection);
    for (const id of new Set([...lit, ...picked])) rows.get(id)?.setAttribute('aria-selected', String(picked.has(id)));
    lit = picked;
    const { current } = store;
    if (current && rows.has(current)) list.setAttribute('aria-activedescendant', `o-${current}`);
    else list.removeAttribute('aria-activedescendant');
    if (current !== last) rows.get(current)?.scrollIntoView({ block: 'nearest' });
    last = current;
  }

  // Keyboard ------------------------------------------------------------------

  /** Up and down walk the rows. Left folds or goes to the parent, right unfolds or goes inside. */
  function go(dir, extend) {
    const id = order.includes(store.current) ? store.current : order[0];
    const { node, parent } = store.index.get(id);
    let to;
    if (dir === 'up' || dir === 'down') to = order[order.indexOf(id) + (dir === 'up' ? -1 : 1)];
    else if (dir === 'left' && node.children.length && !node.folded) { app.toggleFold([id]); return; }
    else if (dir === 'left') to = parent?.id;
    else if (node.folded) { app.toggleFold([id]); return; }
    else to = node.children[0]?.id;
    if (!to) return;
    if (!extend) app.select(to);
    else if (store.selection.at(-2) === to) app.select(store.selection.slice(0, -1));
    else app.select([...store.selection.filter((s) => s !== to), to]);
  }

  /** Up and down change the order. Right puts a topic inside the one above it, left takes it out again. */
  function carry(dir) {
    const ids = [...store.selection];
    store.change((doc) => {
      const first = model.indexDoc(doc).get(model.topmost(doc, ids)[0]);
      if (dir === 'right') model.indent(doc, ids, { lanes: false });
      else if (dir === 'left') { if (first?.parent !== doc.root) model.outdent(doc, ids); }
      else model.shift(doc, ids, dir === 'up' ? -1 : 1, { lanes: false });
    });
  }

  // Pointer -------------------------------------------------------------------

  const idAt = (target) => target.closest?.('.entry')?.dataset.id;

  function settle() {
    if (!drag) return;
    for (const id of drag.ids ?? []) rows.get(id)?.classList.remove('lifted');
    if (drag.moved) try { list.releasePointerCapture(drag.pointer); } catch { /* It was let go already. */ }
    mark.hidden = true;
    drag = null;
  }

  /** Where a drop at this point would put the dragged topics: the gap between two rows, as deep as the pointer is far right. */
  function aim(e) {
    const box = host.getBoundingClientRect();
    if (e.clientY < box.top + 28) host.scrollTop -= 14;
    else if (e.clientY > box.bottom - 28) host.scrollTop += 14;
    const side = list.getBoundingClientRect();
    const hit = document.elementFromPoint(side.left + side.width / 2, Math.max(box.top + 1, Math.min(box.bottom - 1, e.clientY)))?.closest('.entry');
    let i = hit ? order.indexOf(hit.dataset.id) : e.clientY < side.top ? 0 : order.length - 1;
    // The upper half of a row is the gap after the row above it.
    if (hit && i > 0 && e.clientY < hit.getBoundingClientRect().top + hit.offsetHeight / 2) i -= 1;
    const above = store.index.get(order[i]);
    const below = store.index.get(order[i + 1]);
    const most = above.depth + 1;
    const depth = Math.min(most, Math.max(1, below?.depth ?? 1, Math.round((e.clientX - side.left - 26) / STEP)));
    let target;
    if (depth === most) target = { parent: above.node.id, before: above.node.children[0]?.id };
    else {
      let peer = above;
      while (peer.depth > depth) peer = store.index.get(peer.parent.id);
      target = { parent: peer.parent.id, after: peer.node.id, side: peer.node.side };
    }
    const moving = new Set(drag.ids);
    let held = moving.has(target.after) || moving.has(target.before);
    for (let p = store.index.get(target.parent); p && !held; p = p.parent && store.index.get(p.parent.id)) held = moving.has(p.node.id);
    drag.target = held ? null : target;
    mark.hidden = held;
    if (held) return;
    const edge = rows.get(order[i]).getBoundingClientRect();
    mark.style.top = `${edge.bottom - box.top + host.scrollTop - 1}px`;
    mark.style.left = `${side.left - box.left + 6 + depth * STEP}px`;
  }

  list.addEventListener('pointerdown', (e) => {
    pressed = false;
    const id = idAt(e.target);
    if (drag || e.button || e.pointerType === 'touch' || !id || e.target.closest('.twist, [contenteditable]')) return;
    pressed = true;
    app.commitEdit();
    const had = store.selection.includes(id);
    const many = e.metaKey || e.ctrlKey;
    const [a, b] = [order.indexOf(store.selection[0]), order.indexOf(id)];
    if (e.shiftKey && a >= 0 && a !== b) app.select([order[a], ...order.slice(Math.min(a, b) + 1, Math.max(a, b)), id]);
    else if (many) app.select(had ? store.selection.filter((s) => s !== id) : [...store.selection, id]);
    else if (!had) app.select(id);
    drag = { id, x: e.clientX, y: e.clientY, pointer: e.pointerId, collapse: had && !many && !e.shiftKey };
  });
  list.addEventListener('pointermove', (e) => {
    if (!drag || e.pointerId !== drag.pointer) return;
    if (!drag.moved) {
      if (Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < 5) return;
      const ids = model.topmost(store.doc, store.selection).filter((id) => id !== store.doc.root.id);
      if (!ids.length) { settle(); return; }
      Object.assign(drag, { ids, moved: true });
      try { list.setPointerCapture(e.pointerId); } catch { /* The pointer is gone already. */ }
      for (const id of ids) rows.get(id)?.classList.add('lifted');
    }
    aim(e);
  });
  const finish = (e, drop) => {
    if (!drag || e.pointerId !== drag.pointer) return;
    const { moved, target, ids, collapse, id } = drag;
    settle();
    if (!drop) return;
    if (!moved) { if (collapse) app.select(id); } else if (target) app.drop(ids, target);
  };
  list.addEventListener('pointerup', (e) => finish(e, true));
  list.addEventListener('pointercancel', (e) => finish(e, false));
  list.addEventListener('lostpointercapture', (e) => finish(e, false));

  list.addEventListener('click', (e) => {
    const id = idAt(e.target);
    const handled = pressed;
    pressed = false;
    if (!id || e.target.closest('[contenteditable]')) return;
    if (e.target.closest('.twist')) {
      app.commitEdit();
      app.toggleFold([id]);
      list.focus({ preventScroll: true });
    } else if (phone.matches) {
      // On a phone the Outline covers the map, so a tap goes to the topic.
      app.jump(id);
      app.toggleOutline(false);
    } else if (!handled) {
      app.commitEdit();
      app.select(id);
      list.focus({ preventScroll: true });
    }
  });
  list.addEventListener('dblclick', (e) => {
    const id = idAt(e.target);
    if (id && !phone.matches && !e.target.closest('.twist, [contenteditable]')) app.beginEdit(id);
  });

  // Typing ----------------------------------------------------------------------

  // The map shows the words while they are typed here.
  list.addEventListener('input', (e) => {
    const { draft } = app;
    if (!draft || e.target !== draft.text) return;
    const twin = view.els.get(draft.id)?.querySelector('.text');
    if (twin) twin.textContent = draft.text.innerText.replace(/\n$/, '');
    view.render({ animate: false });
  });
  list.addEventListener('focusout', (e) => { if (app.draft && e.target === app.draft.text) app.commitEdit(); });

  return {
    list,
    draw,
    go,
    carry,
    /** True while the keys belong to the Outline. */
    get focused() { return !host.hidden && list.contains(document.activeElement); },
    /** The words of a row, to type into. */
    field(id) { return host.hidden ? null : rows.get(id)?.children[1] ?? null; },
    /** Stop a drag. True when there was one. */
    cancel() {
      const moved = Boolean(drag?.moved);
      settle();
      return moved;
    },
  };
}
