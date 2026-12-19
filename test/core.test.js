import test from 'node:test';
import assert from 'node:assert/strict';
import * as m from '../src/model.js';
import { layoutDoc } from '../src/layout.js';
import { findDrop, step } from '../src/spatial.js';
import { docFromForest, parseOutline, parseXmind, toMarkdown } from '../src/io.js';
import { sniff } from '../src/images.js';
import { baseColors, clear, colorsFor, contrast, onColor, THEMES } from '../src/palettes.js';
import { TEMPLATES, templateDoc } from '../src/templates.js';

const n = (text, ...children) => ({ id: text, text, children });
const doc = (...kids) => m.normalize({ root: n('root', ...kids) });
const names = (list) => list.map((c) => c.text).join(' ');
const size = () => ({ w: 80, h: 30 });

test('siblings, wrapping and delete keep order and pick a sensible next topic', () => {
  const d = doc(n('a', n('a1'), n('a2'), n('a3')));
  const a = d.root.children[0];
  m.addSibling(d, 'a1', m.createNode('x'));
  m.addSibling(d, 'a1', m.createNode('y'), 'before');
  assert.equal(names(a.children), 'y a1 x a2 a3');
  m.insertParent(d, ['a1', 'a2'], m.createNode('wrap'));
  assert.equal(names(a.children), 'y wrap x a3');
  assert.equal(names(a.children[1].children), 'a1 a2');
  assert.equal(m.remove(d, ['a3']), a.children[2].id);
  assert.equal(m.remove(d, [a.children[1].id], { keepChildren: true }), 'a1');
  assert.equal(names(a.children), 'y a1 a2 x');
  assert.equal(m.remove(d, ['root']), null);
});

test('moving refuses to put a topic inside itself and ignores covered descendants', () => {
  const d = doc(n('a', n('a1', n('deep'))), n('b'));
  assert.deepEqual(m.move(d, ['a'], { parent: 'deep' }), []);
  m.move(d, ['a1', 'deep'], { parent: 'b' });
  assert.equal(names(d.root.children[1].children), 'a1');
  assert.equal(d.root.children[1].children[0].children[0].id, 'deep');
});

test('main topics gain a side and colour, and lose both when nested', () => {
  const d = doc(n('a', n('a1')), n('b'));
  m.move(d, ['a1'], { parent: 'root', side: 'left' });
  const a1 = d.root.children.find((c) => c.id === 'a1');
  assert.equal(a1.side, 'left');
  assert.ok(a1.color != null);
  m.move(d, ['a1'], { parent: 'b' });
  assert.equal(a1.side ?? a1.color, undefined);
});

test('indent, outdent and shift', () => {
  const d = doc(n('a', n('1'), n('2'), n('3')));
  const a = d.root.children[0];
  m.shift(d, ['1', '2'], 1);
  assert.equal(names(a.children), '3 1 2');
  assert.equal(m.shift(d, ['3'], -1), false);
  m.indent(d, ['1']);
  assert.equal(names(a.children), '3 2');
  m.outdent(d, ['1']);
  assert.equal(names(a.children), '3 1 2');
  m.outdent(d, ['a']);
  assert.equal(a.side, 'left');
});

test('undo, redo, merged steps and rollback', () => {
  const s = new m.Store(doc(n('a')));
  const id = s.change((d) => m.addChild(d, 'a'), { merge: 'new' });
  s.change(() => { s.node(id).text = 'typed'; }, { merge: 'new' });
  s.undo();
  assert.equal(s.node('a').children.length, 0);
  s.redo();
  assert.equal(s.node('a').children[0].text, 'typed');
  s.change((d) => m.addChild(d, 'a'));
  s.rollback();
  assert.equal(s.node('a').children.length, 1);
  assert.equal(s.canRedo, false);
});

test('layouts never overlap', () => {
  const d = doc(n('a', n('a1', n('a11'), n('a12')), n('a2')), n('b', n('b1')), n('c', n('c1'), n('c2')));
  d.root.children[0].children[0].group = true;
  for (const [layout, spacing] of m.LAYOUTS.flatMap((l) => m.SPACINGS.map((s) => [l, s]))) {
    d.layout = layout;
    d.spacing = spacing;
    const boxes = [...layoutDoc(d, size).boxes.values()];
    assert.equal(boxes.length, 11);
    boxes.forEach((a, i) => boxes.slice(i + 1).forEach((b) => {
      assert.ok(a.x + a.w <= b.x || b.x + b.w <= a.x || a.y + a.h <= b.y || b.y + b.h <= a.y, `${layout}: ${a.id} over ${b.id}`);
    }));
  }
});

