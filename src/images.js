// Recognises, shrinks, stores and serves pictures.
import { getImage, putImage } from './storage.js';
import { uid } from './model.js';

const LIMIT = 1600;
const HEAVY = 1.5e6;
const SHOWN = 220;

/** Work out the picture type from the file's own bytes, since names and types are often missing. */
export async function sniff(blob) {
  const bytes = new Uint8Array(await blob.slice(0, 4096).arrayBuffer());
  // One character per byte. TextDecoder has no true Latin-1 and would change the PNG signature.
  const text = String.fromCharCode(...bytes);
  if (text.startsWith('\x89PNG')) return 'image/png';
  if (text.startsWith('\xff\xd8\xff')) return 'image/jpeg';
  if (text.startsWith('GIF8')) return 'image/gif';
  if (text.startsWith('RIFF') && text.slice(8, 12) === 'WEBP') return 'image/webp';
  if (text.startsWith('BM') && text.slice(6, 10) === '\0\0\0\0') return 'image/bmp';
  if (text.slice(4, 8) === 'ftyp') {
    if (/avi[fs]/.test(text.slice(8, 32))) return 'image/avif';
    if (/hei[cxfs]|mif1/.test(text.slice(8, 32))) return 'image/heic';
  }
  return startsSvg(text.replace(/^\xef\xbb\xbf/, '')) ? 'image/svg+xml' : null;
}

/** Skip the declaration, comments and doctype one at a time, then look for the drawing itself. */
function startsSvg(text) {
  let rest = text.trimStart();
  for (;;) {
    const doctype = /^<!doctype svg[^>[]*(\[?)/i.exec(rest);
    const close = rest.startsWith('<?') ? '?>' : rest.startsWith('<!--') ? '-->' : doctype ? (doctype[1] ? ']>' : '>') : null;
    if (!close) return /^<svg[\s>]/i.test(rest);
    const at = rest.indexOf(close);
    if (at < 0) return false;
    rest = rest.slice(at + close.length).trimStart();
  }
}

async function decode(blob) {
  const url = URL.createObjectURL(blob);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    return { img, w: img.naturalWidth || 300, h: img.naturalHeight || 200 };
  } finally {
    URL.revokeObjectURL(url);
  }
}

async function shrink(img, w, h, type) {
  const scale = Math.min(1, LIMIT / Math.max(w, h));
  const canvas = Object.assign(document.createElement('canvas'), { width: Math.round(w * scale), height: Math.round(h * scale) });
  canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
  const encode = (t) => new Promise((done) => { canvas.toBlob(done, t, 0.86); });
  const webp = await encode('image/webp');
  return webp?.type === 'image/webp' ? webp : encode(type === 'image/jpeg' ? type : 'image/png');
}

/** A name made from the picture's bytes, so the same picture is stored once. */
export async function nameOf(blob) {
  if (!globalThis.crypto?.subtle) return uid() + uid();
  const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', await blob.arrayBuffer()));
  return [...hash.slice(0, 12)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/** Store a picture and return what a topic needs to show it: { id, w, h }. */
export async function addImage(file) {
  const type = await sniff(file);
  const name = file.name || 'That file';
  if (!type) throw new Error(`${name} is not a picture.`);
  let blob = file.slice(0, file.size, type);
  let pic;
  try { pic = await decode(blob); } catch { throw new Error(`This browser cannot show ${name}. Save it as PNG or JPEG first.`); }
  const { img, w, h } = pic;
  const still = type !== 'image/gif' && type !== 'image/svg+xml';
  if (still && (Math.max(w, h) > LIMIT || blob.size > HEAVY || type === 'image/bmp' || type === 'image/heic')) blob = await shrink(img, w, h, type) ?? blob;
  const id = await nameOf(blob);
  await putImage(id, blob);
  const shown = Math.min(1, SHOWN / w, (SHOWN * 1.2) / h);
  return { id, w: Math.max(16, Math.round(w * shown)), h: Math.max(16, Math.round(h * shown)) };
}

const urls = new Map();
/** A link an <img> can use, or null when the picture is missing. */
export function imageUrl(id) {
  // A drawing can hold scripts. As a data: link it cannot reach this site's maps, even when opened on its own.
  const link = (blob) => blob && (blob.type === 'image/svg+xml' ? asDataUrl(blob) : URL.createObjectURL(blob));
  if (!urls.has(id)) urls.set(id, getImage(id).then(link).catch(() => null));
  return urls.get(id);
}

const asDataUrl = (blob) => new Promise((done, fail) => {
  const reader = new FileReader();
  reader.onload = () => done(reader.result);
  reader.onerror = () => fail(reader.error);
  reader.readAsDataURL(blob);
});

export async function dataUrl(id) {
  const blob = await getImage(id);
  return blob && asDataUrl(blob);
}

/** Turn an embedded data: picture back into a file. */
export function fromDataUrl(url) {
  const m = /^data:(image\/[\w.+-]+);base64,([A-Za-z0-9+/=\s]+)$/.exec(url);
  if (!m) return null;
  return new Blob([Uint8Array.from(atob(m[2]), (c) => c.charCodeAt(0))], { type: m[1] });
}
