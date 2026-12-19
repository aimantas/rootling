// Tools for AI agents, offered to the browser through WebMCP. No DOM in here, so it can be tested in Node.
//
// `app` is what the tools need from the editor:
//   ready                      resolves when the editor has started
//   open()                     the map on the canvas, or null
//   selected()                 ids of the topics the person has selected
//   maps(), projects()         what is stored in this browser
//   load(id)                   a map without showing it, or null
//   show(id, topic?)           put a map on the canvas
//   create(doc, project)       store a new map and show it
//   change(mutate, message)    one undo step on the open map, stored and shown to the person
//   file(id, project)          put a map in a project, or in none
//   picture(source)            copy a picture into this browser and return { id, w, h }, or null
import * as model from './model.js';
import { isHex } from './palettes.js';
import { docFromForest, lineOf, parseOutline } from './io.js';
import { TEMPLATES, templateDoc } from './templates.js';

const MOST = 300;
const fail = (message) => { throw new Error(message); };
const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

// What a tool accepts ---------------------------------------------------------

const text = (description, extra = {}) => ({ type: 'string', description, ...extra });
const list = (items, description) => ({ type: 'array', items, minItems: 1, description });
const object = (properties, required = []) => ({ type: 'object', properties, required, additionalProperties: false });

const FIELDS = {
  text: text('The topic itself, as plain text.'),
  note: text('A longer note kept behind the topic.'),
  link: text('A web or mail address.'),
  task: text('Makes the topic a task.', { enum: ['todo', 'done'] }),
  priority: { type: 'integer', minimum: 1, maximum: 3, description: '1 is the highest.' },
  progress: { type: 'integer', minimum: 0, maximum: 100, description: 'Percent done.' },
  due: text('A date as YYYY-MM-DD.'),
  tags: { type: 'array', items: { type: 'string' }, description: 'Replaces all tags of the topic.' },
  color: text('1 to 8 for one of the map\'s own colours, or a hex colour such as #2f6f9f. Applies to the whole branch.'),
  shape: { type: 'string', enum: model.SHAPES },
  size: { type: 'string', enum: model.SIZES },
  bold: { type: 'boolean' },
  italic: { type: 'boolean' },
  group: { type: 'boolean', description: 'Draws a frame around the branch.' },
  folded: { type: 'boolean', description: 'Hides what is inside the topic.' },
};

/** Says what is wrong with an input, so that an agent can correct itself. Null when it fits. */
export function problem(schema, value, name = 'input') {
  const kind = Array.isArray(value) ? 'array' : value === null ? 'null' : Number.isInteger(value) && schema.type === 'integer' ? 'integer' : typeof value;
  if (schema.type && kind !== schema.type) return `${name} must be ${/^[aeiou]/.test(schema.type) ? 'an' : 'a'} ${schema.type}.`;
  if (schema.enum && !schema.enum.includes(value)) return `${name} must be one of: ${schema.enum.join(', ')}.`;
  if (value < schema.minimum || value > schema.maximum) return `${name} must be from ${schema.minimum} to ${schema.maximum}.`;
  if (kind === 'array') {
    if (value.length < (schema.minItems ?? 0)) return `${name} is empty.`;
    return value.map((v, i) => problem(schema.items, v, `${name}[${i}]`)).find(Boolean) ?? null;
  }
  if (kind !== 'object') return null;
  const missing = schema.required?.find((key) => value[key] === undefined);
  if (missing) return `${missing} is missing.`;
  for (const [key, v] of Object.entries(value)) {
    if (v === undefined) continue;
    if (!schema.properties[key]) return `${key} is not known here. Use: ${Object.keys(schema.properties).join(', ')}.`;
    const wrong = problem(schema.properties[key], v, name === 'input' ? key : `${name}.${key}`);
    if (wrong) return wrong;
  }
  return null;
}

const realDate = (v) => /^\d{4}-\d\d-\d\d$/.test(v) && !Number.isNaN(Date.parse(v)) && new Date(v).toISOString().startsWith(v);