test('arrow keys follow the picture', () => {
  const d = doc(n('a', n('a1'), n('a2')), n('b', n('b1')));
  d.root.children[0].side = 'right';
  d.root.children[1].side = 'left';
  const { boxes } = layoutDoc(d, size);
  assert.equal(step(boxes, 'root', 'right'), 'a');
  assert.equal(step(boxes, 'root', 'left'), 'b');
  assert.equal(step(boxes, 'b', 'left'), 'b1');
  assert.equal(step(boxes, 'b', 'right'), 'root');
  assert.equal(step(boxes, 'a1', 'down'), 'a2');
  assert.equal(step(boxes, 'a', 'right', new Map([['a', 'a2']])), 'a2');
});

test('drops land between siblings, inside topics, or free on the canvas', () => {
  const d = doc(n('a', n('a1'), n('a2')), n('b'));
  d.layout = 'right';
  const { boxes } = layoutDoc(d, size);
  const [a1, a2] = [boxes.get('a1'), boxes.get('a2')];
  const between = findDrop(boxes, { x: a1.x + 20, y: (a1.y + a1.h + a2.y) / 2 });
  assert.deepEqual([between.parent, between.after, between.before], ['a', 'a1', 'a2']);
  const onto = findDrop(boxes, { x: a2.x + 20, y: a2.y + 15 });
  assert.deepEqual([onto.parent, onto.onto], ['a2', true]);
  assert.equal(findDrop(boxes, { x: a2.x + 900, y: 900 }).parent, undefined);
  assert.notEqual(findDrop(boxes, { x: a2.x + 20, y: a2.y + 15 }, { excluded: new Set(['a2']) }).parent, 'a2');
});

test('images land on a topic, between topics or free, and swap when both have one', () => {
  const pic = (id) => ({ id, w: 100, h: 80 });
  const d = doc(n('a', n('a1'), n('a2')), n('b'));
  assert.deepEqual(m.placeImages(d, [pic('p1')], { parent: 'b', onto: true }), ['b']);
  const [, b] = d.root.children;
  m.placeImages(d, [pic('p2')], { parent: 'b', onto: true });
  assert.equal(b.children[0].image.id, 'p2');
  m.placeImages(d, [pic('p3'), pic('p4')], { parent: 'a', after: 'a1', before: 'a2' });
  assert.deepEqual(d.root.children[0].children.map((c) => c.image?.id ?? c.id), ['a1', 'p3', 'p4', 'a2']);
  m.moveImage(d, 'b', { parent: 'a1', onto: true });
  assert.equal(b.image, undefined);
  m.placeImages(d, [pic('p5')], { parent: 'a2', onto: true });
  m.moveImage(d, 'a1', { parent: 'a2', onto: true });
  assert.deepEqual([0, 3].map((i) => d.root.children[0].children[i].image.id), ['p5', 'p1']);
  m.moveImage(d, 'a1', { x: 10, y: 20 });
  assert.equal(d.floating[0].image.id, 'p5');
  assert.deepEqual([...m.imageIds(m.normalize(structuredClone(d)))].sort(), ['p1', 'p2', 'p3', 'p4', 'p5']);
});

test('pictures are recognised by their bytes, not their name', async () => {
  const of = (...bytes) => sniff(new Blob([new Uint8Array(bytes)]));
  const text = (s) => sniff(new Blob([s]));
  assert.equal(await of(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a), 'image/png');
  assert.equal(await of(0xff, 0xd8, 0xff, 0xe0), 'image/jpeg');
  assert.equal(await text('GIF89a'), 'image/gif');
  assert.equal(await text('RIFF\x10\x00\x00\x00WEBPVP8 '), 'image/webp');
  assert.equal(await text('\x00\x00\x00\x1cftypavif'), 'image/avif');
  assert.equal(await text('\x00\x00\x00\x1cftypheic'), 'image/heic');
  assert.equal(await text('<?xml version="1.0"?>\n<svg xmlns="x">'), 'image/svg+xml');
  assert.equal(await text('BM is how this note starts'), null);
  assert.equal(await text('Just a list\n- one'), null);
});

test('every template builds a map', () => {
  for (const t of TEMPLATES) {
    const d = templateDoc(t.id);
    assert.ok(t.id === 'blank' || d.root.children.length >= 2, t.id);
    assert.ok(layoutDoc(d, size).boxes.size >= 1);
  }
});

