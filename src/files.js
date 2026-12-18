// Opens and writes files, including the pictures that belong to them.
import { docFromForest, parseOpml, parseOutline, parseXmind } from './io.js';
import { imageIds, normalize, uid } from './model.js';
import { addImage, dataUrl, fromDataUrl, sniff } from './images.js';
import * as storage from './storage.js';

async function packImages(docs) {
  const images = {};
  for (const id of new Set(docs.flatMap((d) => [...imageIds(d)]))) {
    const url = await dataUrl(id);
    if (url) images[id] = url;
  }
  return images;
}

async function unpackImages(images) {
  for (const [id, url] of Object.entries(images ?? {})) {
    const blob = /^[\w-]{1,64}$/.test(id) && fromDataUrl(String(url));
    if (blob && await sniff(blob)) await storage.putImage(id, blob);
  }
}

export async function mapFile(doc) {
  return JSON.stringify({ ...doc, images: await packImages([doc]) }, null, 2);
}

/** Everything in one file, or only one project when its id is given. */
export async function backupFile(only = null) {
  const [every, folders] = await Promise.all([storage.listMaps(), storage.listProjects()]);
  const maps = only ? every.filter((m) => m.project === only && !m.template) : every;
  const projects = only ? folders.filter((p) => p.id === only) : folders;
  const docs = await Promise.all(maps.map((m) => storage.loadMap(m.id)));
  return JSON.stringify({
    format: 'rootling-backup', version: 1, projects,
    ...(only ? {} : { settings: storage.getSettings() }),
    maps: maps.map(({ project, template, created, at }, i) => ({ project, template, created, at, doc: docs[i] })).filter((m) => m.doc),
    images: await packImages(docs.filter(Boolean)),
  }, null, 2);
}

/** Restore a backup next to what is already here. Nothing existing is replaced. */
async function restore(raw) {
  await unpackImages(raw.images);
  storage.fillSettings(raw.settings);
  const known = new Set((await storage.listProjects()).map((p) => p.id));
  for (const p of raw.projects ?? []) {
    if (typeof p?.id === 'string' && !known.has(p.id)) await storage.saveProject({ id: p.id, name: String(p.name ?? 'Project'), created: Number(p.created) || Date.now() });
    if (typeof p?.id === 'string') known.add(p.id);
  }
  let count = 0;
  for (const m of raw.maps ?? []) {
    const doc = normalize(m.doc);
    if (await storage.getMeta(doc.id)) doc.id = uid();
    const times = Object.fromEntries(['created', 'at'].filter((k) => Number.isFinite(m[k])).map((k) => [k, m[k]]));
    await storage.saveMap(doc, { project: known.has(m.project) ? m.project : null, template: m.template === true, ...times });
    count += 1;
  }
  return count;
}

/** Read any supported file. Returns { docs } to open, or { restored } for a backup. */
export async function openFile(file) {
  const name = file.name.replace(/\.[^.]+$/, '').replace(/\.rootling$/, '');
  const ext = file.name.split('.').pop().toLowerCase();
  if (ext === 'xmind') return { docs: await parseXmind(await file.arrayBuffer(), addImage) };
  const text = await file.text();
  if (text.includes('\0')) throw new Error(`Rootling cannot open ${file.name}.`);
  if (ext === 'opml' || ext === 'xml') return { docs: [docFromForest(parseOpml(text), name)] };
  if (ext === 'json' || ext === 'rootling') {
    const raw = JSON.parse(text);
    if (raw?.format === 'rootling-backup') return { docs: [], restored: await restore(raw) };
    await unpackImages(raw?.images);
    return { docs: [normalize(raw)] };
  }
  return { docs: [docFromForest(parseOutline(text), name)] };
}
