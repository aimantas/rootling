import test from 'node:test';
import assert from 'node:assert/strict';
import * as m from '../src/model.js';
import { createTools, offerTools, readOutline, writeOutline } from '../src/agent.js';

/** The tools on an editor without a screen. */
function setup() {
  const maps = new Map();
  let store = null;
  const said = [];
  const projects = [];
  const app = {
    ready: Promise.resolve(), said, get store() { return store; },
    open: () => store?.doc ?? null, selected: () => store.selection,
    maps: async () => [...maps.values()].map((d) => ({ id: d.id, title: d.title, project: d.project ?? null, at: 0 })),
    projects: async () => projects,
    load: async (id) => maps.get(id) ?? null,
    show: async (id) => { if (store?.doc.id !== id) store = new m.Store(maps.get(id)); },
    create: async (doc, project) => { maps.set(doc.id, doc); store = new m.Store(doc); if (project) projects.push({ id: 'p1', name: project }); },
    change: async (mutate, message) => { store.change(mutate); said.push(message()); return store.doc; },
    file: async (id, name) => said.push(`${id} in ${name}`),
    picture: async (source) => (source.includes('broken') ? null : { id: 'pic1', w: 120, h: 80 }),
  };
  const tools = createTools(app);
  return { app, tools, call: (name, input) => tools.find((t) => t.name === name).execute(input) };
}
const idOf = (outline, words) => outline.split('\n').find((l) => l.includes(words)).match(/\^(\S+)$/)[1];

test('every tool is described within the limits agents read', () => {
  for (const t of setup().tools) {
    assert.match(t.name, /^[a-z_]{1,30}$/);
    assert.ok(t.description.length > 20 && t.description.length <= 500, `${t.name}: ${t.description.length}`);
    for (const [key, p] of Object.entries(t.inputSchema.properties)) assert.ok((p.description ?? '').length <= 160, `${t.name}.${key}`);
    assert.equal(JSON.stringify(t.inputSchema), JSON.stringify(JSON.parse(JSON.stringify(t.inputSchema))));
  }
});

test('an agent creates a map, reads it and works on it', async () => {
  const { app, call } = setup();
  const made = await call('create_map', { title: 'Trip', project: 'Travel', outline: '# Trip\n- Pack\n  - [ ] Passport (due 2027-03-01) #papers {priority 1}\n    > In the drawer\n  - Shoes\n- Book\n  - [x] [Flights](https://example.com)' });
  assert.equal(made.error, undefined);
  assert.match(made.outline, /^- Trip \^\w+\n {2}- Pack \{color 1\} \^\w+\n {4}- \[ \] Passport \(due 2027-03-01\) #papers \{priority 1\} \^\w+\n {6}> In the drawer/);
  const [passport, shoes, book, pack] = ['Passport', 'Shoes', 'Book', 'Pack'].map((w) => idOf(made.outline, w));
  const added = await call('add_topics', { after: shoes, outline: '- Rain coat\n- Hat {bold}' });
  assert.equal(added.outline.split('\n').length, 2);
  assert.deepEqual(app.store.node(pack).children.map((c) => c.text), ['Passport', 'Shoes', 'Rain coat', 'Hat']);
  await call('update_topics', { changes: [{ topic: passport, task: 'done', clear: ['due', 'priority'], color: '#AA3300' }, { topic: shoes, text: 'Boots', progress: 50 }] });
  const { task, due, priority, color, tags } = app.store.node(passport);
  assert.deepEqual([task, due, priority, color, tags], ['done', undefined, undefined, '#aa3300', ['papers']]);
  await call('move_topics', { topics: [idOf(added.outline, 'Hat'), shoes], under: book });
  assert.deepEqual(app.store.node(book).children.map((c) => c.text), ['Flights', 'Hat', 'Boots']);
  await call('connect_topics', { from: passport, to: shoes, label: 'both' });
  const read = await call('read_map', { topic: book });
  assert.deepEqual(read.connections, [{ from: passport, to: shoes, label: 'both' }]);
  assert.equal(read.outline.split('\n').length, 4);
  assert.equal((await call('remove_topics', { topics: [book], keep_children: true })).removed, 1);
  assert.equal(app.store.doc.root.children.length, 4);
  const { found } = await call('find_topics', { query: 'drawer' });
  assert.deepEqual([found[0].text, found[0].path], ['Passport', 'Trip > Pack']);
  for (let i = 0; i < 4; i += 1) app.store.undo();
  assert.equal(app.store.canUndo, true, 'each call is one undo step');
  app.store.undo();
  assert.equal(app.store.canUndo, false);
  assert.deepEqual(app.said.slice(0, 2), ['Agent added 2 topics', 'Agent changed 2 topics']);
});

test('a mistake changes nothing and says what was wrong', async () => {
  const { app, call } = setup();
  const { outline } = await call('create_map', { title: 'Plan', outline: '- A\n  - B' });
  const [root, a, b] = ['Plan', 'A', 'B'].map((w) => idOf(outline, `- ${w}`));
  const before = JSON.stringify(app.store.doc);
  const wrong = [
    ['add_topics', { outline: '- x' }, /one of under/],
    ['add_topics', { outline: '- x', under: 'nope' }, /no topic nope/],
    ['add_topics', { outline: ' ', under: a }, /no topics/],
    ['update_topics', { changes: [{ topic: a, text: 'New' }, { topic: b, due: '2027-02-31' }] }, /not a date/],
    ['update_topics', { changes: [{ topic: a, link: 'javascript:alert(1)' }] }, /not a web/],
    ['update_topics', { changes: [{ topic: a, priority: 7 }] }, /changes\[0\]\.priority must be from 1 to 3/],
    ['update_topics', { changes: [{ topic: a, colour: '1' }] }, /colour is not known/],
    ['update_topics', { changes: 'all' }, /must be an array/],
    ['move_topics', { topics: [a], under: b }, /into or next to themselves/],
    ['move_topics', { topics: [root], under: b }, /centre/],
    ['remove_topics', { topics: [b, root] }, /centre/],
    ['connect_topics', { from: a, to: a }, /itself/],
    ['open_map', { map: 'nope' }, /no map nope/],
    ['create_map', {}, /title is missing/],
  ];
  for (const [name, input, message] of wrong) assert.match((await call(name, input)).error ?? 'no error', message, name);
  assert.equal(JSON.stringify(app.store.doc), before);
});

test('large maps are cut at the deepest level and say so', () => {
  const doc = m.normalize({ root: { text: 'R', children: Array.from({ length: 20 }, (_, i) => ({ text: `a${i}`, children: Array.from({ length: 30 }, (_x, j) => ({ text: `b${j}` })) })) } });
  const { outline, hidden } = writeOutline([doc.root]);
  assert.equal(outline.split('\n').length, 300);
  assert.equal(hidden, 321);
  assert.equal(outline.match(/ a\d+ /g).length, 20);
  assert.match(outline, /more inside\}/);
  assert.equal(writeOutline([doc.root], { depth: 1 }).hidden, 600);
});

