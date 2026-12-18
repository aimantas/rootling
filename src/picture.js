// Exports the map as a standalone SVG, and as PNG by drawing that SVG.
import { branch, relation } from './geometry.js';
import { boundsOf, groupBox } from './layout.js';
import { dataUrl } from './images.js';
import { THEMES, onColor } from './palettes.js';
import { escapeXml as esc } from './io.js';

/** Split a topic's text into the lines the browser actually wrapped it to. */
function wrapped(el, k, part = el.querySelector('.text')) {
  const text = part.firstChild;
  if (!text) return [];
  const home = el.getBoundingClientRect();
  const range = document.createRange();
  const lines = [];
  let at = 0;
  for (const ch of text.data) {
    range.setStart(text, at);
    range.setEnd(text, at += ch.length);
    const r = range.getClientRects()[0];
    if (ch === '\n' || !r) continue;
    const y = (r.top + r.height / 2 - home.top) / k;
    if (!lines.length || y > lines.at(-1).y + 4) lines.push({ x: (r.left - home.left) / k, y, text: '' });
    lines.at(-1).text += ch;
  }
  return lines;
}

export async function toSvg(view) {
  const { boxes } = view.layout;
  const { doc } = view.store;
  const theme = THEMES[view.theme];
  const out = [];
  const groups = view.layout.groups.map((g) => ({ ...groupBox(g, (id) => boxes.get(id)), color: view.colors.get(g.id) }));
  for (const g of groups) out.push(`<rect x="${g.x}" y="${g.y}" width="${g.w}" height="${g.h}" rx="16" fill="${g.color}" fill-opacity=".1" stroke="${g.color}" stroke-opacity=".5" stroke-width="1.5"/>`);
  for (const b of boxes.values()) {
    if (!b.parent) continue;
    const s = branch(boxes.get(b.parent), b, doc.line);
    const c = view.colors.get(b.id);
    out.push(s.filled ? `<path d="${s.d}" fill="${c}"/>` : `<path d="${s.d}" fill="none" stroke="${c}" stroke-width="${b.kind === 'main' ? 4 : 2}" stroke-linecap="round"/>`);
  }
  const extra = [...groups];
  for (const l of doc.links) {
    const [a, b] = [boxes.get(l.from), boxes.get(l.to)];
    if (!a || !b) continue;
    const s = relation(a, b, l.bend);
    extra.push({ x: s.peak.x - 40, y: s.peak.y - 10, w: 80, h: 20 });
    out.push(`<path d="${s.d}" fill="none" stroke="${theme.link}" stroke-width="1.8" stroke-dasharray="5 5"/><path d="${s.arrow}" fill="none" stroke="${theme.link}" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>`);
    if (l.label) out.push(`<text x="${s.peak.x}" y="${s.peak.y + 4}" text-anchor="middle" font-size="12.5" font-weight="600" fill="${theme.link}" stroke="${theme.canvas}" stroke-width="5" paint-order="stroke" stroke-linejoin="round">${esc(l.label)}</text>`);
  }
  for (const b of boxes.values()) {
    const el = view.els.get(b.id);
    const css = getComputedStyle(el);
    const c = view.colors.get(b.id);
    const size = parseFloat(css.fontSize);
    const boxed = b.shape === 'box' || b.shape === 'pill';
    const solid = boxed && (b.kind === 'root' || b.kind === 'main');
    if (boxed) {
      const fill = b.kind === 'root' && doc.root.color == null ? theme.root : solid ? c : theme.canvas;
      out.push(`<rect x="${b.x + 1}" y="${b.y + 1}" width="${b.w - 2}" height="${b.h - 2}" rx="${Math.min(parseFloat(css.borderRadius), b.h / 2)}" fill="${fill}"${solid ? '' : ` stroke="${c}" stroke-width="2"`}/>`);
    } else if (b.shape === 'line') out.push(`<path d="M${b.x} ${b.y + b.h - 1}h${b.w}" stroke="${c}" stroke-width="2" stroke-linecap="round"/>`);
    const ink = solid ? (b.kind === 'root' && doc.root.color == null ? theme.onRoot : onColor(c)) : theme.ink;
    const node = view.store.node(b.id);
    const home = el.getBoundingClientRect();
    const place = (part) => {
      const r = part.getBoundingClientRect();
      const { k } = view.cam;
      return { x: b.x + (r.left - home.left) / k, y: b.y + (r.top - home.top) / k, w: r.width / k, h: r.height / k };
    };
    if (node.image) {
      const url = await dataUrl(node.image.id);
      const p = place(el.querySelector('.pic'));
      if (url) out.push(`<clipPath id="c-${b.id}"><rect x="${p.x}" y="${p.y}" width="${p.w}" height="${p.h}" rx="8"/></clipPath><image href="${url}" x="${p.x}" y="${p.y}" width="${p.w}" height="${p.h}" preserveAspectRatio="xMidYMid slice" clip-path="url(#c-${b.id})"/>`);
    }
    for (const part of el.querySelectorAll('.tag, .due')) {
      const p = place(part);
      const [line] = wrapped(el, view.cam.k, part);
      out.push(`<rect x="${p.x}" y="${p.y}" width="${p.w}" height="${p.h}" rx="${p.h / 2}" fill="${ink}" fill-opacity=".13"/>`);
      if (line) out.push(`<text x="${b.x + line.x}" y="${b.y + line.y + 4.5}" font-size="13" font-weight="600" fill="${ink}">${esc(line.text)}</text>`);
    }
    if (node.progress !== undefined) {
      const p = place(el.querySelector('.ring'));
      const at = `cx="${p.x + p.w / 2}" cy="${p.y + p.h / 2}" r="${p.w * 0.39}" fill="none" stroke="${ink}" stroke-width="3"`;
      const round = 2 * Math.PI * p.w * 0.39;
      out.push(`<circle ${at} opacity=".25"/><circle ${at} stroke-dasharray="${(round * node.progress) / 100} ${round}" transform="rotate(-90 ${p.x + p.w / 2} ${p.y + p.h / 2})"/>`);
    }
    const spots = [...el.querySelectorAll('.check, .priority')].map((m) => ({ priority: m.matches('.priority'), ...place(m) }));
    for (const m of spots) {
      if (m.priority) out.push(`<circle cx="${m.x + m.w / 2}" cy="${m.y + m.w / 2}" r="${m.w / 2}" fill="none" stroke="${ink}" stroke-width="1.5"/><text x="${m.x + m.w / 2}" y="${m.y + m.w / 2 + 4}" font-size="11" font-weight="700" text-anchor="middle" fill="${ink}">${node.priority}</text>`);
      else out.push(`<rect x="${m.x + 1}" y="${m.y + 1}" width="${m.w - 2}" height="${m.w - 2}" rx="4" fill="none" stroke="${ink}" stroke-width="1.6"/>${node.task === 'done' ? `<path d="M${m.x + 4} ${m.y + m.w / 2}l3 3 5-6" fill="none" stroke="${ink}" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>` : ''}`);
    }
    for (const line of wrapped(el, view.cam.k)) {
      out.push(`<text x="${(b.x + line.x).toFixed(1)}" y="${(b.y + line.y + size * 0.35).toFixed(1)}" font-size="${size}" font-weight="${css.fontWeight}"${node.italic ? ' font-style="italic"' : ''} fill="${ink}"${node.task === 'done' ? ' opacity="0.6" text-decoration="line-through"' : ''}>${esc(line.text.trimEnd())}</text>`);
    }
  }
  const area = boundsOf([...boxes.values(), ...extra]);
  const pad = 40;
  const [w, h] = [Math.ceil(area.w + pad * 2), Math.ceil(area.h + pad * 2)];
  const [x, y] = [Math.floor(area.x - pad), Math.floor(area.y - pad)];
  const font = esc(getComputedStyle(view.canvas).fontFamily).replace(/&quot;/g, "'");
  return {
    w, h,
    svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${x} ${y} ${w} ${h}" width="${w}" height="${h}" font-family="${font}"><rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${theme.canvas}"/>${out.join('')}</svg>`,
  };
}

export async function toPng(view) {
  const { svg, w, h } = await toSvg(view);
  const scale = Math.min(2, 12000 / Math.max(w, h));
  const url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }));
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    const canvas = Object.assign(document.createElement('canvas'), { width: Math.round(w * scale), height: Math.round(h * scale) });
    canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
    return await new Promise((done, fail) => { canvas.toBlob((b) => (b ? done(b) : fail(new Error('The picture could not be made.'))), 'image/png'); });
  } finally {
    URL.revokeObjectURL(url);
  }
}
