// The first screen: start a map, pick up a recent one, and the few things worth knowing.
import { h } from './dom.js';
import { icon } from './icons.js';
import { caps } from './tips.js';
import { curve, taper } from './geometry.js';
import { createDoc } from './model.js';
import { accentTones } from './palettes.js';
import { sampleDoc } from './sample.js';
import { TEMPLATES, templateDoc } from './templates.js';

/** Branches growing out of the start field, in colours that show on the app's own. `tall` is 300 or less. */
function growth(accent, tall) {
  const tone = accentTones(accent);
  const squeeze = tall / 300;
  const origin = { x: -10, y: tall / 2 };
  const limbs = [[190, 48, 0], [230, 118, 1], [205, 190, 2], [170, 256, 3]];
  const twigs = [[-30, 92], [4, 128], [34, 76]];
  const out = limbs.map(([x, at, c]) => {
    const y = at * squeeze;
    const end = { x, y };
    const tips = twigs.slice(0, at > 240 ? 2 : 3).map(([dy, w]) => {
      const t = { x: x + 118, y: y + dy * 0.72 * squeeze };
      return `<path d="${curve({ x: x + 62, y }, t, 'x')}M${t.x} ${t.y}h${w}" fill="none" stroke="${tone[c]}" stroke-width="2.5" stroke-linecap="round"/>`;
    }).join('');
    return `<path d="${taper(origin, end, 'x', 'curved', 13 * squeeze, 3)}" fill="${tone[c]}"/>${tips}<rect x="${x}" y="${y - 13 * squeeze}" width="62" height="${26 * squeeze}" rx="${9 * squeeze}" fill="${tone[c]}"/>`;
  });
  return `<svg class="growth" viewBox="0 0 460 ${tall}" aria-hidden="true">${out.join('')}</svg>`;
}

export function drawStart({ host, app, maps, projects, card, tile, projectCard, newProject, go, pick }) {
  const recent = maps.filter((m) => !m.template);
  const section = (title, link, items, kind) => h('section', {},
    h('header', {}, h('h2', {}, title), link), h('div', { className: `grid ${kind}` }, items));
  const link = (text, run) => h('button', { type: 'button', className: 'link', onclick: run }, text);
  const plain = (text, run) => h('button', { type: 'button', className: 'soft', onclick: run }, text);

  // Redrawing, for a new app colour say, must not lose what is being typed.
  const was = host.querySelector('#start-topic');
  const typing = was && was === document.activeElement;
  const topic = h('input', { id: 'start-topic', type: 'text', placeholder: 'What is it about?', ariaLabel: 'What is your map about?', autocomplete: 'off', maxLength: 200, value: was?.value ?? '' });
  const tour = () => app.createMap(sampleDoc(), null, { named: true });
  const hero = h('div', { className: recent.length ? 'hero small' : 'hero' },
    h('div', { className: 'hero-copy' },
      h('h1', {}, 'Start a mind map'),
      h('form', {
        onsubmit: (e) => {
          e.preventDefault();
          const title = topic.value.trim();
          topic.value = '';
          app.createMap(createDoc(title || undefined), null, { named: Boolean(title), branch: Boolean(title) });
        },
      }, topic, h('button', { type: 'submit' }, 'Create map')),
      h('div', { className: 'hero-more' },
        h('button', { type: 'button', innerHTML: `${icon('grid')}Use a template`, onclick: pick }),
        h('button', { type: 'button', innerHTML: `${icon('folder')}Open a file`, onclick: () => app.run('open') }),
        recent.length ? null : h('button', { type: 'button', innerHTML: `${icon('map')}Open the tour`, onclick: tour }))),
    h('div', { className: 'hero-art', innerHTML: growth(app.accent, recent.length ? 190 : 300) }));

  const ideas = ['project', 'brainstorm', 'meeting', 'week'].map((id) => TEMPLATES.find((t) => t.id === id));
  const key = (label, combo) => h('div', { className: 'key' }, label, caps(combo));
  const count = `${recent.length} ${recent.length === 1 ? 'map' : 'maps'}${projects.length ? ` and ${projects.length} ${projects.length === 1 ? 'project' : 'projects'}` : ''}`;

  const starters = section('Templates', link('All templates', pick), ideas.map((t) => tile(t.name, templateDoc(t.id))), 'four');
  const folders = section('Projects', null, [...projects.map(projectCard), h('button', { type: 'button', className: 'card new short', innerHTML: `${icon('plus')}<span>New project</span>`, onclick: newProject })], 'four');

  host.replaceChildren(hero,
    ...(recent.length ? [section('Recent maps', recent.length > 4 ? link('All maps', () => go(null)) : null, recent.slice(0, 4).map(card), 'four')] : []),
    // Projects come first once there are any, and wait until there is a map to put in one.
    ...(projects.length ? [folders, starters] : recent.length ? [starters, folders] : [starters]),
    h('section', { className: 'know' },
      h('div', {}, h('h2', {}, 'Keys to know'), key('Add a child', 'Tab'), key('Add a sibling', 'Enter'), key('Move around', 'Arrows'), key('Find anything', 'Mod+K'),
        plain('All shortcuts', () => app.run('help'))),
      h('div', {}, h('h2', {}, 'Your maps'), h('p', {}, recent.length ? `${count}, saved in this browser on this device. Nothing is uploaded.` : 'Maps are saved in this browser on this device. Nothing is uploaded.'),
        h('p', {}, 'Clearing the browser’s site data deletes them, so download a copy now and then.'),
        recent.length ? plain('Download all maps', () => app.run('backup')) : null),
      h('div', {}, h('h2', {}, 'New here?'), h('p', {}, 'The tour is a small map you can edit, drag and break.'),
        h('p', {}, 'You can open XMind, Markdown and OPML files too.'),
        plain('Open the tour', tour))));
  if (typing) topic.focus({ preventScroll: true });
}