test('what was read can be written back', () => {
  const doc = m.normalize({ root: { text: 'R', children: [{ text: 'a {not ours}', priority: 2, folded: true, tags: ['x'], children: [{ text: 'b\nc', note: 'one\ntwo', progress: 40, image: { id: 'i', w: 5, h: 5 } }] }] } });
  const [back] = readOutline(writeOutline([doc.root]).outline);
  const strip = (n) => ({ text: n.text, note: n.note, priority: n.priority, progress: n.progress, color: n.color, folded: n.folded, tags: n.tags, children: n.children.map(strip) });
  assert.deepEqual(strip(back), strip(doc.root));
});

test('tools go to whichever form of WebMCP the browser has', async () => {
  const { tools } = setup();
  const host = (got) => ({ registerTool: async (t) => { got.push(t); } });
  const [chrome, older, draft] = [[], [], []];
  assert.equal(offerTools(tools, {}), false);
  offerTools(tools, { document: { modelContext: host(chrome) } });
  offerTools(tools, { navigator: { modelContext: host(older) } });
  offerTools(tools, { toolManager: host(draft), document: { modelContext: {} } });
  assert.equal(chrome[0].description, tools[0].description);
  assert.equal(older.length, tools.length);
  assert.equal(draft[0].naturalLanguageProperties.inputSchema, tools[0].inputSchema);
  assert.equal(draft[0].description, undefined);
});

test('an agent starts from a template and adds to it', async () => {
  const { app, call } = setup();
  const made = await call('create_map', { title: 'Autumn plan', template: 'goals', outline: '- Extra\n  - One more' });
  assert.equal(made.error, undefined);
  const { root } = app.store.doc;
  assert.equal(root.text, 'Autumn plan');
  assert.ok(root.children.length > 2);
  assert.equal(root.children.at(-1).text, 'Extra');
  assert.ok(root.children.every((c) => c.side && Number.isInteger(c.color)));
  assert.match((await call('create_map', { title: 'X', template: 'nope' })).error, /template/);
});

test('an agent puts a picture on a topic and takes it off', async () => {
  const { app, call } = setup();
  const { outline } = await call('create_map', { title: 'Trip', outline: '- Beach' });
  const beach = idOf(outline, 'Beach');
  assert.deepEqual((await call('set_picture', { topic: beach, picture: 'https://example.com/a.png' })).picture, true);
  assert.deepEqual(app.store.node(beach).image, { id: 'pic1', w: 120, h: 80 });
  assert.match((await call('read_map', {})).outline, /Beach \{.*picture/);
  assert.match((await call('set_picture', { topic: beach, picture: 'http://example.com/a.png' })).error, /https/);
  assert.match((await call('set_picture', { topic: beach, picture: 'https://example.com/broken.png' })).error, /could not be read/);
  assert.equal((await call('set_picture', { topic: beach, picture: '' })).picture, false);
  assert.equal(app.store.node(beach).image, undefined);
  app.store.undo();
  assert.equal(app.store.node(beach).image.id, 'pic1');
});
