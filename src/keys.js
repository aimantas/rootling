// Turns keyboard events into names such as "Mod+Shift+Z", the same on every keyboard layout.
export const isMac = /Mac|iPhone|iPad/.test(globalThis.navigator?.platform ?? '');

const PLACES = { Slash: '/', Backslash: '\\', Minus: '-', Equal: '=', NumpadAdd: '=', NumpadSubtract: '-' };

export function comboOf(e) {
  const mod = isMac ? e.metaKey : e.ctrlKey;
  let key = e.key === ' ' ? 'Space' : e.key;
  if (mod || e.altKey) {
    const digit = e.code?.match(/^(?:Digit|Numpad)(\d)$/);
    const letter = e.code?.match(/^Key([A-Z])$/);
    if (digit) [, key] = digit;
    else if (PLACES[e.code]) key = PLACES[e.code];
    else if (/^[a-z]$/i.test(key)) key = key.toUpperCase();
    else if (letter) [, key] = letter;
  }
  return [mod && 'Mod', e.altKey && 'Alt', e.shiftKey && 'Shift', key].filter(Boolean).join('+');
}

const MAC = { Mod: '⌘', Alt: '⌥', Shift: '⇧', Backspace: '⌫', Escape: 'esc' };
const PC = { Mod: 'Ctrl', Escape: 'Esc' };
const ARROWS = { ArrowUp: '↑', ArrowDown: '↓', ArrowLeft: '←', ArrowRight: '→', Arrows: '↑ ↓ ← →', '=': '+', '-': '−' };

/** ["⌘", "Z"] on a Mac, ["Ctrl", "Z"] elsewhere. */
export const keycaps = (combo) => combo.split('+').map((k) => ({ ...ARROWS, ...(isMac ? MAC : PC) })[k] ?? k);
