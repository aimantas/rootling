// Maps, projects and images live in this browser's IndexedDB.
// `maps` holds what the library lists, `docs` the full maps, `images` the picture files.
import { normalize } from './model.js';
import { isHex } from './palettes.js';

const STORES = ['maps', 'docs', 'projects', 'images'];
const DRAFT = 'rootling:draft';

let opening = null;
function open() {
  opening ??= new Promise((done, fail) => {
    const req = indexedDB.open('rootling', 1);
    req.onupgradeneeded = () => STORES.forEach((name) => req.result.createObjectStore(name, { keyPath: 'id' }));
    req.onsuccess = () => done(req.result);
    req.onerror = () => fail(req.error);
  });
  return opening;
}

/** Run `work` in one transaction. It gets the stores and may return a request to read from. */
async function tx(names, mode, work) {
  const db = await open();
  return new Promise((done, fail) => {
    const t = db.transaction(names, mode);
    const req = work(...names.map((n) => t.objectStore(n)));
    t.oncomplete = () => done(req?.result);
    t.onerror = () => fail(t.error);
    t.onabort = () => fail(t.error ?? new Error('Saving was interrupted.'));
  });
}
const get = (store, id) => tx([store], 'readonly', (s) => s.get(id));
const all = (store) => tx([store], 'readonly', (s) => s.getAll());
const put = (store, value) => tx([store], 'readwrite', (s) => { s.put(value); });

/** Ask the browser not to clear this site's data on its own when the disk is full. */
let asked = false;
function keep() {
  if (asked) return;
  asked = true;
  navigator.storage?.persist?.().catch(() => {});
}

// Maps ------------------------------------------------------------------------

export const listMaps = async () => (await all('maps')).sort((a, b) => b.at - a.at);
export const getMeta = (id) => get('maps', id);

export async function loadMap(id) {
  const raw = await get('docs', id);
  return raw && normalize(raw);
}

/** Save a map. Its project and other library details are kept unless `extra` changes them. */
export function saveMap(doc, extra = {}) {
  keep();
  const copy = JSON.parse(JSON.stringify(doc));
  return tx(['maps', 'docs'], 'readwrite', (maps, docs) => {
    docs.put(copy);
    const old = maps.get(copy.id);
    old.onsuccess = () => {
      const now = Date.now();
      maps.put({ project: null, template: false, created: now, ...old.result, id: copy.id, title: copy.title, at: now, ...extra });
    };
  });
}

export async function patchMap(id, patch) {
  const meta = await getMeta(id);
  if (meta) await put('maps', { ...meta, ...patch });
}

export async function renameMap(id, title) {
  const doc = await get('docs', id);
  if (doc) await saveMap({ ...doc, title });
}

/** Delete a map and return what is needed to bring it back. */
export async function deleteMap(id) {
  const [meta, doc] = await Promise.all([getMeta(id), get('docs', id)]);
  await tx(['maps', 'docs'], 'readwrite', (maps, docs) => { maps.delete(id); docs.delete(id); });
  return () => tx(['maps', 'docs'], 'readwrite', (maps, docs) => { maps.put(meta); docs.put(doc); });
}

// Projects --------------------------------------------------------------------

export const listProjects = async () => (await all('projects')).sort((a, b) => a.created - b.created);
export const saveProject = (project) => put('projects', project);

/** Delete a project but keep its maps. Returns a function that restores both. */
export async function deleteProject(project) {
  const inside = (await listMaps()).filter((m) => m.project === project.id);
  const move = (to) => tx(['projects', 'maps'], 'readwrite', (projects, maps) => {
    if (to) projects.put(project); else projects.delete(project.id);
    for (const m of inside) maps.put({ ...m, project: to });
  });
  await move(null);
  return () => move(project.id);
}

// Images ----------------------------------------------------------------------

export const putImage = (id, blob) => put('images', { id, blob, at: Date.now() });
export const getImage = async (id) => (await get('images', id))?.blob ?? null;

/** Drop pictures no map uses any more. Recent ones stay, so undo and other tabs keep working. */
export async function sweepImages(idsOf) {
  const [docs, images] = await Promise.all([all('docs'), all('images')]);
  const used = new Set(docs.flatMap((d) => [...idsOf(d)]));
  const old = images.filter((i) => !used.has(i.id) && i.at < Date.now() - 864e5);
  if (old.length) await tx(['images'], 'readwrite', (s) => { old.forEach((i) => s.delete(i.id)); });
}

// Small synchronous things ----------------------------------------------------

/** A closing tab cannot wait for the database, so the latest map is also left here. */
export function leaveDraft(doc) {
  try { localStorage.setItem(DRAFT, JSON.stringify({ at: Date.now(), doc })); } catch { /* Full: the database save still runs. */ }
}
export const clearDraft = () => localStorage.removeItem(DRAFT);

export const getPref = (name, fallback) => {
  try { return JSON.parse(localStorage.getItem(`rootling:${name}`)) ?? fallback; } catch { return fallback; }
};
export const setPref = (name, value) => localStorage.setItem(`rootling:${name}`, JSON.stringify(value));

const SETTINGS = { theme: (v) => v === 'light' || v === 'dark', accent: isHex, colors: (v) => Array.isArray(v) && v.length === 8 && v.every(isHex), advanced: (v) => typeof v === 'boolean', outline: (v) => typeof v === 'boolean' };
export const getSettings = () => Object.fromEntries(Object.keys(SETTINGS).map((k) => [k, getPref(k, null)]).filter(([, v]) => v !== null));
/** Take settings from a backup, except those already chosen here. */
export function fillSettings(raw) {
  for (const [key, ok] of Object.entries(SETTINGS)) if (ok(raw?.[key]) && getPref(key, null) === null) setPref(key, raw[key]);
}

/** Bring in a draft left by a closed tab, and maps saved by the first version in localStorage. */
export async function recover() {
  const draft = getPref('draft', null);
  if (draft?.doc) {
    const meta = await getMeta(draft.doc.id);
    if (!meta || meta.at < draft.at) await saveMap(normalize(draft.doc));
    clearDraft();
  }
  for (const key of Object.keys(localStorage).filter((k) => k.startsWith('rootling:map:'))) {
    try {
      const doc = normalize(JSON.parse(localStorage.getItem(key)));
      if (!await getMeta(doc.id)) await saveMap(doc);
      localStorage.removeItem(key);
    } catch { /* Leave an unreadable entry where it is. */ }
  }
  localStorage.removeItem('rootling:index');
  localStorage.removeItem('rootling:last');
}
