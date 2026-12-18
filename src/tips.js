// Tooltips for anything with data-tip, with the shortcut from data-keys when there is one.
import { h } from './dom.js';
import { keycaps } from './keys.js';

export const caps = (combo) => h('span', { className: 'caps' }, keycaps(combo).map((k) => h('kbd', {}, k)));

export function setupTips() {
  // A popover sits above dialogs and menus, which an ordinary element cannot.
  const tip = h('div', { id: 'tip', role: 'tooltip', popover: 'manual' });
  document.body.append(tip);
  let timer = 0;
  let owner = null;
  let closed = 0;

  function show(el) {
    if (!el.isConnected || !el.dataset.tip) return;
    owner = el;
    tip.replaceChildren(el.dataset.tip, ...(el.dataset.keys ? [caps(el.dataset.keys)] : []));
    tip.showPopover();
    const [r, t] = [el.getBoundingClientRect(), tip.getBoundingClientRect()];
    const above = r.bottom + t.height + 16 > innerHeight;
    tip.style.left = `${Math.max(8, Math.min(innerWidth - t.width - 8, r.left + r.width / 2 - t.width / 2))}px`;
    tip.style.top = `${above ? r.top - t.height - 9 : r.bottom + 9}px`;
  }
  function hide() {
    clearTimeout(timer);
    if (!owner) return;
    owner = null;
    closed = performance.now();
    tip.hidePopover();
  }
  const find = (e) => e.target.closest?.('[data-tip]');

  document.addEventListener('pointerover', (e) => {
    const el = find(e);
    if (el === owner && el) return;
    hide();
    // After the first one, moving along a toolbar shows the next at once.
    if (el && e.pointerType !== 'touch' && !e.buttons) timer = setTimeout(show, performance.now() - closed < 300 ? 0 : 350, el);
  });
  document.documentElement.addEventListener('pointerleave', hide);
  document.addEventListener('focusin', (e) => {
    const el = find(e);
    if (el?.matches(':focus-visible')) { hide(); show(el); }
  });
  document.addEventListener('focusout', hide);
  for (const kind of ['pointerdown', 'keydown', 'wheel']) document.addEventListener(kind, hide, { capture: true, passive: true });
}