function set(node, key, value) {
  if (key === 'text') {
    node.text = value.trim();
    if (!node.text && !node.image) fail('text is empty.');
  } else if (key === 'link') node.href = model.safeHref(value) || fail(`${value} is not a web or mail address.`);
  else if (key === 'due') node.due = realDate(value) ? value : fail(`${value} is not a date. Use YYYY-MM-DD.`);
  else if (key === 'color') node.color = /^[1-8]$/.test(value) ? value - 1 : isHex(value) ? value.toLowerCase() : fail(`${value} is not a colour. Use 1 to 8, or a hex colour such as #2f6f9f.`);
  else if (value === false) delete node[key];
  else node[key] = value;
}

// Maps as text ----------------------------------------------------------------

const PLAIN = ['priority', 'progress', 'shape', 'size'];
const FLAGS = ['bold', 'italic', 'group', 'folded'];
const size = (node) => { let n = 0; model.walk(node, () => { n += 1; }); return n; };

/** What the line itself does not say, such as {priority 1, folded}. */
function details(node, hidden, floating) {
  const out = PLAIN.filter((k) => node[k] !== undefined).map((k) => `${k} ${node[k]}`);
  if (node.color !== undefined) out.push(`color ${Number.isInteger(node.color) ? node.color + 1 : node.color}`);
  out.push(...FLAGS.filter((k) => node[k]));
  if (node.image) out.push('picture');
  if (floating) out.push('floating');
  if (hidden) out.push(`${hidden} more inside`);
  return out.length ? ` {${out.join(', ')}}` : '';
}

/**
 * Topics as nested bullets, each ending in ^id. Large maps are cut from the bottom up,
 * so that the upper levels are always complete. Returns { outline, hidden }.
 */
export function writeOutline(trees, { depth = Infinity, whole = false, floating = [] } = {}) {
  const keep = new Set();
  let level = trees;
  for (let d = 0; level.length && d <= depth && keep.size < MOST; d += 1) {
    for (const n of level.slice(0, MOST - keep.size)) keep.add(n);
    level = level.flatMap((n) => (keep.has(n) ? n.children : []));
  }
  let hidden = trees.filter((n) => !keep.has(n)).reduce((sum, n) => sum + size(n), 0);
  const lines = [];
  const write = (node, indent) => {
    const pad = '  '.repeat(indent);
    const inside = node.children.filter((c) => !keep.has(c)).reduce((sum, c) => sum + size(c), 0);
    hidden += inside;
    lines.push(`${pad}- ${lineOf(node)}${details(node, inside, floating.includes(node))} ^${node.id}`);
    if (node.note) {
      const short = whole || node.note.length <= 300 ? node.note : `${node.note.slice(0, 300)}… (read this topic for the whole note)`;
      lines.push(...short.split('\n').map((l) => `${pad}  > ${l}`));
    }
    for (const c of node.children) if (keep.has(c)) write(c, indent + 1);
  };
  for (const tree of trees) if (keep.has(tree)) write(tree, 0);
  return { outline: lines.join('\n'), hidden };
}

/** Read an outline as agents write it: ids are dropped, and {priority 1, bold} is understood. */
export function readOutline(outline) {
  const forest = parseOutline(outline, (body, node) => {
    const line = body.replace(/\s\^[\w-]{1,64}$/, '');
    const found = /\s\{([^{}]+)\}$/.exec(line);
    if (!found) return line;
    const fields = {};
    for (const part of found[1].split(',').map((p) => p.trim())) {
      if (/^(picture|floating|\d+ more inside)$/.test(part)) continue;
      const [key, value] = part.split(/[\s:]+/);
      const given = FLAGS.includes(key) ? value === undefined : PLAIN.includes(key) || key === 'color';
      const v = FLAGS.includes(key) ? true : FIELDS[key]?.type === 'integer' ? Number(value) : value;
      // Braces that mean something else are part of the topic.
      if (!given || v === undefined || problem(FIELDS[key], v)) return line;
      fields[key] = v;
    }
    for (const [key, v] of Object.entries(fields)) set(node, key, v);
    return line.slice(0, found.index);
  });
  return forest.length ? forest : fail('The outline has no topics.');
}

