// Advanced mode: everything a topic and a map can do, in one side panel.
import { choices, h, tint } from './dom.js';
import { icon } from './icons.js';
import { allTags, cleanTag, LINES, SHAPES, SIZES, SPACINGS, walkDoc } from './model.js';

const capital = (s) => s[0].toUpperCase() + s.slice(1);

export function createInspector({ app, store, view, host }) {
  const row = (label, control) => h('div', { className: 'field' }, h('span', {}, label), control);
  const set = (mutate) => app.edit(store.selection, mutate);
  const toggle = (key, label, html) => {
    const on = store.node(store.current)[key] === true;
    return h('button', {
      type: 'button', ariaLabel: label, ariaPressed: String(on), innerHTML: html ?? label, data: { key, ...(html ? { tip: label } : {}) },
      onclick: () => set((n) => { if (on) delete n[key]; else n[key] = true; }),
    });
  };
  const assign = (key, none) => (value) => set((n) => { if (value === none) delete n[key]; else n[key] = value; });

  function topic() {
    const node = store.node(store.current);
    const colors = h('div', { className: 'swatches' }, app.topicSwatches(node));
    const tags = h('div', { className: 'tags' }, (node.tags ?? []).map((t) => h('button', {
      type: 'button', data: { tip: 'Remove tag' }, onclick: () => set((n) => { n.tags = n.tags?.filter((x) => x !== t); if (!n.tags?.length) delete n.tags; }),
    }, t, ' ×')));
    const known = h('datalist', { id: 'known-tags' }, allTags(store.doc).map((t) => h('option', { value: t })));
    const add = h('input', { type: 'text', placeholder: 'Add tag', ariaLabel: 'Add tag', autocomplete: 'off', data: { key: 'tag' } });
    add.setAttribute('list', 'known-tags');
    add.addEventListener('keydown', (e) => {
      const tag = cleanTag(add.value);
      if (e.key !== 'Enter' || e.isComposing || !tag) return;
      e.preventDefault();
      add.value = '';
      set((n) => { n.tags = [...new Set([...(n.tags ?? []), tag])]; });
    });
    const due = h('input', { type: 'date', value: node.due ?? '', ariaLabel: 'Due', data: { key: 'due' }, onchange: () => assign('due', '')(due.value) });
    return [
      row('Colour', colors),
      row('Shape', choices('Shape', SHAPES.map((s) => [s, capital(s), icon(`shape-${s}`)]), node.shape, (v) => assign('shape', node.shape)(v))),
      row('Text', h('div', { className: 'pair' },
        choices('Size', SIZES.map((s) => [s, `Size ${s.toUpperCase()}`, s.toUpperCase()]), node.size ?? 'm', assign('size', 'm')),
        h('div', { className: 'choices' }, toggle('bold', 'Bold', '<b>B</b>'), toggle('italic', 'Italic', '<i class="it">I</i>')))),
      row('Priority', choices('Priority', [[undefined, 'None', '–'], [1, '1'], [2, '2'], [3, '3']], node.priority, assign('priority', undefined))),
      row('Progress', choices('Progress', [[undefined, 'None', '–'], ...[0, 25, 50, 75, 100].map((p) => [p, `${p}%`, String(p)])], node.progress, assign('progress', undefined))),
      row('Due', due),
      row('Tags', h('div', { className: 'stack' }, tags, add, known)),
      h('div', { className: 'choices wide' },
        toggle('group', 'Group branch'),
        h('button', { type: 'button', ariaPressed: String(app.focus === store.current), data: { key: 'focus' }, onclick: () => app.toggleFocus() }, 'Focus branch')),
      h('div', { className: 'choices wide' },
        h('button', { type: 'button', data: { key: 'image' }, onclick: () => app.pickImage() }, node.image ? 'Change image' : 'Add image'),
        h('button', { type: 'button', data: { key: 'details' }, onclick: () => app.run('details') }, 'Note and link')),
    ];
  }

  function map() {
    const { doc } = store;
    const change = (key, none) => (v) => { store.change((d) => { if (v === none) delete d[key]; else d[key] = v; }); };
    const { filter } = app;
    const flip = (key, value) => h('button', {
      type: 'button', ariaPressed: String(filter?.key === key && filter.value === value), data: { key: `filter:${key}:${value}` },
      onclick: () => app.setFilter(filter?.key === key && filter.value === value ? null : { key, value }),
    }, key === 'tag' ? value : key === 'priority' ? `Priority ${value}` : value === 'todo' ? 'To do' : 'Done');
    const has = { task: new Set(), priority: new Set() };
    let topics = 0;
    let done = 0;
    let tasks = 0;
    walkDoc(doc, (n) => {
      topics += 1;
      if (n.task) { tasks += 1; has.task.add(n.task); if (n.task === 'done') done += 1; }
      if (n.priority) has.priority.add(n.priority);
    });
    const filters = [
      ...['todo', 'done'].filter((t) => has.task.has(t)).map((t) => flip('task', t)),
      ...[1, 2, 3].filter((p) => has.priority.has(p)).map((p) => flip('priority', p)),
      ...allTags(doc).map((t) => flip('tag', t)),
    ];
    return [
      ...(filters.length ? [row('Show', h('div', { className: 'filters' }, filters))] : []),
      row('Lines', choices('Lines', LINES.map((l) => [l, capital(l), icon(`line-${l}`)]), doc.line ?? 'curved', change('line', 'curved'))),
      row('Spacing', choices('Spacing', SPACINGS.map((s) => [s, capital(s)]), doc.spacing ?? 'normal', change('spacing', 'normal'))),
      h('p', { className: 'count' }, `${topics} topics${tasks ? `, ${done} of ${tasks} tasks done` : ''}`),
    ];
  }

  let shown = null;
  return function draw() {
    if (host.hidden || tint.busy) return;
    const focus = host.contains(document.activeElement) ? document.activeElement : null;
    const key = focus?.dataset.key;
    const now = store.selection.join();
    const typed = focus?.matches('input[type=text]') && shown === now ? focus.value : '';
    shown = now;
    host.replaceChildren(
      ...(store.current ? [h('h2', {}, store.selection.length > 1 ? `${store.selection.length} topics` : 'Topic'), ...topic()] : []),
      h('h2', {}, 'Map'), ...map(),
    );
    const again = key && host.querySelector(`[data-key="${CSS.escape(key)}"]`);
    if (again) { again.focus(); if (typed) again.value = typed; }
  };
}
