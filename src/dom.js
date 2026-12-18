// The one helper used to build interface elements.
export function h(tag, props = {}, ...kids) {
  const el = document.createElement(tag);
  for (const [key, value] of Object.entries(props)) {
    if (value === undefined || value === null) continue;
    if (key.startsWith('on')) el.addEventListener(key.slice(2), value);
    else if (key === 'vars') for (const [k, v] of Object.entries(value)) el.style.setProperty(k, v);
    else if (key === 'data') Object.assign(el.dataset, value);
    else if (key in el) el[key] = value;
    else el.setAttribute(key, value);
  }
  el.append(...kids.flat().filter((k) => k !== null && k !== undefined));
  return el;
}

/** A row of buttons where one is on. Items are [value, label, html?]. `named` writes the label under the picture. */
export function choices(name, items, now, pick, { named = false } = {}) {
  return h('div', { className: named ? 'choices named' : 'choices', role: 'group', ariaLabel: name }, items.map(([value, label, html]) => h('button', {
    type: 'button', ariaLabel: label, ariaPressed: String(value === now), innerHTML: html ? `${html}${named ? `<span>${label}</span>` : ''}` : label,
    data: { key: `${name}:${value}`, ...(html && !named ? { tip: label } : {}) }, onclick: () => pick(value),
  })));
}

/** True while a colour picker is open and changing. Redrawing then would close it. */
export const tint = { busy: false, done: () => {} };

/** A round colour button. */
export const swatch = (name, hex, on, pick, key) => h('button', {
  type: 'button', ariaLabel: name, ariaPressed: String(on), vars: { '--branch': hex }, data: { tip: name, key: key ?? `swatch:${hex}` }, onclick: pick,
});

/** A round button that opens the colour picker. `pick(hex, merge)` runs on every change. */
export function well(name, hex, on, pick, key) {
  let merge = null;
  const input = h('input', { type: 'color', value: hex, ariaLabel: name, data: { key: key ?? `well:${name}` } });
  const el = h('label', { className: on ? 'well on' : 'well', vars: { '--branch': hex }, data: { tip: name } }, input);
  const run = () => {
    merge ??= `tint:${Math.random()}`;
    el.classList.add('on');
    el.style.setProperty('--branch', input.value);
    pick(input.value, merge);
  };
  input.addEventListener('input', () => { tint.busy = true; run(); });
  const end = () => { if (tint.busy) { tint.busy = false; tint.done(); } };
  input.addEventListener('change', () => { run(); tint.busy = true; end(); });
  // A picker can be dismissed without a last change.
  input.addEventListener('blur', end);
  return el;
}

/** Swap an element for a text field until Enter, Escape or a click elsewhere. */
export function renameInPlace(el, value, done) {
  const input = h('input', { className: 'rename', value, ariaLabel: 'Name', autocomplete: 'off' });
  let open = true;
  const close = (keep) => {
    if (!open) return;
    open = false;
    const name = input.value.trim();
    input.replaceWith(el);
    if (keep && name && name !== value) done(name);
  };
  input.addEventListener('blur', () => close(true));
  input.addEventListener('keydown', (e) => {
    e.stopPropagation();
    if (e.key === 'Enter' && !e.isComposing) close(true);
    if (e.key === 'Escape') close(false);
  });
  el.replaceWith(input);
  input.focus();
  input.select();
}
