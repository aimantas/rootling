// Text formats and file reading. Only the OPML reader needs a browser.
import { createDoc, createNode, normalize, safeHref, walk } from './model.js';

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
export { esc as escapeXml };

const MOST = 20000;

// Markdown ------------------------------------------------------------------

/** A topic on one line of Markdown. */
export function lineOf(node) {
  const text = node.text.replace(/\n/g, '<br>');
  const box = node.task ? `[${node.task === 'done' ? 'x' : ' '}] ` : '';
  const tail = (node.due ? ` (due ${node.due})` : '') + (node.tags ?? []).map((t) => ` #${t}`).join('');
  return box + (node.href ? `[${text}](${node.href})` : text || (node.image ? 'Image' : '')) + tail;
}

/** Nested bullets for one or more branches. */
export function toOutline(nodes, indent = 0) {
  const pad = '  '.repeat(indent);
  return nodes.map((n) => {
    const note = n.note ? n.note.split('\n').map((l) => `${pad}  > ${l}\n`).join('') : '';
    return `${pad}- ${lineOf(n)}\n${note}${toOutline(n.children, indent + 1)}`;
  }).join('');
}

export function toMarkdown(doc) {
  const note = doc.root.note ? `${doc.root.note.split('\n').map((l) => `> ${l}`).join('\n')}\n\n` : '';
  const loose = doc.floating.length ? `\n${toOutline(doc.floating)}` : '';
  return `# ${lineOf(doc.root)}\n\n${note}${toOutline(doc.root.children)}${loose}`;
}

