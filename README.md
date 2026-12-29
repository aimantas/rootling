# Rootling

**Try it: [rootling.aimantas.com](https://rootling.aimantas.com/)**

Keyboard-first mind maps in the browser. No account, no dependencies, no build step. Maps stay in your browser, on your device, and AI agents can read and build them with you.

![A mind map with the Outline open beside it](docs/map.png)

- **Keyboard first.** Tab adds a child, Enter a sibling, the arrows walk the map and ⌘K finds any topic or command.
- **A map and an outline.** The same topics as a map and as an indented list. Write, nest and move them in either.
- **Yours.** No account and no server. Download maps as JSON, Markdown, OPML, SVG or PNG.
- **Opens what you have.** XMind, Markdown, OPML and indented text.
- **Ready for agents.** Twelve WebMCP tools let an AI agent list, read, create and change maps. Each change shows on the screen with an Undo.

| Start screen | Dark theme |
| --- | --- |
| ![The start screen with templates and recent maps](docs/home.png) | ![A map in the dark theme](docs/dark.png) |

## Run

```bash
npm start
```

Open http://localhost:4510. To host it, put the folder on any static host. The public copy runs on Cloudflare: `npx wrangler deploy` uploads the app files listed in `wrangler.jsonc` and `.assetsignore`.

Written for Chrome 114, Safari 17, Firefox 125 and later. Tested in Chrome only so far.

## Keys

On Windows and Linux, use Ctrl for ⌘ and Alt for ⌥.

| Key | Action |
| --- | --- |
| Tab / Enter / Shift+Enter | Add child / next / previous |
| ⌘Enter | Add a parent around the selection |
| Type, Space or F2 | Replace or edit the text |
| ⌘Enter while typing | Keep the text and start the next topic |
| Arrows, Shift+arrows | Walk the map, select more |
| ⌥+arrows | Reorder, nest, un-nest or switch sides |
| ⌥T | Move to another topic, found by name |
| ⌘/ | Fold |
| ⌘⌥1–3 | Show one, two or three levels. Press again for the folds you had before |
| ⌘\\ | Outline |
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
- Right-click a topic for its menu.
- Drag the background to pan, Shift+drag to select an area, pinch or ⌘+scroll to zoom.
- Shift+click selects everything between two topics.
- Drag a connection line to bend it. Double-click it to label it.

## Outline

⌘\\ opens the map as an indented list. Click a row and the keys work there as they do on the map: Tab, Enter, Space, Delete and typing. ↑ and ↓ walk the rows, ← and → fold, unfold and step in or out. ⌥↑ and ⌥↓ reorder, ⌥→ puts a topic inside the one above it and ⌥← takes it out again. Drag a row to move it: how far right you hold it sets how deep it lands. The map follows along while you type.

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

## AI agents

Rootling offers its maps to AI agents through [WebMCP](https://webmachinelearning.github.io/webmcp/), a draft standard that lets a web page hand tools to the browser. The agent reads and writes maps as a plain nested list, and the map changes on the screen as it works.

| Tool | Use |
| --- | --- |
| `list_maps`, `read_map`, `find_topics` | See what is there. Nothing is changed. |
| `create_map`, `open_map`, `update_map` | Make a map from a list or a template, show one, change its name, layout, colours or project |
| `add_topics`, `update_topics`, `move_topics`, `remove_topics`, `connect_topics`, `set_picture` | Work on the open map |

Each change is one undo step and shows a message with **Undo**. An agent waits while you are typing, and it cannot delete a map. Maps can hold text from files you opened, so the reading tools mark what they return as untrusted.

WebMCP is new, and browsers still keep it behind a setting:

- **Chrome:** turn on `chrome://flags/#enable-webmcp-testing` and restart. A public site can use an [origin trial](https://developer.chrome.com/docs/ai/webmcp) instead, so visitors need no setting.
- **Claude Code, Codex and other MCP clients:** add the Chrome DevTools server. It opens a Chrome window of its own, with its own maps.

```bash
claude mcp add rootling -- npx -y chrome-devtools-mcp@latest --categoryExperimentalWebmcp --chromeArg=--enable-features=WebMCP
```

Then ask, for example: "Open http://localhost:4510 and use its WebMCP tools to make a mind map about…"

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

Plain JavaScript modules, one stylesheet and one HTML file. Nothing to install, nothing to build.

- [AGENTS.md](AGENTS.md): how the code is laid out, the rules it keeps and how to add a command, a template or an agent tool.
- [STYLEGUIDE.md](STYLEGUIDE.md): colours, type, shapes, states and the words the app uses.
- [CHANGELOG.md](CHANGELOG.md) and [ROADMAP.md](ROADMAP.md): what changed and what is next.

```bash
npm test
```

MIT licence. Rootling is an independent project and is not affiliated with XMind.