test('markdown survives a round trip', () => {
  const source = '# Trip\n\n- Pack\n  - [x] Boots (due 2027-01-02) #gear #winter\n    > size 43\n  - [Map](https://example.com/)\n- Go<br>early\n';
  const d = docFromForest(parseOutline(source), 'x');
  assert.equal(toMarkdown(d), source);
  assert.equal(names(parseOutline('One\n\tTwo\n\tThree\nFour')), 'One Four');
  assert.equal(parseOutline('# T\n## A\n- a1\n## B')[0].children.length, 2);
});

test('imports drop unsafe links and broken references', () => {
  const d = m.normalize({ root: { text: 'r', href: 'javascript:alert(1)' }, links: [{ from: 'a', to: 'b' }] });
  assert.equal(d.root.href, undefined);
  assert.notEqual(d.root.id, 'undefined');
  assert.equal(d.links.length, 0);
  assert.throws(() => m.normalize({}));
});

test('reads a workbook zip', async () => {
  const content = new TextEncoder().encode(JSON.stringify([{ title: 'S', rootTopic: { id: 'r', title: 'Root', children: { attached: [{ id: 'k', title: 'Kid' }] } } }]));
  const name = new TextEncoder().encode('content.json');
  const packed = new Uint8Array(await new Response(new Blob([content]).stream().pipeThrough(new CompressionStream('deflate-raw'))).arrayBuffer());
  const head = (sig, len) => { const v = new DataView(new ArrayBuffer(len)); v.setUint32(0, sig, true); return v; };
  const local = head(0x04034b50, 30);
  local.setUint16(26, name.length, true);
  const central = head(0x02014b50, 46);
  central.setUint16(10, 8, true); central.setUint32(20, packed.length, true); central.setUint32(24, content.length, true); central.setUint16(28, name.length, true);
  const end = head(0x06054b50, 22);
  end.setUint16(10, 1, true); end.setUint32(16, 30 + name.length + packed.length, true);
  const [d] = await parseXmind(await new Blob([local, name, packed, central, name, end]).arrayBuffer());
  assert.equal(d.root.children[0].text, 'Kid');
});

test('custom colours are kept, checked and readable', () => {
  const d = doc(n('a'), n('b'), n('c'));
  const [a, b, c] = d.root.children;
  Object.assign(d, { palette: 'custom', colors: baseColors({ palette: 'bright' }) });
  d.colors[0] = '#FFD400';
  a.color = 0;
  b.color = '#123456';
  c.color = 'url(x)';
  const back = m.normalize(JSON.parse(JSON.stringify(d)));
  assert.equal(back.palette, 'custom');
  assert.equal(back.colors[0], '#ffd400');
  assert.equal(back.root.children[1].color, '#123456');
  assert.ok(Number.isInteger(back.root.children[2].color), 'an unsafe colour is replaced');
  assert.equal(colorsFor(back, 'light').get('a'), '#ffd400');
  assert.equal(m.normalize({ ...d, colors: ['red'] }).palette, 'bright');
  for (const theme of ['light', 'dark']) for (const hex of ['#000000', '#ffffff', '#1b2a5e', '#ffd400']) {
    assert.ok(contrast(clear(hex, theme), THEMES[theme].canvas) >= 1.3);
    assert.ok(contrast(hex, onColor(hex)) >= 4.5);
  }
});

test('a drop on the centre goes to the side it was dropped on', () => {
  const d = doc(n('a'), n('b'));
  const { boxes } = layoutDoc(d, size);
  const root = boxes.get(d.root.id);
  const at = (part) => findDrop(boxes, { x: root.x + root.w * part, y: root.y + root.h / 2 }, { split: true }).side;
  assert.deepEqual([at(0.25), at(0.75)], ['left', 'right']);
});

test('moving never loses topics', () => {
  const d = doc(n('a', n('a1')), n('b', n('b1')));
  const [a, b] = d.root.children;
  b.folded = true;
  assert.deepEqual(m.move(d, ['a1'], { parent: 'gone' }), []);
  assert.equal(a.children[0].id, 'a1');
  m.move(d, ['a1'], { parent: 'b' });
  assert.equal(b.folded, undefined, 'a folded branch opens for what is dropped on it');
  b.image = { id: 'p', w: 9, h: 9 };
  assert.deepEqual(m.moveImage(d, 'b', { parent: 'gone', onto: true }), []);
  assert.equal(b.image.id, 'p');
  m.addFloating(d, 100, 50, n('f', n('f1'), n('f2')));
  assert.equal(m.remove(d, ['f'], { keepChildren: true }), 'f1');
  assert.deepEqual(d.floating.map((x) => [x.id, x.x, x.y]), [['f1', 100, 50], ['f2', 100, 110]]);
});