/** Read headings, bullets, numbered lists or plain indented lines into topics. `trim` can take more off the end of a line first. */
export function parseOutline(text, trim = (body) => body) {
  const forest = [];
  const stack = [];
  let heading = 0;
  let count = 0;
  for (const rawLine of text.replace(/\r\n?/g, '\n').split('\n')) {
    if (!rawLine.trim()) continue;
    const quote = rawLine.match(/^\s*>\s?(.*)$/);
    if (quote && stack.length) {
      const { node } = stack.at(-1);
      node.note = node.note ? `${node.note}\n${quote[1]}` : quote[1];
      continue;
    }
    const title = rawLine.match(/^(#{1,6})\s+(.*)$/);
    const width = rawLine.match(/^\s*/)[0].replace(/\t/g, '    ').length;
    // Headings rank above everything that is indented beneath them.
    const rank = title ? title[1].length - 10 : heading ? width + 1 : width;
    if (title) heading = title[1].length;
    let body = title ? title[2] : rawLine.trim().replace(/^([-*+•]|\d+[.)])\s+/, '');
    if ((count += 1) > MOST) throw new Error(`Rootling can read up to ${MOST.toLocaleString()} topics at once.`);
    const node = createNode();
    body = trim(body, node);
    const task = body.match(/^\[([ xX])\]\s+(.*)$/);
    if (task) {
      node.task = task[1] === ' ' ? 'todo' : 'done';
      [, , body] = task;
    }
    // Tags and the date are taken off the end one by one, which stays quick on very long lines.
    for (let tag; (tag = /\s#(\p{L}[\p{L}\p{N}_-]*)$/u.exec(body));) {
      (node.tags ??= []).unshift(tag[1]);
      body = body.slice(0, tag.index).trimEnd();
    }
    const due = /\s\(due (\d{4}-\d\d-\d\d)\)$/.exec(body);
    if (due) {
      [, node.due] = due;
      body = body.slice(0, due.index).trimEnd();
    }
    const link = body.length < 5000 && body.match(/^\[(.+)\]\((\S+)\)$/);
    if (link && safeHref(link[2])) {
      node.href = safeHref(link[2]);
      [, body] = link;
    }
    node.text = body.replace(/<br\s*\/?>/gi, '\n').replace(/^(\*\*|__)(.+)\1$/, '$2').trim();
    while (stack.length && stack.at(-1).rank >= rank) stack.pop();
    (stack.at(-1)?.node.children ?? forest).push(node);
    stack.push({ rank, node });
  }
  return forest;
}

export function docFromForest(forest, title) {
  if (!forest.length) throw new Error('There are no topics in this file.');
  const doc = createDoc(title);
  doc.root = forest.length === 1 ? forest[0] : createNode(title, { children: forest });
  doc.title = doc.root.text || title;
  return normalize(spread(doc));
}

/** Split imported main topics over both sides: first half right, the rest left. */
function spread(doc) {
  const kids = doc.root.children;
  if (kids.length > 3 && kids.every((k) => !k.side)) {
    const size = (n) => { let c = 0; walk(n, () => { c += 1; }); return c; };
    const half = kids.reduce((s, k) => s + size(k), 0) / 2;
    let sum = 0;
    for (const kid of kids) {
      kid.side = sum < half ? 'right' : 'left';
      sum += size(kid);
    }
  }
  return doc;
}

// OPML ----------------------------------------------------------------------

export function toOpml(doc) {
  const item = (n, pad) => {
    const attrs = `text="${esc(n.text).replace(/\n/g, '&#10;')}"${n.note ? ` _note="${esc(n.note).replace(/\n/g, '&#10;')}"` : ''}${n.href ? ` url="${esc(n.href)}"` : ''}`;
    return n.children.length
      ? `${pad}<outline ${attrs}>\n${n.children.map((c) => item(c, `${pad}  `)).join('')}${pad}</outline>\n`
      : `${pad}<outline ${attrs}/>\n`;
  };
  return `<?xml version="1.0" encoding="UTF-8"?>\n<opml version="2.0">\n  <head><title>${esc(doc.title)}</title></head>\n  <body>\n${[doc.root, ...doc.floating].map((n) => item(n, '    ')).join('')}  </body>\n</opml>\n`;
}

export function parseOpml(text) {
  const xml = new DOMParser().parseFromString(text, 'text/xml');
  if (xml.querySelector('parsererror')) throw new Error('This OPML file could not be read.');
  const read = (el) => createNode(el.getAttribute('text') ?? el.getAttribute('title') ?? '', {
    note: el.getAttribute('_note') ?? undefined,
    href: el.getAttribute('url') ?? undefined,
    children: [...el.children].filter((c) => c.tagName === 'outline').map(read),
  });
  return [...xml.querySelectorAll('body > outline')].map(read);
}

// XMind workbooks (a zip holding content.json) --------------------------------

async function unzip(buffer, name, budget, { binary = false } = {}) {
  const view = new DataView(buffer);
  let end = buffer.byteLength - 22;
  while (end >= 0 && view.getUint32(end, true) !== 0x06054b50) end -= 1;
  if (end < 0) throw new Error('This file is not a valid workbook.');
  let at = view.getUint32(end + 16, true);
  for (let i = view.getUint16(end + 10, true); i > 0; i -= 1) {
    const [method, packed] = [view.getUint16(at + 10, true), view.getUint32(at + 20, true)];
    const [n, extra, comment] = [28, 30, 32].map((o) => view.getUint16(at + o, true));
    if (new TextDecoder().decode(new Uint8Array(buffer, at + 46, n)) === name) {
      if (method !== 0 && method !== 8) throw new Error('This workbook is packed in a way Rootling cannot read.');
      const local = view.getUint32(at + 42, true);
      const start = local + 30 + view.getUint16(local + 26, true) + view.getUint16(local + 28, true);
      const bytes = new Uint8Array(buffer, start, packed);
      const packedStream = new Blob([bytes]).stream();
      const reader = (method === 0 ? packedStream : packedStream.pipeThrough(new DecompressionStream('deflate-raw'))).getReader();
      const parts = [];
      // The sizes written in the file cannot be trusted, so what comes out is counted.
      for (let part; !(part = await reader.read()).done;) {
        budget.left -= part.value.length;
        if (budget.left < 0) { reader.cancel(); throw new Error('This workbook is too large to open.'); }
        parts.push(part.value);
      }
      return binary ? new Blob(parts) : new Blob(parts).text();
    }
    at += 46 + n + extra + comment;
  }
  return null;
}

/** `keepImage` stores a picture and returns its { id, w, h }; without it pictures are skipped. */
export async function parseXmind(buffer, keepImage = null) {
  const budget = { left: 300e6 };
  const json = await unzip(buffer, 'content.json', budget);
  if (!json) throw new Error('This workbook uses an older format. Re-save it in a current XMind version first.');
  const sheets = JSON.parse(json);
  const images = new Map();
  const collect = async (t) => {
    const src = t?.image?.src?.replace(/^xap:/, '');
    if (src && keepImage && !images.has(src)) {
      const blob = await unzip(buffer, src, budget, { binary: true });
      images.set(src, blob && await keepImage(blob).catch(() => null));
    }
    for (const c of [...(t?.children?.attached ?? []), ...(t?.children?.detached ?? [])]) await collect(c);
  };
  for (const sheet of sheets) await collect(sheet.rootTopic);
  return sheets.map((sheet) => {
    const read = (t) => {
      const marks = (t.markers ?? []).map((m) => m.markerId ?? '');
      const priority = Number(marks.find((m) => /^priority-[123]$/.test(m))?.slice(-1));
      return {
        id: t.id, text: t.title ?? '', href: t.href, note: t.notes?.plain?.content?.trim(),
        folded: t.branch === 'folded', priority, tags: t.labels,
        image: images.get(t.image?.src?.replace(/^xap:/, '')) ?? undefined,
        task: marks.includes('task-done') ? 'done' : marks.includes('task-start') ? 'todo' : undefined,
        children: (t.children?.attached ?? []).map(read),
      };
    };
    return normalize(spread({
      title: sheet.title || sheet.rootTopic?.title, root: read(sheet.rootTopic ?? {}),
      floating: (sheet.rootTopic?.children?.detached ?? []).map((t) => ({ ...read(t), x: t.position?.x, y: t.position?.y })),
      links: (sheet.relationships ?? []).map((l) => ({ from: l.end1Id, to: l.end2Id, label: l.title })),
    }));
  });
}
