// Opens and writes files, including the pictures that belong to them.
import { docFromForest, parseOpml, parseOutline, parseXmind } from './io.js';
import { imageIds, normalize, uid, walkDoc } from './model.js';
import { addImage, dataUrl, fromDataUrl, nameOf, sniff } from './images.js';
import * as storage from './storage.js';

async function packImages(docs) {
  const found = [];
  for (const id of new Set(docs.flatMap((d) => [...imageIds(d)]))) found.push([id, await dataUrl(id)]);
  return Object.fromEntries(found.filter(([, url]) => url));
}

/** Read the pictures in a file. They are named after their own bytes, so they can never replace other pictures. */
async function readImages(raw, docs) {
  const names = new Map();
  const images = [];
  for (const [id, url] of Object.entries(raw ?? {})) {
    const blob = fromDataUrl(String(url));
    const type = blob && await sniff(blob);
    if (!type) continue;
    const typed = blob.slice(0, blob.size, type);
    const name = await nameOf(typed);
    names.set(id, name);
    images.push({ id: name, blob: typed });
  }
  for (const doc of docs) walkDoc(doc, (n) => { if (n.image) n.image.id = names.get(n.image.id) ?? n.image.id; });
  return images;
}

export async function mapFile(doc) {
  return JSON.stringify({ ...doc, images: await packImages([doc]) }, null, 2);
}

/** Everything in one file, or only one project when its id is given. `open` is a map with changes not stored yet. */
export async function backupFile(only = null, open = null) {
  const [every, folders] = await Promise.all([storage.listMaps(), storage.listProjects()]).catch(() => [[], []]);
  if (open && !every.some((m) => m.id === open.id)) every.push({ id: open.id, project: null, template: false });
  const maps = only ? every.filter((m) => m.project === only && !m.template) : every;
  const projects = only ? folders.filter((p) => p.id === only) : folders;
  // A map that cannot be read is left out, so the others still get saved.
  const docs = await Promise.all(maps.map((m) => (m.id === open?.id ? open : storage.loadMap(m.id).catch(() => null))));
  return JSON.stringify({
    format: 'rootling-backup', version: 1, projects,
    ...(only ? {} : { settings: storage.getSettings() }),
    maps: maps.map(({ project, template, created, at }, i) => ({ project, template, created, at, doc: docs[i] })).filter((m) => m.doc),
    images: await packImages(docs.filter(Boolean)),
  }, null, 2);
}

/** Restore a backup next to what is already here. Nothing existing is replaced, and a bad file changes nothing. */
async function restore(raw) {
  const entries = Array.isArray(raw.maps) ? raw.maps : [];
  const docs = entries.map((m) => normalize(m?.doc));
  const images = await readImages(raw.images, docs);
  const known = new Set((await storage.listProjects()).map((p) => p.id));
  const projects = (Array.isArray(raw.projects) ? raw.projects : []).filter((p) => typeof p?.id === 'string' && !known.has(p.id))
    .map((p) => ({ id: p.id, name: String(p.name ?? 'Project'), created: Number(p.created) || Date.now() }));
  for (const p of projects) known.add(p.id);
  const maps = [];
  for (const [i, doc] of docs.entries()) {
    const m = entries[i];
    const here = await storage.loadMap(doc.id);
    if (here && storage.same(here, doc)) continue;
    if (here || maps.some((x) => x.doc.id === doc.id)) doc.id = uid();
    const time = (v) => (Number.isFinite(v) ? v : Date.now());
    maps.push({ doc, project: known.has(m.project) ? m.project : null, template: m.template === true, created: time(m.created), at: time(m.at) });
  }
  await storage.addAll({ maps, projects, images });
  storage.fillSettings(raw.settings);
  return maps.length;
}

/** Read any supported file. Returns { docs } to open, or { restored } for a backup. */
export async function openFile(file) {
  const name = file.name.replace(/\.[^.]+$/, '').replace(/\.rootling$/, '');
  const ext = file.name.split('.').pop().toLowerCase();
  if (file.size > 300e6) throw new Error(`${file.name} is too large to open.`);
  if (ext === 'xmind') return { docs: await parseXmind(await file.arrayBuffer(), addImage) };
  const text = await file.text();
  if (text.includes('\0')) throw new Error(`Rootling cannot open ${file.name}.`);
  if (ext === 'opml' || ext === 'xml') return { docs: [docFromForest(parseOpml(text), name)] };
  if (ext === 'json' || ext === 'rootling') {
    const raw = JSON.parse(text);
    if (raw?.format === 'rootling-backup') return { docs: [], restored: await restore(raw) };
    const docs = [normalize(raw)];
    for (const { id, blob } of await readImages(raw.images, docs)) await storage.putImage(id, blob);
    return { docs };
  }
  return { docs: [docFromForest(parseOutline(text), name)] };
}
