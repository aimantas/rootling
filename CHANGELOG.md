# Changelog

What changed in each version. What comes next is in [ROADMAP.md](ROADMAP.md).

## 0.3.0 (18 December 2026)

- AI agents can list, read, search, create and change maps through WebMCP, with 11 tools. Every change shows on the screen and can be undone. Agents cannot delete maps.
- Checked in Chrome 159 with its WebMCP setting on, directly and through the Chrome DevTools server.

## 0.2.0 (18 December 2026)

Changes after a code review and a design review.

### Your maps are safer

- Two tabs on one map no longer overwrite each other. Each tab shows what the other saved, and if both change at once the second version is kept as a copy.
- When the browser cannot save, the map says so and offers a download. It will not switch to another map and lose the changes.
- Opening a backup adds everything or nothing, and skips maps you already have.
- A picture in an opened file can no longer replace a picture in another map.
- Moving, copying, cutting and pasting keep every topic and the lines between them.
- Undo while dragging or typing no longer leaves the map half changed.
- Large, deep or badly made files open without freezing or losing topics.

### Easier to use

- The topic toolbar names its two main buttons, Child and Sibling. On small screens the rest is in a menu.
- Move to another topic by name with ⌥T, show one to three levels with ⌘⌥1–3, and select a range with Shift+click.
- A topic dropped on the centre goes to the side it was dropped on, and a folded branch opens for what is dropped on it.
- Search lists the best matches first and marks the words it found.
- Naming a map on the start screen goes straight to its first branch.
- Lines and spacing are in the Style menu, next to the layout.
- Clicking a checkbox switches between to do and done.
- The topic toolbar works from the keyboard.

### Looks

- Branches leave the centre along its edge instead of from one point.
- The selection stays visible at any zoom.
- The start screen is shorter once there are maps to return to.
- Panels and menus fit a phone.

### Under the hood

- 22 tests, up from 15.
- A map of 2,000 topics opens and edits at the same speed as before.

## 0.1.0 (18 December 2026)

First version: keyboard and drag and drop editing, pictures, projects, templates, Advanced mode, custom colours, and files in JSON, Markdown, OPML, SVG and PNG, with XMind files opened too.
