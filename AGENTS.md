# Working on Rootling

Rootling is a mind map editor that runs in the browser: keyboard first, stored on the person's own device, with tools that let AI agents read and change maps. This file is for anyone changing the code, people and coding agents alike. How it should look and read is in [STYLEGUIDE.md](STYLEGUIDE.md).

## Run and check

```bash
npm start
```

Serves the folder at http://localhost:4510.

```bash
npm test
```

Runs the tests in `test/` with Node's own test runner. There is nothing to install and nothing to build.

## Rules that hold everywhere

1. **No dependencies, no build step, no framework.** Plain ES modules, one stylesheet, one HTML file. `package.json` has no dependencies and stays that way.
2. **Nothing leaves the browser.** No analytics, no web fonts, no CDN, no server calls. The one network request the app makes is for a picture the person dropped from another page or an agent named by its link.
3. **Maps are never lost quietly.** Every save checks the stored revision first. When two tabs disagree, the later version is kept as a copy. When saving fails, the map says so and offers a download. Do not add a code path that overwrites, merges or deletes stored maps without the person asking.
4. **Every change to a map is one undo step.** Change the open map only inside `store.change(mutate, { merge })`. Never write to `store.doc` from outside it.
5. **The core has no DOM.** `model`, `layout`, `spatial`, `geometry`, `io`, `templates`, `palettes` and `agent` run in Node and are covered by tests. Browser code goes in the other files.
6. **Everything works from the keyboard.** A new action is a command with a shortcut or a place in the finder (⌘K), not only a button.
7. **Text and files from outside are untrusted.** Opened files, pasted text and agent input pass through `model.normalize`. Text from a map goes into the page with `textContent`, or escaped where it becomes part of an SVG or a file. Links are checked by `model.safeHref`.

## Where things are

| File | Job |
| --- | --- |
| `src/model.js` | The document, every operation on it, undo. The data format is described at the top |
| `src/layout.js`, `src/spatial.js`, `src/geometry.js` | Positions, arrow-key walking and drop targets, branch shapes |
| `src/view.js`, `src/pointer.js` | Drawing and the camera, mouse and touch on the map |
| `src/outline.js` | The Outline panel: the same topics as an indented list |
| `src/commands.js`, `src/keys.js` | Every command and its shortcut, key names |
| `src/app.js` | Wires it together: editing, saving, menus, the finder, the agent adapter |
| `src/library.js`, `src/start.js`, `src/templates.js`, `src/thumb.js` | Saved maps and projects, the start screen, starter maps, previews |
| `src/inspector.js` | The Advanced mode panel |
| `src/agent.js` | Tools for AI agents, offered through WebMCP |
| `src/storage.js`, `src/images.js` | IndexedDB, settings, picture files |
| `src/io.js`, `src/files.js`, `src/picture.js` | Text formats, opening files and backups, SVG and PNG |
| `src/palettes.js`, `src/icons.js`, `src/dom.js`, `src/tips.js` | Colours and contrast, icons, the element helper, tooltips |
| `styles.css`, `index.html` | All styles, the page skeleton |

## How to add things

- **A command:** one entry in `src/commands.js` with `id`, `group`, `label`, `keys` and `run`. The shortcut, the finder and the help sheet pick it up. For a toolbar or menu button add `<button data-cmd="id">` to `index.html`.
- **An operation on the map:** a function in `src/model.js` that takes the document and changes it, plus a test in `test/core.test.js`. Call it from `app.js` inside `store.change`.
- **A template:** an indented outline in `src/templates.js`.
- **An icon:** a 20 px path in `src/icons.js`, drawn with strokes only.
- **A tool for agents:** an entry in `createTools` in `src/agent.js`, and a test in `test/agent.test.js`. Names are lowercase with underscores, at most 30 characters. Descriptions stay under 500 characters, parameter descriptions under 160. Check the input with the schema, try the change on a copy through `change()`, and report a problem by throwing `fail('what went wrong and what to do')`, which reaches the agent as `{ error }`. Tools that only read are marked with `READS`. No tool deletes a map.
- **A setting:** `storage.getPref` and `storage.setPref` for the app, a field on the document (with a default in `model.normalize`) for a map.

## Before a change is done

1. `npm test` passes, and new behaviour in the core has a test.
2. Try it in the browser with the keyboard alone, then with the mouse.
3. Look at it in the dark theme, at phone width (760 px and narrower) and with a long topic text.
4. Words follow [STYLEGUIDE.md](STYLEGUIDE.md): plain, short, no helper lines.
5. Add a line to [CHANGELOG.md](CHANGELOG.md), written for the person using the app. Open work lives in [ROADMAP.md](ROADMAP.md): tick off or add items there.

A release bumps `version` in `package.json`, dates its section in the changelog and gets a tag `vX.Y.Z`.

## Code style

- Small modules with one job. Comments say why, not what.
- Functions take what they need as arguments. The modules that draw get `{ app, store, view }` handed in.
- Names are plain words: `outline.draw()`, `app.select(id)`, `model.move(doc, ids, target)`.
- No classes unless something has state and several instances (`Store`, `View`).
- A commit message is one sentence about what changed for the person using the app.
