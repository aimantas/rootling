# Rootling

Keyboard-first mind maps in the browser. No account, no dependencies, no build step. Maps stay in your browser, on your device.

## Run

```bash
npm start
```

Open http://localhost:4510. To host it, put the folder on any static host.

Written for Chrome 114, Safari 17, Firefox 125 and later. Tested in Chrome only so far.

## Keys

On Windows and Linux, use Ctrl for ⌘ and Alt for ⌥.

| Key | Action |
| --- | --- |
| Tab / Enter / Shift+Enter | Add child / next / previous |
| ⌘Enter | Add a parent around the selection |
| Type, Space or F2 | Replace or edit the text |
| Arrows, Shift+arrows | Walk the map, select more |
| ⌥+arrows | Reorder, nest, un-nest or switch sides |
| ⌥T | Move to another topic, found by name |
| ⌘/ | Fold |
| ⌘⌥1–3 | Show one, two or three levels |
| ⌘K | Find a topic or command |
| ⌘⇧L | Connect two topics |
| ⌘E | Note and link |
| ⌥Enter, ⌥1–3 | Task, priority |
| ⌥I | Add image |
| ⌥N / ⌥M | New map from a template / all maps |
| ⌘I | Advanced mode |
| ⌥F10 | Go to the topic toolbar, then use the arrows |
| ⌥G / ⌥F | Group or focus a branch |
| F1 | All shortcuts |

## Mouse and touch

- Drag a topic onto another to nest it, between two topics to reorder, or to empty space to let it float. Hold ⌥ to copy, Escape to cancel.
- Drop or paste pictures on a topic, between topics or on empty space. Drag a picture to another topic to move it, and drag its corner to resize it.
- Double-click empty space for a floating topic.
- Drag the background to pan, Shift+drag to select an area, pinch or ⌘+scroll to zoom.
- Shift+click selects everything between two topics.
- Drag a connection line to bend it. Double-click it to label it.

## Maps, projects and templates

Rootling opens on a start screen: type a topic to begin, use a template, or pick up a recent map. ⌥H brings you back to it. Click the map name to see all maps. Drag a map onto a project to file it. New maps start from a template, and any map can be saved as one.

Maps, projects, templates and pictures are stored in the browser's IndexedDB on this device, and settings in localStorage. Rootling sends nothing to a server. Clearing site data deletes everything, so use **Download all maps** now and then. Open that file to restore. Maps you already have unchanged are skipped.

A map can be open in two tabs. Each tab shows what the other saved. If both change it at the same moment, the second version is kept as a copy, so neither is lost. If the browser cannot save, the map says **Not saved** and offers a download.

## Colours

- **Appearance** on the start screen, or the Style menu on a map, sets the app colour and theme.
- The Style menu also sets the layout, the lines and the spacing of a map.
- **Branch colours** in the Style menu are saved with the map. Choose Custom to set all eight yourself.
- Any topic can have its own colour from the toolbar.

## Advanced mode

A side panel with shapes, text size, progress, due dates, tags, branch groups, and filters by task, priority or tag.

## Files

Download a map from the toolbar, or from the menu on its card. A project downloads from its page as one file.

| Format | Open | Download |
| --- | --- | --- |
| JSON: everything, with pictures | yes | yes |
| Markdown or indented text | yes | yes, without pictures |
| OPML | yes | yes, without pictures |
| `.xmind` (current format, topics, notes, links, labels, pictures, tasks, priorities, relationships) | yes | no |
| SVG, PNG | as pictures on a map | yes |

A file can hold up to 20,000 topics and 300 MB.

JSON holds the map as Rootling saves it:

```json
{
  "format": "rootling", "version": 1, "id": "k3v9x2ab", "title": "Trip",
  "layout": "map", "palette": "bright",
  "root": { "id": "…", "text": "Trip", "children": [{ "id": "…", "text": "Pack", "color": 1, "side": "left", "children": [] }] },
  "floating": [], "links": [], "images": {}
}
```

The full list of fields is at the top of `src/model.js`.

## Code

| File | Job |
| --- | --- |
| `src/model.js` | Document, operations, undo |
| `src/layout.js`, `src/spatial.js`, `src/geometry.js` | Positions, arrow keys and drop targets, branch shapes |
| `src/view.js`, `src/pointer.js` | Drawing and camera, mouse and touch |
| `src/commands.js` | Every command and its shortcut |
| `src/library.js`, `src/templates.js`, `src/thumb.js` | Saved maps and projects, starter maps, previews |
| `src/inspector.js` | Advanced mode panel |
| `src/palettes.js` | Every colour, contrast and the logo |
| `src/images.js`, `src/storage.js` | Picture files, saving |
| `src/io.js`, `src/files.js`, `src/picture.js` | Text formats, opening files and backups, SVG and PNG |
| `src/app.js` | Wires it together |

To add a command, add one entry to `src/commands.js`. The shortcut, search and help sheet pick it up. To add a template, add an outline to `src/templates.js`.

```bash
npm test
```

MIT licence. Rootling is an independent project and is not affiliated with XMind.