test('copies keep the lines between copied topics', () => {
  const d = doc(n('a', n('a1'), n('a2')), n('b'));
  m.connect(d, 'a1', 'a2');
  m.connect(d, 'a1', 'b');
  const [id] = m.duplicate(d, ['a']);
  const copy = d.root.children.find((c) => c.id === id);
  assert.equal(d.links.length, 3);
  assert.deepEqual([d.links[2].from, d.links[2].to], copy.children.map((c) => c.id));
});

test('loading keeps every tag and every level', () => {
  const d = doc(n('a'));
  d.root.children[0].tags = Array.from({ length: 30 }, (_, i) => `t${i}`);
  let at = d.root.children[0];
  for (let i = 0; i < 900; i += 1) { const next = n(`deep${i}`); at.children.push(next); at = next; }
  const back = m.normalize(JSON.parse(JSON.stringify(d)));
  assert.equal(back.root.children[0].tags.length, 30);
  assert.equal(m.indexDoc(back).size, m.indexDoc(d).size);
  assert.equal(m.indexDoc(m.normalize(back)).size, m.indexDoc(d).size);
  layoutDoc(back, size);
});

test('dropping an unnamed topic keeps redo', () => {
  const store = new m.Store(doc(n('a')));
  store.change((d) => { d.root.children[0].text = 'changed'; });
  store.undo();
  store.change((d) => m.addChild(d, 'a'), { merge: 'new:1' });
  store.rollback();
  assert.ok(store.canRedo);
  store.redo();
  assert.equal(store.node('a').text, 'changed');
});

test('awkward files are read quickly and sizes in a workbook are not trusted', async () => {
  const start = performance.now();
  assert.equal(await sniff(new Blob([`${'<!-- a --> '.repeat(40)}${' '.repeat(300)}<p>`])), null);
  assert.equal(await sniff(new Blob([`<?xml version="1.0"?><!-- by hand --><!DOCTYPE svg [ <!ENTITY a "b"> ]>\n<svg>`])), 'image/svg+xml');
  assert.equal(parseOutline(`item${' '.repeat(50000)}more #a #b`)[0].tags.length, 2);
  assert.ok(performance.now() - start < 500);
  assert.throws(() => parseOutline('x\n'.repeat(20001)), /at once/);
});

test('a layout measures each topic a few times at most', () => {
  let at = n('a');
  const d = doc(at);
  for (let i = 0; i < 190; i += 1) { const next = n(`k${i}`); at.children.push(next); at = next; }
  let asked = 0;
  layoutDoc(d, (id) => { asked += 1; return size(id); });
  assert.ok(asked < 800, `${asked} measurements for 192 topics`);
});

test('a list moves topics in the order it shows them', () => {
  const doc = m.normalize({ root: { text: 'R', children: [{ text: 'a', side: 'right' }, { text: 'b', side: 'left' }, { text: 'c', side: 'right' }] } });
  const [a, b, c] = doc.root.children.map((n) => n.id);
  // On the map, c steps over b, which is on the other side.
  const map = structuredClone(doc);
  m.shift(map, [c], -1);
  assert.deepEqual(map.root.children.map((n) => n.text), ['c', 'a', 'b']);
  m.shift(doc, [c], -1, { lanes: false });
  assert.deepEqual(doc.root.children.map((n) => n.text), ['a', 'c', 'b']);
  m.indent(doc, [b], { lanes: false });
  assert.deepEqual(doc.root.children.map((n) => n.text), ['a', 'c']);
  assert.equal(m.indexDoc(doc).get(b).parent.id, c);
  assert.equal(m.indexDoc(doc).get(b).node.side, undefined);
  assert.ok(a);
});

test('a change that changes nothing is not an edit, and rollback takes back only its own step', () => {
  const store = new m.Store(m.createDoc('T'));
  const seen = [];
  store.subscribe((e) => { if (e.changed) seen.push(e.dirty); });
  store.change((doc) => { doc.root.text = 'T'; });
  assert.deepEqual(seen, [false]);
  assert.equal(store.canUndo, false);
  const id = store.change((doc) => m.addChild(doc, doc.root.id), { merge: 'new:1' });
  store.change((doc) => { doc.root.note = 'arrived in between'; });
  assert.equal(store.rollback('new:1'), false);
  assert.ok(store.node(id));
  assert.equal(store.doc.root.note, 'arrived in between');
  const next = store.change((doc) => m.addChild(doc, doc.root.id), { merge: 'new:2' });
  assert.equal(store.rollback('new:2'), true);
  assert.equal(store.node(next), undefined);
  assert.deepEqual(seen, [false, true, true, true, true]);
});
