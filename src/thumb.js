// Small pictures of maps for the library and the template picker, drawn without the editor.
import { layoutDoc } from './layout.js';
import { branch } from './geometry.js';
import { THEMES, colorsFor, onColor } from './palettes.js';
import { escapeXml as esc } from './io.js';
import { walkDoc } from './model.js';

const SIZE = { root: 21, main: 16, float: 15.5, sub: 14.5 };
let pen = null;

export function thumbnail(doc, theme) {
  pen ??= document.createElement('canvas').getContext('2d');
  const tones = THEMES[theme];
  const colors = colorsFor(doc, theme);
  const plain = doc.root.color == null;
  const info = new Map();
  walkDoc(doc, (node, parent, depth, tree) => {
    const kind = depth === 0 ? (tree === doc.root ? 'root' : 'float') : depth === 1 && tree === doc.root ? 'main' : 'sub';
    pen.font = `600 ${SIZE[kind]}px system-ui, sans-serif`;
    const text = node.text.split('\n')[0].slice(0, 34);
    const pad = kind === 'root' ? [48, 28] : kind === 'sub' ? [14, 9] : [28, 16];
    info.set(node.id, {
      text, kind, image: node.image,
      w: Math.max(pen.measureText(text).width, node.image?.w ?? 0) + pad[0],
      h: (text || !node.image ? SIZE[kind] * 1.32 : 0) + (node.image ? node.image.h + 6 : 0) + pad[1],
    });
  });
  const { boxes, bounds } = layoutDoc(doc, (id) => info.get(id));
  const out = [];
  for (const b of boxes.values()) {
    if (!b.parent) continue;
    const s = branch(boxes.get(b.parent), b, doc.line);
    out.push(s.filled ? `<path d="${s.d}" fill="${colors.get(b.id)}"/>` : `<path d="${s.d}" fill="none" stroke="${colors.get(b.id)}" stroke-width="2.5"/>`);
  }
  for (const b of boxes.values()) {
    const { text, kind, image } = info.get(b.id);
    const color = colors.get(b.id);
    const solid = (kind === 'root' || kind === 'main') && (b.shape === 'box' || b.shape === 'pill');
    if (b.shape === 'line') out.push(`<path d="M${b.x} ${b.y + b.h - 1}h${b.w}" stroke="${color}" stroke-width="2.5"/>`);
    else if (b.shape !== 'plain') out.push(`<rect x="${b.x + 1}" y="${b.y + 1}" width="${b.w - 2}" height="${b.h - 2}" rx="${b.shape === 'pill' ? b.h / 2 : 12}" fill="${kind === 'root' && plain ? tones.root : solid ? color : tones.canvas}"${solid ? '' : ` stroke="${color}" stroke-width="2"`}/>`);
    if (image) out.push(`<rect x="${b.x + (b.w - image.w) / 2}" y="${b.y + 6}" width="${image.w}" height="${image.h}" rx="8" fill="${color}" opacity=".35"/>`);
    if (text) out.push(`<text x="${b.x + b.w / 2}" y="${image ? b.y + b.h - 10 : b.y + b.h / 2 + SIZE[kind] * 0.35}" text-anchor="middle" font-size="${SIZE[kind]}" font-weight="600" fill="${kind === 'root' && solid && plain ? tones.onRoot : solid ? onColor(color) : tones.ink}">${esc(text)}</text>`);
  }
  // A lone topic should not fill the whole card.
  const w = Math.max(bounds.w + 60, 420);
  const h = Math.max(bounds.h + 60, 260);
  return `<svg class="thumb" viewBox="${bounds.x + bounds.w / 2 - w / 2} ${bounds.y + bounds.h / 2 - h / 2} ${w} ${h}" aria-hidden="true">${out.join('')}</svg>`;
}
