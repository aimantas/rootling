// Maps, projects and images live in this browser's IndexedDB.
// `maps` holds what the library lists, `docs` the full maps, `images` the picture files.
// Every save gives a map a new `rev`. A tab that saves says which one it started from, so two tabs cannot overwrite each other.
import { normalize, uid } from './model.js';
import { isHex } from './palettes.js';

const STORES = ['maps', 'docs', 'projects', 'images'];
const DAY = 864e5;

let opening = null;
function open() {
  opening ??= new Promise((done, fail) => {
    const req = indexedDB.open('rootling', 1);
    req.onupgradeneeded = () => STORES.forEach((name) => req.result.createObjectStore(name, { keyPath: 'id' }));
    req.onsuccess = () => {
      // Some browsers close the database of a tab in the background. The next call opens it again.
      req.result.onclose = () => { opening = null; };
      done(req.result);
    };
    req.onerror = () => fail(req.error);
  }).catch((error) => { opening = null; throw error; });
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

// Other tabs ------------------------------------------------------------------

let channel = null;
const line = () => { channel ??= globalThis.BroadcastChannel ? new BroadcastChannel('rootling') : { postMessage() {} }; return channel; };
/** Hear about a map that another tab saved, { id }, or deleted, { id, gone }. */
export const onChange = (fn) => { line().onmessage = ({ data }) => { if (data?.id) fn(data); }; };

// Maps ------------------------------------------------------------------------

export const listMaps = async () => (await all('maps')).sort((a, b) => b.at - a.at);
export const getMeta = (id) => get('maps', id);

export async function loadMap(id) {
  const raw = await get('docs', id);
  return raw && normalize(raw);
}

const both = (maps, docs, id) => {
  const [m, d] = [maps.get(id), docs.get(id)];
  return { get result() { return [m.result, d.result]; } };
};

/** A map together with the revision it is at, for editing. */
export async function openMap(id) {
  const [meta, raw] = await tx(['maps', 'docs'], 'readonly', (maps, docs) => both(maps, docs, id));
  return raw ? { doc: normalize(raw), rev: meta?.rev ?? null } : null;
}

/**
 * Save a map. Its project and other library details are kept unless `extra` changes them.
 * Returns { rev }. With `base`, the revision the changes were made on, nothing is written when the
 * stored map has moved on, and the result is { clash: { rev, doc } }, with doc null if it was deleted.
 */
export async function saveMap(doc, extra = {}, base = undefined) {
  keep();
  const copy = JSON.parse(JSON.stringify(doc));
  const rev = uid();
  let clash = null;
  await tx(['maps', 'docs'], 'readwrite', (maps, docs) => {
    const old = maps.get(copy.id);
    old.onsuccess = () => {
      const meta = old.result;
      if (base !== undefined && (!meta || (meta.rev ?? null) !== base)) {
        clash = { rev: meta?.rev ?? null, doc: null };
        const now = docs.get(copy.id);
        now.onsuccess = () => { if (meta) clash.doc = now.result ?? null; };
        return;
      }
      const at = Date.now();
      docs.put(copy);
      maps.put({ project: null, template: false, created: at, ...meta, id: copy.id, title: copy.title, at, ...extra, rev });
    };
  });
  if (clash) return { clash };
  line().postMessage({ id: copy.id });
  return { rev };
}

/** Do two stored maps hold the same thing? */
export const same = (a, b) => JSON.stringify(normalize(a)) === JSON.stringify(normalize(b));

export const patchMap = (id, patch) => tx(['maps'], 'readwrite', (maps) => {
  const old = maps.get(id);
  old.onsuccess = () => { if (old.result) maps.put({ ...old.result, ...patch }); };
});

export async function renameMap(id, title) {
  await tx(['docs', 'maps'], 'readwrite', (docs, maps) => {
    const [d, m] = [docs.get(id), maps.get(id)];
    m.onsuccess = () => {
      if (!d.result || !m.result) return;
      docs.put({ ...d.result, title });
      maps.put({ ...m.result, title, at: Date.now(), rev: uid() });
    };
  });
  line().postMessage({ id });
}

/** Delete a map and return what is needed to bring it back. */
export async function deleteMap(id) {
  const [meta, doc] = await tx(['maps', 'docs'], 'readwrite', (maps, docs) => {
    const old = both(maps, docs, id);
    maps.delete(id);
    docs.delete(id);
    return old;
  });
  line().postMessage({ id, gone: true });
  return async () => {
    if (!meta || !doc) return;
    await tx(['maps', 'docs'], 'readwrite', (maps, docs) => { maps.put(meta); docs.put(doc); });
    line().postMessage({ id });
  };
}

/** Add maps, projects and pictures from a backup in one go: all of it or none of it. */
export const addAll = ({ maps, projects, images }) => tx(STORES, 'readwrite', (m, d, p, i) => {
  for (const { doc, ...meta } of maps) {
    d.put(doc);
    m.put({ ...meta, id: doc.id, title: doc.title, rev: uid() });
  }
  for (const project of projects) p.put(project);
  for (const { id, blob } of images) i.put({ id, blob, at: Date.now() });
});

// Projects --------------------------------------------------------------------

export const listProjects = async () => (await all('projects')).sort((a, b) => a.created - b.created);
export const saveProject = (project) => put('projects', project);

/** Delete a project but keep its maps. Returns a function that restores both. */
export async function deleteProject(project) {
  const inside = [];
  await tx(['projects', 'maps'], 'readwrite', (projects, maps) => {
    projects.delete(project.id);
    const every = maps.getAll();
    every.onsuccess = () => {
      for (const m of every.result.filter((x) => x.project === project.id)) {
        inside.push(m.id);
        maps.put({ ...m, project: null });
      }
    };
  });
  return () => tx(['projects', 'maps'], 'readwrite', (projects, maps) => {
    projects.put(project);
    for (const id of inside) {
      const now = maps.get(id);
      // A map that was deleted or filed elsewhere in the meantime stays as it is.
      now.onsuccess = () => { if (now.result && !now.result.project) maps.put({ ...now.result, project: project.id }); };
    }
  });
}

// Images ----------------------------------------------------------------------

export const putImage = (id, blob) => put('images', { id, blob, at: Date.now() });
export const getImage = async (id) => (await get('images', id))?.blob ?? null;

/** Drop pictures that no map has used for a week, so that undo and restoring a map keep working. */
export const sweepImages = (idsOf) => tx(['docs', 'images'], 'readwrite', (docs, images) => {
  const every = docs.getAll();
  every.onsuccess = () => {
    const used = new Set(every.result.flatMap((d) => [...idsOf(d)]));
    const stored = images.getAll();
    stored.onsuccess = () => {
      for (const i of stored.result) {
        if (used.has(i.id)) { if (i.loose) images.put({ ...i, loose: 0 }); }
        else if (!i.loose) images.put({ ...i, loose: Date.now() });
        else if (i.loose < Date.now() - 7 * DAY) images.delete(i.id);
      }
    };
  };
});

// Small synchronous things ----------------------------------------------------

// Where localStorage is blocked or full, preferences last as long as the tab.
const memory = new Map();
const read = (key) => {
  if (memory.has(key)) return memory.get(key);
  try { return localStorage.getItem(key); } catch { return null; }
};
const write = (key, text) => {
  try { localStorage.setItem(key, text); memory.delete(key); } catch { memory.set(key, text); }
};
const drop = (key) => { try { localStorage.removeItem(key); } catch { /* Nothing was stored. */ } };

export const getPref = (name, fallback) => {
  try { return JSON.parse(read(`rootling:${name}`)) ?? fallback; } catch { return fallback; }
};
export const setPref = (name, value) => write(`rootling:${name}`, JSON.stringify(value));

const SETTINGS = { theme: (v) => v === 'light' || v === 'dark', accent: isHex, colors: (v) => Array.isArray(v) && v.length === 8 && v.every(isHex), advanced: (v) => typeof v === 'boolean', outline: (v) => typeof v === 'boolean' };
export const getSettings = () => Object.fromEntries(Object.keys(SETTINGS).map((k) => [k, getPref(k, null)]).filter(([, v]) => v !== null));
/** Take settings from a backup, except those already chosen here. */
export function fillSettings(raw) {
  for (const [key, ok] of Object.entries(SETTINGS)) if (ok(raw?.[key]) && getPref(key, null) === null) setPref(key, raw[key]);
}

const DRAFT = 'rootling:draft';
const own = `${DRAFT}:${uid()}`;
// Held for as long as this tab lives, so that another tab can tell the draft of a closed tab from one that is still being typed.
globalThis.navigator?.locks?.request(own, () => new Promise(() => {}))?.catch(() => {});
/** A closing tab cannot wait for the database, so its latest map is also left here, under the tab's own name. */
export function leaveDraft(doc, base) {
  try { localStorage.setItem(own, JSON.stringify({ at: Date.now(), base: base ?? null, doc })); } catch { /* Full: the database save still runs. */ }
}
export const clearDraft = () => drop(own);

/** Bring in drafts left by closed tabs, and maps saved by the first version in localStorage. */
export async function recover() {
  const held = await globalThis.navigator?.locks?.query().catch(() => null);
  const live = new Set((held?.held ?? []).map((lock) => lock.name));
  for (const key of Object.keys(localStorage).filter((k) => k.startsWith(DRAFT) && !live.has(k))) {
    let draft = null;
    try { draft = JSON.parse(localStorage.getItem(key)); } catch { /* Unreadable, so there is nothing to bring back. */ }
    if (draft?.doc) {
      const doc = normalize(draft.doc);
      const now = await openMap(doc.id);
      if (!now || now.rev === draft.base || (draft.base === undefined && (await getMeta(doc.id)).at < draft.at)) await saveMap(doc);
      // Another tab saved this map later, so both versions are kept.
      else if (draft.base !== undefined && !same(now.doc, doc)) await saveMap({ ...doc, id: uid(), title: `${doc.title} (recovered)` }, { project: (await getMeta(doc.id)).project });
    }
    drop(key);
  }
  for (const key of Object.keys(localStorage).filter((k) => k.startsWith('rootling:map:'))) {
    try {
      const doc = normalize(JSON.parse(localStorage.getItem(key)));
      if (!await getMeta(doc.id)) await saveMap(doc);
      drop(key);
    } catch { /* Leave an unreadable entry where it is. */ }
  }
  drop('rootling:index');
  drop('rootling:last');
}
