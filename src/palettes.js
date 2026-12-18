// Colours live in JS so the screen, the previews and the picture exports always agree.
const SETS = {
  bright: ['#2f5fe0', '#d03e32', '#0a7a83', '#bd3387', '#7549cc', '#b4521a', '#1b7c43', '#8c5e00'],
  harbour: ['#1f5f8b', '#0f7a75', '#4c5fbf', '#a0522d', '#356859', '#6a4c93', '#2b6cb0', '#8c4a5e'],
  ember: ['#b3401f', '#8f5a00', '#a3324f', '#6f6216', '#8a3b12', '#7b3f77', '#9c4a3c', '#5d6b1e'],
  ink: Array(8).fill('#43464f'),
};
// Mixing with white dulls a colour, so the default set has its own dark version.
const DARK = { bright: ['#86a6ff', '#ff9182', '#5fd0cb', '#f78fc8', '#b9a0ff', '#ffac70', '#78d293', '#f0c552'] };

export const THEMES = {
  light: { canvas: '#f6f6f7', panel: '#ffffff', ink: '#1b1c20', root: '#1b1c20', onRoot: '#ffffff', loose: '#5d5f68', link: '#52555e' },
  dark: { canvas: '#141518', panel: '#1e2024', ink: '#ecedf0', root: '#f2f3f5', onRoot: '#1b1c20', loose: '#a3a6b0', link: '#adb0ba' },
};

/** The app's own colour: start panel, logo and selection. The first one is the default. */
export const ACCENTS = [['Blue', '#2349d6'], ['Teal', '#0b6b74'], ['Plum', '#8a2c66'], ['Coral', '#d8432f'], ['Amber', '#ffc23d'], ['Graphite', '#2b2d33']];

export const isHex = (v) => typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v);

const parts = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
const mix = (hex, to, amount) => `#${parts(hex).map((c) => Math.round(c + (to - c) * amount).toString(16).padStart(2, '0')).join('')}`;

export function contrast(a, b) {
  const light = (hex) => parts(hex)
    .map((c) => c / 255)
    .map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4))
    .reduce((sum, c, i) => sum + c * [0.2126, 0.7152, 0.0722][i], 0);
  const [x, y] = [light(a), light(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
}

/** White or near-black text, whichever reads better on this colour. */
export const onColor = (hex) => (contrast(hex, '#ffffff') >= contrast(hex, '#121316') ? '#ffffff' : '#121316');

/** A chosen colour stays exactly as chosen unless it would disappear into the canvas. */
export function clear(hex, theme, least = theme === 'dark' ? 2 : 1.3, on = THEMES[theme].canvas) {
  let out = hex;
  for (let i = 0; i < 40 && contrast(out, on) < least; i += 1) out = mix(out, theme === 'dark' ? 255 : 0, 0.08);
  return out;
}

/** The eight colours a palette starts from, before any theme is applied. */
export const baseColors = (doc) => [...(doc.palette === 'custom' ? doc.colors : SETS[doc.palette]) ?? SETS.bright];

export function swatches(palette, theme, own) {
  if (palette === 'custom' && own) return own.map((hex) => clear(hex, theme));
  if (theme === 'dark') return DARK[palette] ?? (SETS[palette] ?? SETS.bright).map((hex) => mix(hex, 255, 0.42));
  return SETS[palette] ?? SETS.bright;
}

/** Resolve the branch colour of every topic: its own, else the nearest ancestor's. */
export function colorsFor(doc, theme) {
  const set = swatches(doc.palette, theme, doc.colors);
  const out = new Map();
  const visit = (node, inherited) => {
    const color = typeof node.color === 'string' ? clear(node.color, theme) : set[node.color] ?? inherited;
    out.set(node.id, color);
    for (const child of node.children) visit(child, color);
  };
  visit(doc.root, THEMES[theme].loose);
  for (const f of doc.floating) visit(f, THEMES[theme].loose);
  return out;
}

/** The logo in the app's colour, as an address an <img> can use. */
export function logo(accent) {
  const on = onColor(accent);
  const [a, b, c] = accentTones(accent);
  return `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="15" fill="${accent}"/><g fill="none" stroke-linecap="round"><path d="M32 50V34" stroke="${on}" stroke-width="6"/><path d="M32 36C32 24 16 28 15 15" stroke="${a}" stroke-width="5"/><path d="M32 36c0-12 16-8 17-21" stroke="${b}" stroke-width="5"/><path d="M32 34V17" stroke="${c}" stroke-width="5"/></g></svg>`)}`;
}

/** Four branch colours that show on the app's colour. */
export const accentTones = (accent) => (onColor(accent) === '#ffffff' ? ['#ffd166', '#ffab9b', '#8fe3d4', '#ffb8de'] : ['#8a3200', '#a81f45', '#075a61', '#50309c']);
