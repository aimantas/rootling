// Turns keyboard events into names such as "Mod+Shift+Z", the same on every keyboard layout.
export const isMac = /Mac|iPhone|iPad/.test(globalThis.navigator?.platform ?? '');

const PLACES = { Slash: '/', Backslash: '\\', Minus: '-', Equal: '=', NumpadAdd: '=', NumpadSubtract: '-' };

/** Does this key put a character in the text? */
export const types = (e) => e.keyCode === 229 || (e.key.length === 1 && ((!e.metaKey && !e.ctrlKey && !e.altKey) || (!isMac && e.getModifierState?.('AltGraph') === true)));

export function comboOf(e) {
  // On Windows and Linux, AltGr types a character but also reports Ctrl and Alt.
  const typing = !isMac && e.getModifierState?.('AltGraph');
  const mod = !typing && (isMac ? e.metaKey : e.ctrlKey);
  const alt = !typing && e.altKey;
  let key = e.key === ' ' ? 'Space' : e.key;
  if (mod || alt) {
    const digit = e.code?.match(/^(?:Digit|Numpad)(\d)$/);
    const letter = e.code?.match(/^Key([A-Z])$/);
    if (digit) [, key] = digit;
    else if (PLACES[e.code]) key = PLACES[e.code];
    else if (/^[a-z]$/i.test(key)) key = key.toUpperCase();
    else if (letter) [, key] = letter;
  }
  return [mod && 'Mod', alt && 'Alt', e.shiftKey && 'Shift', key].filter(Boolean).join('+');
}

const MAC = { Mod: '⌘', Alt: '⌥', Shift: '⇧', Backspace: '⌫', Escape: 'esc' };
const PC = { Mod: 'Ctrl', Escape: 'Esc' };
const ARROWS = { ArrowUp: '↑', ArrowDown: '↓', ArrowLeft: '←', ArrowRight: '→', Arrows: '↑ ↓ ← →', '=': '+', '-': '−' };

/** ["⌘", "Z"] on a Mac, ["Ctrl", "Z"] elsewhere. */
export const keycaps = (combo) => combo.split('+').map((k) => ({ ...ARROWS, ...(isMac ? MAC : PC) })[k] ?? k);