// The tools -------------------------------------------------------------------

const OUTLINE = 'Nested bullets: two spaces per level, one topic per line.';
const topicId = (what) => text(`${what} An id from read_map, without the ^.`);
const where = {
  under: topicId('Put the topics inside this one, at the end.'),
  before: topicId('Put them before this one, at the same level.'),
  after: topicId('Put them after this one, at the same level.'),
};
const out = (properties) => ({ type: 'object', properties: { ...properties, error: text('Why nothing was done.') } });
const MAP = { map: text('Id of the map.'), title: { type: 'string' } };
const READS = { readOnlyHint: true, untrustedContentHint: true };

export function createTools(app) {
  const opened = () => app.open() ?? fail('No map is open. Use open_map or create_map first.');
  const about = (doc) => ({ map: doc.id, title: doc.title });
  const find = (doc, id) => model.indexDoc(doc).get(id) ?? fail(`There is no topic ${id} in the open map, ${doc.title}. Use read_map to see its topics, or open_map to switch.`);
  const own = async () => (await app.maps()).filter((m) => !m.template);
  const load = async (id) => (app.open()?.id === id ? app.open() : await app.load(id)) ?? fail(`There is no map ${id}. Use list_maps to see them.`);

  /** Turn under, before or after into a place in the map. */
  function place(doc, input) {
    const given = Object.keys(where).filter((k) => input[k] !== undefined);
    if (given.length !== 1) fail('Give one of under, before or after.');
    const [how] = given;
    const { node, parent } = find(doc, input[how]);
    if (how === 'under') return { parent: node.id };
    if (!parent) fail(`${node.text} has no topics beside it. Use under.`);
    return { parent: parent.id, [how]: node.id, side: node.side };
  }

  /** Try the change on a copy first, so that a mistake halfway leaves the map as it was. */
  async function change(mutate, message, signal) {
    let result;
    const doc = await app.change((live) => {
      const copy = structuredClone(live);
      result = mutate(copy);
      const clean = model.normalize(copy);
      for (const key of Object.keys(live)) if (!(key in clean)) delete live[key];
      Object.assign(live, clean);
      return result.at ?? null;
    }, () => message(result), signal);
    return { ...about(doc), ...result.say?.(doc) };
  }

  const TOOLS = {
    list_maps: {
      title: 'List mind maps',
      description: 'List the mind maps and projects stored in this browser, newest first. Says which map is open on the screen.',
      input: object({ query: text('Only maps with this in their title or project.') }),
      output: out({
        maps: { type: 'array', items: { type: 'object', properties: { ...MAP, project: { type: 'string' }, changed: { type: 'string' }, open: { type: 'boolean' } } } },
        projects: { type: 'array', items: { type: 'string' } },
        more: { type: 'integer', description: 'How many maps are not listed.' },
      }),
      annotations: READS,
      async run({ query = '' }) {
        const [maps, projects] = await Promise.all([own(), app.projects()]);
        const name = new Map(projects.map((p) => [p.id, p.name]));
        const hits = maps.filter((m) => `${m.title}\n${name.get(m.project) ?? ''}`.toLowerCase().includes(query.trim().toLowerCase()));
        return {
          maps: hits.slice(0, 100).map((m) => ({
            map: m.id, title: m.title, ...(name.has(m.project) ? { project: name.get(m.project) } : {}),
            changed: new Date(m.at).toISOString(), ...(m.id === app.open()?.id ? { open: true } : {}),
          })),
          projects: [...name.values()],
          ...(hits.length > 100 ? { more: hits.length - 100 } : {}),
        };
      },
    },

    read_map: {
      title: 'Read a mind map',
      description: 'Read a mind map as nested bullets. Each topic ends in ^id, which the other tools use. "[ ]" and "[x]" are tasks, "#" are tags, lines starting with ">" are notes, {…} holds other details. Also gives the lines between topics and what the person has selected. Large maps are cut at the deepest levels: read a topic to see all of it.',
      input: object({
        map: text('Id of the map. Leave out for the one that is open.'),
        topic: topicId('Read only this topic and what is inside it.'),
        depth: { type: 'integer', minimum: 0, maximum: 400, description: 'How many levels to read below the first.' },
      }),
      output: out({
        ...MAP, layout: { type: 'string' }, topics: { type: 'integer', description: 'How many topics the map has.' }, outline: { type: 'string' },
        hidden: { type: 'integer', description: 'How many topics are left out of the outline.' },
        connections: { type: 'array', items: { type: 'object', properties: { from: { type: 'string' }, to: { type: 'string' }, label: { type: 'string' } } } },
        selected: { type: 'array', items: { type: 'string' } },
      }),
      annotations: READS,
      async run({ map, topic, depth }) {
        const doc = map === undefined ? opened() : await load(map);
        const index = model.indexDoc(doc);
        const start = topic === undefined ? null : index.get(topic)?.node ?? fail(`There is no topic ${topic} in ${doc.title}.`);
        const { outline, hidden } = writeOutline(start ? [start] : model.treesOf(doc), { depth, whole: Boolean(start), floating: doc.floating });
        const inside = new Set();
        model.walk(start ?? { id: '', children: model.treesOf(doc) }, (n) => inside.add(n.id));
        const links = doc.links.filter((l) => inside.has(l.from) || inside.has(l.to)).map(({ from, to, label }) => ({ from, to, ...(label ? { label } : {}) }));
        const selected = app.open() === doc ? app.selected() : [];
        return {
          ...about(doc), layout: doc.layout, topics: index.size, outline, ...(hidden ? { hidden } : {}),
          ...(links.length ? { connections: links } : {}), ...(selected.length ? { selected } : {}),
        };
      },
    },

    find_topics: {
      title: 'Find topics',
      description: 'Search the text, notes and tags of topics, in every mind map or in one.',
      input: object({ query: text('Words to look for, exactly as written. Upper and lower case are the same.'), map: text('Id of the map to search. Leave out to search them all.') }, ['query']),
      output: out({
        found: { type: 'array', items: { type: 'object', properties: { ...MAP, topic: text('Id of the topic.'), text: { type: 'string' }, path: text('The topics it is inside of.') } } },
        more: { type: 'integer', description: 'How many results are not listed.' },
      }),
      annotations: READS,
      async run({ query, map }) {
        const q = query.trim().toLowerCase() || fail('query is empty.');
        const docs = map === undefined ? (await Promise.all((await own()).map((m) => load(m.id).catch(() => null)))).filter(Boolean) : [await load(map)];
        const found = [];
        for (const doc of docs) {
          const path = new Map();
          model.walkDoc(doc, (n, parent) => {
            path.set(n, parent ? [...path.get(parent), parent.text] : []);
            if (`${n.text}\n${n.note ?? ''}\n${(n.tags ?? []).map((t) => `#${t}`).join(' ')}`.toLowerCase().includes(q)) found.push({ ...about(doc), topic: n.id, text: n.text, path: path.get(n).join(' > ') });
          });
        }
        return { found: found.slice(0, 50), ...(found.length > 50 ? { more: found.length - 50 } : {}) };
      },
    },

    create_map: {
      title: 'Create a mind map',
      description: `Create a mind map and show it. ${OUTLINE} Keep topics short: a few words, with longer text in notes. A line can be a task "- [ ] Book flights", end in "(due 2027-03-01) #travel {priority 1}", or be a link "[Text](https://…)". A line starting with ">" is a note on the topic above it.`,
      input: object({
        title: text('The topic in the centre, also the name of the map.'),
        outline: text(`The branches around the centre. ${OUTLINE}`),
        layout: text('map: branches on both sides. right: all to the right. down: top down, like an organisation chart.', { enum: model.LAYOUTS }),
        project: text('Name of the project to keep it in. Made if there is none by that name.'),
        template: text('Begin with the branches of a starter map. The outline is added after them.', { enum: TEMPLATES.map((t) => t.id).filter((id) => id !== 'blank') }),
      }, ['title']),
      output: out({ ...MAP, outline: text('The new topics with their ids.'), hidden: { type: 'integer' } }),
      async run({ title, outline = '', layout, project, template }, signal) {
        const name = title.trim() || fail('title is empty.');
        let branches = outline.trim() ? readOutline(outline) : [];
        // Some outlines repeat the title at the top.
        if (branches.length === 1 && branches[0].children.length && branches[0].text.toLowerCase() === name.toLowerCase()) branches = branches[0].children;
        const start = template ? templateDoc(template) : null;
        const doc = docFromForest([model.createNode(name, { children: [...(start?.root.children ?? []), ...branches] })], name);
        if (start) for (const key of ['layout', 'palette', 'line', 'spacing']) doc[key] = start[key];
        if (layout) doc.layout = layout;
        signal?.throwIfAborted();
        await app.create(doc, project?.trim() || null);
        return { ...about(doc), ...written([doc.root]) };
      },
    },

    open_map: {
      title: 'Open a mind map',
      description: 'Show a mind map on the screen, so that it can be changed. Can also select one topic and bring it into view.',
      input: object({ map: text('Id of the map, from list_maps.'), topic: topicId('Select this topic.') }, ['map']),
      async run({ map, topic }) {
        const doc = await load(map);
        if (topic !== undefined && !model.indexDoc(doc).has(topic)) fail(`There is no topic ${topic} in ${doc.title}.`);
        await app.show(map, topic);
        return about(opened());
      },
    },

    update_map: {
      title: 'Change a mind map\'s settings',
      description: 'Change the name, layout, colours, lines or spacing of a mind map, or move it to another project. The map is opened first.',
      input: object({
        map: text('Id of the map, from list_maps.'),
        title: text('A new name. The topic in the centre keeps its own text.'),
        layout: { type: 'string', enum: model.LAYOUTS, description: 'map: both sides. right: all to the right. down: top down.' },
        palette: { type: 'string', enum: model.PALETTES.filter((p) => p !== 'custom') },
        lines: { type: 'string', enum: model.LINES },
        spacing: { type: 'string', enum: model.SPACINGS },
        project: text('Name of the project to move it to. Made if there is none by that name. Empty for no project.'),
      }, ['map']),
      async run({ map, project, title, lines, ...look }, signal) {
        if (title !== undefined && !title.trim()) fail('title is empty.');
        await load(map);
        await app.show(map);
        const wanted = { ...look, ...(title === undefined ? {} : { title: title.trim() }), ...(lines ? { line: lines } : {}) };
        if (Object.keys(wanted).length) await change((doc) => { Object.assign(doc, wanted); return {}; }, () => 'Agent changed the map', signal);
        if (project !== undefined) await app.file(opened().id, project.trim() || null);
        return about(opened());
      },
    },

    add_topics: {
      title: 'Add topics',
      description: `Add topics to the open mind map. ${OUTLINE} The same marks as in create_map work for tasks, dates, tags, notes and links. Say where with one of under, before or after.`,
      input: object({ outline: text(`The topics to add. ${OUTLINE}`), ...where }, ['outline']),
      output: out({ ...MAP, outline: text('The new topics with their ids.'), hidden: { type: 'integer' } }),
      run: ({ outline, ...to }, signal) => change((doc) => {
        const nodes = readOutline(outline);
        const spot = place(doc, to);
        delete model.indexDoc(doc).get(spot.parent).node.folded;
        nodes.forEach((n, i) => model.insert(doc, n, { ...spot, after: i && spot.after ? nodes[i - 1].id : spot.after }));
        return { at: nodes[0].id, n: nodes.reduce((sum, n) => sum + size(n), 0), say: () => written(nodes) };
      }, ({ n }) => `Agent added ${plural(n, 'topic')}`, signal),
    },

    update_topics: {
      title: 'Change topics',
      description: 'Change the text, note, task, date, tags, colour or look of topics in the open mind map. Only the fields you give are changed.',
      input: object({
        changes: list(object({ topic: topicId('The topic to change.'), ...FIELDS, clear: { type: 'array', items: { type: 'string', enum: Object.keys(FIELDS).filter((k) => k !== 'text') }, description: 'Fields to take off the topic.' } }, ['topic']), 'One entry per topic.'),
      }, ['changes']),
      run: ({ changes }, signal) => change((doc) => {
        for (const { topic, clear = [], ...fields } of changes) {
          const { node } = find(doc, topic);
          for (const key of clear) delete node[key === 'link' ? 'href' : key];
          for (const [key, value] of Object.entries(fields)) if (value !== undefined) set(node, key, value);
        }
        return { at: changes[0].topic, say: () => ({ changed: changes.length }) };
      }, () => `Agent changed ${plural(changes.length, 'topic')}`, signal),
    },

    set_picture: {
      title: 'Put a picture on a topic',
      description: 'Show a picture on a topic of the open mind map, or take it off again. The picture is copied into this browser, so it stays when the link stops working.',
      input: object({
        topic: topicId('The topic that shows the picture.'),
        picture: text('An https link to a PNG, JPEG, GIF, WebP or SVG picture, or the picture as a data: URL. Empty takes the picture off.'),
      }, ['topic', 'picture']),
      async run({ topic, picture }, signal) {
        find(opened(), topic);
        const source = picture.trim();
        if (source && !/^(https:\/\/|data:image\/)/i.test(source)) fail('picture has to be an https link or a data: URL of a picture.');
        const image = source ? await app.picture(source) ?? fail('That picture could not be read. A link only works when its site lets other sites read the picture. A data: URL always works.') : null;
        signal?.throwIfAborted();
        return change((doc) => {
          const { node } = find(doc, topic);
          if (image) node.image = image;
          else if (!node.text) fail('This topic has no text, so it needs its picture. Give it text first, or remove the topic.');
          else delete node.image;
          return { at: topic, say: () => ({ picture: Boolean(image) }) };
        }, () => (image ? 'Agent added a picture' : 'Agent removed a picture'), signal);
      },
    },

    move_topics: {
      title: 'Move topics',
      description: 'Move topics, with everything inside them, to another place in the open mind map. Say where with one of under, before or after.',
      input: object({ topics: list({ type: 'string' }, 'Ids of the topics to move, in the order they should end up.'), ...where }, ['topics']),
      run: ({ topics, ...to }, signal) => change((doc) => {
        const spot = place(doc, to);
        const moving = new Set();
        for (const id of topics) {
          const { node } = find(doc, id);
          if (node === doc.root) fail('The topic in the centre cannot be moved.');
          model.walk(node, (n) => moving.add(n.id));
        }
        if (moving.has(spot.parent) || moving.has(spot.before ?? spot.after)) fail('Topics cannot be moved into or next to themselves.');
        // One at a time, because moving several at once keeps the order they have in the map.
        let { after } = spot;
        const index = model.indexDoc(doc);
        const tops = [...new Set(topics)].filter((id) => !topics.some((o) => o !== id && isInside(index, id, o)));
        for (const id of tops) {
          model.move(doc, [id], { ...spot, after });
          if (after) after = id;
        }
        return { at: tops[0], n: tops.length, say: () => ({ moved: tops.length }) };
      }, ({ n }) => `Agent moved ${plural(n, 'topic')}`, signal),
    },

    remove_topics: {
      title: 'Remove topics',
      description: 'Remove topics from the open mind map, with everything inside them unless keep_children is true. The person can undo this.',
      input: object({ topics: list({ type: 'string' }, 'Ids of the topics to remove.'), keep_children: { type: 'boolean', description: 'Move what is inside them up a level.' } }, ['topics']),
      run: ({ topics, keep_children: keepChildren = false }, signal) => change((doc) => {
        for (const id of topics) if (find(doc, id).node === doc.root) fail('The topic in the centre cannot be removed.');
        const before = model.indexDoc(doc).size;
        const next = keepChildren ? topics.reduce((at, id) => (model.indexDoc(doc).has(id) ? model.remove(doc, [id], { keepChildren }) : at), null) : model.remove(doc, topics);
        const n = before - model.indexDoc(doc).size;
        return { at: next, n, say: () => ({ removed: n }) };
      }, ({ n }) => `Agent removed ${plural(n, 'topic')}`, signal),
    },

    connect_topics: {
      title: 'Connect two topics',
      description: 'Draw a line between two topics in different branches of the open mind map, change its label, or take it away. Topics inside each other are already joined.',
      input: object({ from: topicId('One end.'), to: topicId('The other end.'), label: text('A few words on the line. Empty for none.'), remove: { type: 'boolean', description: 'Take the line away.' } }, ['from', 'to']),
      run: ({ from, to, label, remove = false }, signal) => change((doc) => {
        if (from === to) fail('A topic cannot be connected to itself.');
        find(doc, from);
        find(doc, to);
        const joins = (l) => (l.from === from && l.to === to) || (l.from === to && l.to === from);
        if (remove) {
          if (!doc.links.some(joins)) fail('There is no line between these topics.');
          doc.links = doc.links.filter((l) => !joins(l));
        } else {
          model.connect(doc, from, to);
          const link = doc.links.find(joins);
          if (label?.trim()) link.label = label.trim();
          else if (label !== undefined) delete link.label;
        }
        return { at: from };
      }, () => (remove ? 'Agent removed a line' : 'Agent connected two topics'), signal),
    },
  };

  // One at a time, so that two calls cannot change the map at once.
  let last = app.ready;
  return Object.entries(TOOLS).map(([name, { title, description, input, output = out(MAP), annotations = {}, run }]) => ({
    name, title, description, inputSchema: input, outputSchema: output,
    annotations: { readOnlyHint: false, untrustedContentHint: false, consequentialHint: false, ...annotations },
    execute(given, { signal } = {}) {
      const job = async () => {
        try {
          signal?.throwIfAborted();
          const value = typeof given === 'string' ? JSON.parse(given) : given ?? {};
          const wrong = problem(input, value);
          return wrong ? { error: wrong } : await run(value, signal);
        } catch (error) {
          if (signal?.aborted) throw error;
          // Browsers do not pass the message of an error on to the agent, so it is part of the answer.
          return { error: error?.message || 'That did not work.' };
        }
      };
      const now = last.then(job, job);
      last = now.catch(() => {});
      return now;
    },
  }));
}

const isInside = (index, id, host) => {
  for (let p = index.get(id)?.parent; p; p = index.get(p.id).parent) if (p.id === host) return true;
  return false;
};

function written(nodes) {
  const { outline, hidden } = writeOutline(nodes);
  return { outline, ...(hidden ? { hidden } : {}) };
}

/** Hand the tools to the browser. The draft standard, Chrome and earlier versions each have their own place for them. */
export function offerTools(tools, page = globalThis) {
  const draft = page.toolManager;
  const context = page.document?.modelContext ?? page.navigator?.modelContext;
  const host = draft?.registerTool ? draft : context?.registerTool ? context : null;
  if (!host) return false;
  for (const { name, execute, ...rest } of tools) {
    const tool = host === draft ? { name, execute, naturalLanguageProperties: rest } : { name, execute, ...rest };
    // A browser that refuses a tool must not stop the editor.
    (async () => host.registerTool(tool))().catch((error) => console.warn(`Rootling could not offer ${name}:`, error));
  }
  return true;
}
