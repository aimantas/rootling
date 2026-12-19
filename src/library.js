// The shelf of saved maps, grouped into projects, and the template picker.
import { h, renameInPlace } from './dom.js';
import { icon } from './icons.js';
import { TEMPLATES, templateDoc } from './templates.js';
import { thumbnail } from './thumb.js';
import { drawStart } from './start.js';
import { uid } from './model.js';
import { logo } from './palettes.js';
import * as storage from './storage.js';

const $ = (sel) => document.querySelector(sel);
const DRAG = 'application/x-rootling-map';

function ago(at) {
  const days = Math.round((new Date().setHours(0, 0, 0, 0) - new Date(at).setHours(0, 0, 0, 0)) / 864e5);
  if (days < 7) return new Intl.RelativeTimeFormat(undefined, { numeric: 'auto' }).format(-days, 'day');
  return new Date(at).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
}

export function createLibrary({ app, view, toast }) {
  const home = $('#home');
  const menu = $('#card-menu');
  let project = null;
  let atStart = true;
  let projects = [];
  let maps = [];

  // Thumbnails are drawn when their card scrolls into view.
  const seen = new IntersectionObserver((entries) => {
    for (const e of entries.filter((x) => x.isIntersecting)) {
      seen.unobserve(e.target);
      storage.loadMap(e.target.dataset.map).then((doc) => { if (doc) e.target.innerHTML = thumbnail(doc, view.theme); }, () => {});
    }
  }, { rootMargin: '200px' });

  async function refresh() {
    // A name being typed would be lost in a redraw.
    if (home.querySelector('.rename')) return;
    [maps, projects] = await Promise.all([storage.listMaps(), storage.listProjects()]).catch(() => [[], []]);
    if (!projects.some((p) => p.id === project)) project = null;
    draw();
  }

  /** Switch between the start screen ('start'), all maps (null) and one project (its id). */
  function go(place) {
    atStart = place === 'start';
    project = atStart ? null : place;
    $('#shelf-search').value = '';
    draw();
    (atStart ? $('#start') : $('#shelf')).scrollTop = 0;
  }

  async function addProject(name) {
    const id = uid();
    await storage.saveProject({ id, name, created: Date.now() });
    await refresh();
    go(id);
  }

  function projectCard(p) {
    const inside = maps.filter((m) => m.project === p.id && !m.template);
    const pics = inside.slice(0, 3).map((m) => {
      const pic = h('span', { className: 'pic', data: { map: m.id } });
      seen.observe(pic);
      return pic;
    });
    return h('button', { type: 'button', className: 'card project', onclick: () => go(p.id) },
      h('span', { className: 'pics' }, pics.length ? pics : h('span', { className: 'pic empty', innerHTML: icon('folder') })),
      h('span', { className: 'about' }, h('strong', {}, p.name), h('small', {}, `${inside.length} ${inside.length === 1 ? 'map' : 'maps'}`)));
  }

  function draw() {
    const own = maps.filter((m) => !m.template);
    const count = (id) => own.filter((m) => m.project === id).length;
    const tab = (id, name, total, picture) => {
      const b = h('button', { type: 'button', onclick: () => go(id) }, h('span', { className: 'glyph', innerHTML: icon(picture) }), h('span', { className: 'label' }, name), total === null ? null : h('small', {}, String(total)));
      if (id === (atStart ? 'start' : project)) b.setAttribute('aria-current', 'true');
      if (picture === 'folder') b.classList.add('folder');
      if (id === 'start') return b;
      b.addEventListener('dragover', (e) => {
        if (!e.dataTransfer.types.includes(DRAG)) return;
        e.preventDefault();
        b.classList.add('receiving');
      });
      b.addEventListener('dragleave', () => b.classList.remove('receiving'));
      b.addEventListener('drop', (e) => {
        const map = e.dataTransfer.getData(DRAG);
        if (map) { e.preventDefault(); e.stopPropagation(); move(map, id); }
      });
      return b;
    };
    // On a phone one menu stands in for the project tabs.
    const places = h('select', { className: 'places', ariaLabel: 'Projects', onchange: () => go(places.value) },
      h('option', { value: '', disabled: true, hidden: true }, 'Projects'), projects.map((p) => h('option', { value: p.id }, p.name)));
    places.value = project ?? '';
    places.classList.toggle('on', Boolean(project));
    const add = h('button', { type: 'button', className: 'add', innerHTML: `${icon('plus')}<span>New project</span>` });
    add.addEventListener('click', () => renameInPlace(add, '', addProject));
    $('#projects').replaceChildren(
      h('div', { className: 'brand' }, h('img', { className: 'logo', src: logo(app.accent), alt: '', width: 28, height: 28 }), 'Rootling'),
      tab('start', 'Home', null, 'home'), tab(null, 'All maps', own.length, 'grid'),
      h('h2', {}, 'Projects'), ...projects.map((p) => tab(p.id, p.name, count(p.id), 'folder')), ...(projects.length ? [places] : []), add,
      h('button', { type: 'button', className: 'look', ariaLabel: 'Appearance', popovertarget: 'look' }, h('span', { className: 'glyph', innerHTML: icon('style') }), h('span', { className: 'label' }, 'Appearance')),
    );
    $('#start').hidden = !atStart;
    $('#shelf').hidden = atStart;
    seen.disconnect();
    if (atStart) {
      drawStart({ host: $('#start'), app, maps, projects, card, tile, projectCard, newProject: () => add.click(), go, pick });
      return;
    }

    const here = projects.find((p) => p.id === project);
    const title = h('h1', {}, here?.name ?? 'All maps');
    $('#shelf-title').replaceChildren(title, ...(here ? [
      h('button', { type: 'button', data: { tip: 'Rename project' }, ariaLabel: 'Rename project', innerHTML: icon('edit'), onclick: () => renameInPlace(title, here.name, async (name) => { await storage.saveProject({ ...here, name }); refresh(); }) }),
      h('button', { type: 'button', data: { tip: 'Download project' }, ariaLabel: 'Download project', innerHTML: icon('download'), onclick: () => app.download('project', { project: here }) }),
      h('button', { type: 'button', data: { tip: 'Delete project' }, ariaLabel: 'Delete project', innerHTML: icon('trash'), onclick: () => removeProject(here) }),
    ] : []));

    const q = $('#shelf-search').value.trim().toLowerCase();
    const list = own.filter((m) => (project === null || m.project === project) && m.title.toLowerCase().includes(q));
    $('#cards').replaceChildren(...(q ? [] : [h('button', { type: 'button', className: 'card new', innerHTML: `${icon('plus')}<span>New map</span>`, onclick: () => pick() })]), ...list.map(card));
    $('#shelf-empty').hidden = !q || list.length > 0;
  }

  function card(m) {
    const pic = h('span', { className: 'pic', data: { map: m.id } });
    seen.observe(pic);
    const name = h('strong', {}, m.title);
    const where = (atStart || project === null) && projects.find((p) => p.id === m.project)?.name;
    const open = h('button', { type: 'button', className: 'open' }, pic, h('span', { className: 'about' }, name, h('small', {}, [where, ago(m.at)].filter(Boolean).join(' · '))));
    open.addEventListener('click', () => app.openMap(m.id));
    const more = h('button', { type: 'button', className: 'more', ariaLabel: `Options for ${m.title}`, data: { tip: 'Options' }, innerHTML: icon('more') });
    more.addEventListener('click', () => openMenu(m, more, name));
    const el = h('article', { className: 'card', draggable: true }, open, more);
    if (app.opened && m.id === app.store.doc.id) el.classList.add('current');
    el.addEventListener('dragstart', (e) => {
      e.dataTransfer.setData(DRAG, m.id);
      e.dataTransfer.effectAllowed = 'move';
      home.classList.add('moving');
    });
    el.addEventListener('dragend', () => home.classList.remove('moving'));
    el.addEventListener('contextmenu', (e) => { e.preventDefault(); openMenu(m, more, name); });
    return el;
  }

  function openMenu(m, anchor, name) {
    const act = (label, run) => h('button', { type: 'button', onclick: () => { menu.hidePopover(); run(); } }, label);
    const select = h('select', { ariaLabel: 'Project', onchange: () => { menu.hidePopover(); move(m.id, select.value || null); } },
      h('option', { value: '' }, 'No project'), projects.map((p) => h('option', { value: p.id }, p.name)));
    select.value = m.project ?? '';
    menu.replaceChildren(
      act('Rename', () => renameInPlace(name, m.title, async (title) => { await app.renameMap(m.id, title); refresh(); })),
      act('Duplicate', () => copy(m, { title: `${m.title} copy` })),
      act('Save as template', () => copy(m, { template: true })),
      ...(projects.length ? [h('h3', {}, 'Project'), select] : []),
      h('h3', {}, 'Download'),
      h('div', { className: 'formats' }, [['json', 'JSON'], ['md', 'Markdown'], ['opml', 'OPML'], ['png', 'PNG'], ['svg', 'SVG']].map(([kind, label]) => act(label, () => app.download(kind, { id: m.id })))),
      h('hr'),
      act('Delete', () => app.deleteMap(m.id)),
    );
    menu.showPopover();
    const r = anchor.getBoundingClientRect();
    menu.style.left = `${Math.max(8, Math.min(innerWidth - menu.offsetWidth - 8, r.right - menu.offsetWidth))}px`;
    menu.style.top = `${Math.min(innerHeight - menu.offsetHeight - 8, r.bottom + 4)}px`;
  }

  async function copy(m, { title = m.title, template = false }) {
    await app.flush();
    const doc = await storage.loadMap(m.id).catch(() => null);
    if (!doc) {
      toast('That map is not in this browser any more.');
      refresh();
      return;
    }
    await storage.saveMap({ ...doc, id: uid(), title }, { project: template ? null : m.project, template });
    if (template) toast(`${title} is in your templates`);
    refresh();
  }

  async function move(id, to) {
    await app.flush();
    await storage.patchMap(id, { project: to });
    refresh();
  }

  async function removeProject(p) {
    const undo = await storage.deleteProject(p);
    toast(`Deleted ${p.name}. Its maps are in All maps.`, 'Undo', async () => { await undo(); refresh(); });
    refresh();
  }

  async function open(place = null) {
    await app.flush();
    home.hidden = false;
    $('#editor').inert = true;
    document.title = 'Rootling';
    atStart = place === 'start';
    if (atStart) project = null;
    $('#shelf-search').value = '';
    for (const b of home.querySelectorAll('.home-close')) b.hidden = !app.opened;
    await refresh();
    // On a touch screen this would open the keyboard over the page.
    if (atStart) { if (matchMedia('(pointer: fine)').matches) $('#start-topic').focus(); }
    else $('#cards .current .open, #cards .open, #cards .new')?.focus();
  }

  function close() {
    if (home.hidden || !app.opened) return;
    home.hidden = true;
    document.title = `${app.store.doc.title} · Rootling`;
    $('#editor').inert = false;
    $('#canvas').focus({ preventScroll: true });
  }

  // Templates -----------------------------------------------------------------

  const picker = $('#templates');

  const tile = (name, doc, extra, into = null) => h('div', { className: 'tile' },
    h('button', { type: 'button', className: 'open', onclick: () => { picker.close(); app.createMap(doc, into); } },
      h('span', { className: 'pic', innerHTML: thumbnail(doc, view.theme) }), h('strong', {}, name)), extra);

  async function pick() {
    await app.flush();
    const [all, current] = await Promise.all([storage.listMaps(), storage.getMeta(app.store.doc.id)]).catch(() => [[], null]);
    const into = home.hidden ? current?.project ?? null : project;
    const saved = await Promise.all(all.filter((m) => m.template).map(async (m) => {
      const doc = await storage.loadMap(m.id);
      return doc && tile(m.title, { ...doc, id: uid() }, h('button', {
        type: 'button', className: 'more', ariaLabel: `Delete template ${m.title}`, data: { tip: 'Delete template' }, innerHTML: icon('trash'),
        onclick: async () => {
          const undo = await storage.deleteMap(m.id);
          toast(`Deleted ${m.title}`, 'Undo', async () => { await undo(); if (picker.open) pick(); });
          pick();
        },
      }), into);
    }));
    const [blank, ...rest] = TEMPLATES.map((t) => tile(t.name, templateDoc(t.id), null, into));
    $('#template-list').replaceChildren(blank, ...saved.filter(Boolean), ...rest);
    if (!picker.open) picker.showModal();
    $('#template-list button').focus();
  }

  // Arrow keys move through the tiles as they are laid out.
  for (const grid of [$('#template-list'), $('#cards')]) {
    grid.addEventListener('keydown', (e) => {
      const step = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: 0, ArrowDown: 0 }[e.key];
      if (step === undefined || e.target.matches('input, select')) return;
      const all = [...grid.querySelectorAll('.open, .new')];
      const at = all.indexOf(e.target.closest('.open, .new') ?? e.target.parentElement.querySelector('.open'));
      const columns = all.filter((b) => Math.abs(b.getBoundingClientRect().top - all[0].getBoundingClientRect().top) < 4).length;
      const to = at + (step || (e.key === 'ArrowDown' ? columns : -columns));
      e.preventDefault();
      all[to]?.focus();
    });
  }

  $('#shelf-search').addEventListener('input', draw);
  for (const b of home.querySelectorAll('.home-close')) b.addEventListener('click', () => app.backToMap());
  home.addEventListener('keydown', (e) => { if (e.key === 'Escape' && app.opened && !menu.matches(':popover-open')) { e.preventDefault(); app.backToMap(); } });

  return {
    open, close, pick, refresh,
    get visible() { return !home.hidden; },
    get project() { return project; },
  };
}
