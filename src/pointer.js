// Mouse, pen and touch: select, drag topics, bend relationship lines, pan, zoom and marquee.
import { findDrop } from './spatial.js';
import { topmost, walk } from './model.js';

const SLOP = 5;
const EDGE = 44;

export function attachPointer({ canvas, view, store, app }) {
  const touches = new Map();
  let act = null;
  let pinch = null;

  const topicAt = (target) => target.closest?.('.topic')?.dataset.id;

  canvas.addEventListener('pointerdown', (e) => {
    if (e.pointerType === 'touch') {
      touches.set(e.pointerId, e);
      if (touches.size === 2) {
        cancel();
        pinch = spread();
        return;
      }
    }
    if (act || e.button > 1) return;
    const id = topicAt(e.target);
    if (view.editing && id === view.editing) return;
    if (e.target.closest('a, button')) return;
    const grip = e.target.closest('.grip');
    const onPicture = Boolean(e.target.closest('.pic'));
    app.commitEdit();
    canvas.focus({ preventScroll: true });
    const start = { x: e.clientX, y: e.clientY, id: e.pointerId };
    const line = e.target.closest?.('[data-link]')?.dataset.link;
    const many = e.shiftKey || e.metaKey || e.ctrlKey;

    if (e.button === 1) act = { kind: 'pan', start };
    else if (id && app.picking) app.finishConnect(id);
    else if (id) {
      const had = store.selection.includes(id);
      if (e.shiftKey && app.selectRange(id)) { /* The whole run of siblings is selected now. */ } else if (many) app.select(had ? store.selection.filter((s) => s !== id) : [...store.selection, id]);
      else if (!had) app.select(id);
      act = grip ? { kind: 'resize', start, id } : { kind: 'press', start, id, onPicture, collapse: had && !many };
    } else if (line) {
      app.select([], { link: line });
      act = { kind: 'bend', start, line };
    } else if (e.shiftKey) act = { kind: 'marquee', start, base: [...store.selection] };
    else act = { kind: 'pan', start, clear: true };
  });
  canvas.addEventListener('mousedown', (e) => { if (e.button === 1) e.preventDefault(); });

  canvas.addEventListener('pointermove', (e) => {
    if (touches.has(e.pointerId)) touches.set(e.pointerId, e);
    if (pinch && touches.size === 2) {
      const now = spread();
      view.panBy(now.x - pinch.x, now.y - pinch.y);
      view.zoomAt(now.d / pinch.d, now.x, now.y);
      pinch = now;
      return;
    }
    if (!act || e.pointerId !== act.start.id) return;
    // The button was let go where this page could not see it.
    if (e.pointerType === 'mouse' && !e.buttons) { cancel(); return; }
    const far = Math.hypot(e.clientX - act.start.x, e.clientY - act.start.y) > SLOP;
    if (!act.moved && !far) return;
    if (!act.moved) begin(e);
    act.last = { x: e.clientX, y: e.clientY, copy: e.altKey };
    update(e);
  });

  function begin(e) {
    act.moved = true;
    // Captured only now, so that plain clicks and double-clicks still reach the topic.
    try { canvas.setPointerCapture(e.pointerId); } catch { /* Already released. */ }
    act.prev = { x: act.start.x, y: act.start.y };
    if (act.kind === 'press') {
      const { doc } = store;
      const ids = topmost(doc, store.selection).filter((id) => id !== doc.root.id);
      // A picture that shares its topic with text can be dragged off on its own.
      if (act.onPicture && store.selection.length === 1 && (store.node(act.id).text || act.id === doc.root.id)) liftPicture();
      else if (act.id === doc.root.id || !ids.length) act.kind = 'pan';
      else startDrag(ids);
    }
    if (act.kind === 'pan') canvas.classList.add('panning');
    if (act.kind === 'marquee') {
      act.box = document.createElement('div');
      act.box.className = 'marquee';
      canvas.append(act.box);
    }
    if (act.kind === 'resize') act.before = { ...store.node(act.id).image };
    if (act.kind === 'bend') {
      const link = store.doc.links.find((l) => l.id === act.line);
      act.link = link;
      act.before = link.bend;
    }
  }

  function liftPicture() {
    act.kind = 'picture';
    const pic = view.els.get(act.id).querySelector('.pic');
    const r = pic.getBoundingClientRect();
    act.grab = { x: (act.start.x - r.left) / view.cam.k, y: (act.start.y - r.top) / view.cam.k };
    act.ghost = pic.cloneNode(true);
    act.ghost.classList.add('ghost');
    view.topics.append(act.ghost);
    pic.classList.add('lifted');
    canvas.classList.add('dragging');
    act.timer = setInterval(autopan, 16);
  }

  function startDrag(ids) {
    act.kind = 'drag';
    act.ids = ids;
    act.excluded = new Set();
    for (const id of ids) walk(store.node(id), (n) => act.excluded.add(n.id));
    act.handle = ids.includes(act.id) ? act.id : ids[0];
    const box = view.layout.boxes.get(act.handle);
    const grab = view.toWorld(act.start.x, act.start.y);
    act.grab = { x: grab.x - box.x, y: grab.y - box.y };
    act.ghost = view.els.get(act.handle).cloneNode(true);
    act.ghost.removeAttribute('id');
    act.ghost.classList.add('ghost');
    act.ghost.setAttribute('aria-hidden', 'true');
    if (ids.length > 1) act.ghost.dataset.count = ids.length;
    view.topics.append(act.ghost);
    canvas.classList.add('dragging');
    fade();
    act.timer = setInterval(autopan, 16);
  }

  function fade() {
    const on = act?.kind === 'drag' && !act.last?.copy;
    for (const [id, el] of view.els) el.classList.toggle('lifted', on && act.excluded.has(id));
    for (const [id, p] of view.paths) p.classList.toggle('lifted', on && act.excluded.has(id));
  }

  function update() {
    const { last } = act;
    if (act.kind === 'pan') {
      view.panBy(last.x - act.prev.x, last.y - act.prev.y);
      act.prev = last;
    } else if (act.kind === 'picture') {
      const p = view.toWorld(last.x, last.y);
      act.ghost.style.transform = `translate(${p.x - act.grab.x}px, ${p.y - act.grab.y}px) rotate(1.5deg)`;
      act.drop = app.dropAt(last.x, last.y);
      view.showDrop(act.drop);
    } else if (act.kind === 'resize') {
      const box = view.layout.boxes.get(act.id);
      const centred = box.side === 0 || box.axis === 'y';
      const grow = ((last.x - act.start.x) / view.cam.k) * (centred ? 2 : box.side);
      const w = Math.round(Math.max(32, Math.min(900, act.before.w + grow)));
      act.size = { ...act.before, w, h: Math.max(16, Math.round((w * act.before.h) / act.before.w)) };
      store.node(act.id).image = act.size;
      view.render({ animate: false });
    } else if (act.kind === 'drag') {
      const p = view.toWorld(last.x, last.y);
      act.ghost.style.transform = `translate(${p.x - act.grab.x}px, ${p.y - act.grab.y}px) rotate(1.5deg)`;
      act.ghost.classList.toggle('copying', last.copy);
      act.drop = findDrop(view.layout.boxes, p, {
        excluded: last.copy ? new Set() : act.excluded,
        folded: (id) => Boolean(store.node(id)?.folded),
        split: store.doc.layout === 'map',
      });
      view.showDrop(act.drop);
      fade();
    } else if (act.kind === 'marquee') {
      const r = canvas.getBoundingClientRect();
      const [x0, x1] = [act.start.x, last.x].sort((a, b) => a - b);
      const [y0, y1] = [act.start.y, last.y].sort((a, b) => a - b);
      Object.assign(act.box.style, { left: `${x0 - r.left}px`, top: `${y0 - r.top}px`, width: `${x1 - x0}px`, height: `${y1 - y0}px` });
      const [a, b] = [view.toWorld(x0, y0), view.toWorld(x1, y1)];
      const hit = [...view.layout.boxes.values()].filter((t) => t.x < b.x && t.x + t.w > a.x && t.y < b.y && t.y + t.h > a.y);
      app.select([...act.base, ...hit.map((t) => t.id)], { reveal: false });
    } else if (act.kind === 'bend') {
      const [a, b] = [view.drawn(act.link.from), view.drawn(act.link.to)];
      const p = view.toWorld(last.x, last.y);
      act.bend = {
        x: Math.round(p.x - (a.x + a.w / 2 + b.x + b.w / 2) / 2),
        y: Math.round(p.y - (a.y + a.h / 2 + b.y + b.h / 2) / 2),
      };
      act.link.bend = act.bend;
      view.redraw();
    }
  }

  /** Keep panning while a dragged topic is held against the edge. */
  function autopan() {
    if (!act?.last) return;
    const r = canvas.getBoundingClientRect();
    const push = (v, lo, hi) => (v < lo + EDGE ? (lo + EDGE - v) / 4 : v > hi - EDGE ? (hi - EDGE - v) / 4 : 0);
    const [dx, dy] = [push(act.last.x, r.left, r.right), push(act.last.y, r.top, r.bottom)].map((v) => Math.max(-14, Math.min(14, v)));
    if (!dx && !dy) return;
    view.panBy(dx, dy);
    update();
  }

  // On the window, because a short press can end just outside the canvas.
  addEventListener('pointerup', (e) => {
    touches.delete(e.pointerId);
    if (touches.size < 2) pinch = null;
    if (!act || e.pointerId !== act.start.id) return;
    const done = act;
    finish();
    if (done.kind === 'drag') {
      const { drop, ids, last, ghost, handle, grab } = done;
      // Let the topic fly to its new place from under the pointer.
      const p = view.toWorld(last.x, last.y);
      if (!last.copy) view.pos.set(handle, { x: p.x - grab.x, y: p.y - grab.y });
      ghost.remove();
      const box = view.layout.boxes.get(handle);
      const spot = drop.parent ? drop : { x: p.x - grab.x + box.w / 2, y: p.y - grab.y + box.h / 2 };
      app.drop(ids, spot, last.copy);
    } else if (done.kind === 'picture') {
      done.ghost.remove();
      app.dropPicture(done.id, done.drop);
    } else if (done.kind === 'resize' && done.moved) {
      store.node(done.id).image = done.before;
      app.edit([done.id], (n) => { n.image = done.size; });
    } else if (done.kind === 'bend' && done.moved) {
      if (done.before) done.link.bend = done.before;
      else delete done.link.bend;
      store.change((doc) => { doc.links.find((l) => l.id === done.line).bend = done.bend; });
    } else if (!done.moved && done.collapse) app.select(done.id);
    else if (!done.moved && done.clear) {
      app.cancelConnect();
      app.select([]);
    }
  });

  addEventListener('pointercancel', (e) => {
    touches.delete(e.pointerId);
    pinch = null;
    cancel();
  });
  addEventListener('blur', () => cancel());

  function finish() {
    clearInterval(act?.timer);
    act?.box?.remove();
    for (const el of view.topics.querySelectorAll('.pic.lifted')) el.classList.remove('lifted');
    act = null;
    canvas.classList.remove('dragging', 'panning');
    view.showDrop(null);
    fade();
    // Another tab may have saved while the pointer was down.
    setTimeout(app.catchUp);
  }

  /** Put everything back as it was. Returns true when there was something to cancel. */
  function cancel() {
    if (!act) return false;
    const was = act;
    was.ghost?.remove();
    if (was.kind === 'resize' && was.moved) {
      const node = store.node(was.id);
      if (node) node.image = was.before;
      view.render({ animate: false });
      app.save();
    }
    if (was.kind === 'bend' && was.moved) {
      if (was.before) was.link.bend = was.before;
      else delete was.link.bend;
      view.redraw();
      app.save();
    }
    finish();
    return was.moved === true;
  }

  function spread() {
    const [a, b] = [...touches.values()];
    return { x: (a.clientX + b.clientX) / 2, y: (a.clientY + b.clientY) / 2, d: Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY) || 1 };
  }

  canvas.addEventListener('click', (e) => {
    const id = topicAt(e.target);
    if (e.target.closest('.knob')) app.toggleFold([id]);
    else if (e.target.closest('.check')) app.tick(id);
    else if (e.target.closest('.unpic')) app.removeImage(id);
    else if (e.target.closest('.noted')) { app.select(id); app.run('details'); }
  });

  canvas.addEventListener('dblclick', (e) => {
    if (e.target.closest('a, button')) return;
    const id = topicAt(e.target);
    const line = e.target.closest('[data-link]')?.dataset.link;
    if (id && id !== view.editing) app.beginEdit(id);
    else if (line) app.editLabel(line);
    else if (!id) {
      const p = view.toWorld(e.clientX, e.clientY);
      app.addFloating(p.x, p.y);
    }
  });

  canvas.addEventListener('wheel', (e) => {
    e.preventDefault();
    const unit = e.deltaMode === 1 ? 16 : 1;
    if (e.ctrlKey || e.metaKey) view.zoomAt(Math.exp(-Math.max(-60, Math.min(60, e.deltaY * unit)) * 0.01), e.clientX, e.clientY);
    else if (e.shiftKey && !e.deltaX) view.panBy(-e.deltaY * unit, 0);
    else view.panBy(-e.deltaX * unit, -e.deltaY * unit);
  }, { passive: false });

  // Trackpad pinch in Safari.
  let scale = 1;
  canvas.addEventListener('gesturestart', (e) => { e.preventDefault(); scale = 1; });
  canvas.addEventListener('gesturechange', (e) => {
    e.preventDefault();
    if (touches.size) return;
    view.zoomAt(e.scale / scale, e.clientX, e.clientY);
    scale = e.scale;
  });

  return { cancel, get busy() { return act !== null; } };
}
