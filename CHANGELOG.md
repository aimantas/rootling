# Changelog

What changed in each version. What comes next is in [ROADMAP.md](ROADMAP.md).

## 0.4.0 (19 December 2026)

### Write in the Outline

- The Outline is now a place to work, not only a list to click. Select a row and the keys do what they do on the map: Tab, Enter, Space, Delete, typing, undo. The map shows the words as you type them.
- ↑ and ↓ walk the rows, ← and → fold, unfold and step in or out. ⌥ with an arrow reorders a topic, puts it inside the one above or takes it out again.
- Drag a row to move it. How far right you hold it sets how deep it lands.
- Folded branches are folded in the Outline too, with a count of what is inside.
- It only redraws the rows that changed. On a map of 2,000 topics, adding a topic takes the same time with the Outline open as with it closed.

### Quicker to use

- ⌘Enter while typing keeps the text and starts the next topic, so a list can be written without stopping.
- Right-click a topic, on the map or in the Outline, for a menu of what can be done with it.
- Show 1, 2 or 3 levels remembers the folds you had. Press the same key again to get them back.
- Topics joined by a line now say so to screen readers.

### Fixed, after a second code review

- An agent call that changed nothing no longer shows "Undo", which would have undone your own last edit.
- Pressing Escape on an unnamed new topic no longer takes back a picture that finished loading in the meantime.
- Words still being typed are kept when the tab is put in the background and then closed by the browser. A second tab no longer picks up the draft of a tab that is still open.
- A note that is still open is saved when another map takes over the screen.
- One unreadable map no longer stops Download all maps, or an agent's search.
- A tab that fell behind another tab during a drag catches up when the pointer is let go, instead of making a copy at the next edit.
- Undo while holding a picture's corner or a line no longer keeps the half-done size.
- Editing the label of a line that an agent just removed no longer fails.

### For AI agents

- `create_map` can start from a template and add an outline to it.
- New tool `set_picture` puts a picture on a topic, from an https link or a data: URL, or takes it off. That makes 12 tools.

### For people working on the code

- [AGENTS.md](AGENTS.md) explains the layout of the code, the rules it keeps and how to add to it.
- [STYLEGUIDE.md](STYLEGUIDE.md) holds the colours, type, shapes, states and the words the app uses.
- The README opens with screenshots.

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
