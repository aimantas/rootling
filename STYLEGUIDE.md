# Style guide

How Rootling looks, moves and reads. The values live in `styles.css` and `src/palettes.js`. When the two disagree with this page, fix whichever is wrong.

## Principles

1. **The map is the interface.** Controls float over it in small bars and get out of the way. Nothing is boxed in that does not need a box.
2. **Keyboard first, mouse equal.** Every action has a key or a place in the finder. Every key action can also be reached by pointer.
3. **Say less.** A label, not a sentence. A tooltip, not a helper line. No taglines, no onboarding pop-ups.
4. **The person's colours win.** The app has one accent colour, chosen by the person. Branch colours belong to the map.
5. **Nothing surprising happens to a map.** Changes can be undone, and anything an agent or another tab did is said out loud with an Undo next to it.

## Colour

Interface colours are CSS variables on `:root`. Use the variable, never the value.

| Variable | Light | Dark | Use |
| --- | --- | --- | --- |
| `--canvas` | `#f6f6f7` | `#141518` | The map background, input fields |
| `--panel` | `#ffffff` | `#1e2024` | Bars, menus, dialogs, side panels |
| `--ink` | `#1b1c20` | `#ecedf0` | Text and icons |
| `--soft` | `#5d5f68` | `#a3a6b0` | Secondary text, section headings in menus |
| `--line` | `#e1e2e6` | `#33363d` | 1 px borders and rules |
| `--hover` | `#eeeff2` | `#2a2d33` | Hover and quiet fills |
| `--dot` | `#d8d9de` | `#2b2d33` | The dot grid |
| `--relation` | `#52555e` | `#adb0ba` | Connection lines and their labels |
| `--accent` | app colour | app colour | Selection rings, focus, drop marks |
| `--hero`, `--on-hero` | app colour, its text colour | same | Solid fills: the start panel, the current item |
| `--branch`, `--on-branch` | set per topic | set per topic | A topic's branch colour and the text on it |

- **App colour.** Six choices in Appearance: Blue `#2349d6` (default), Teal, Plum, Coral, Amber, Graphite. `--accent` is adjusted so it stays visible on the canvas in both themes. Text on a solid fill always comes from `onColor()` in `src/palettes.js`, never from a guess.
- **Branch colours.** Eight per map, from a palette: Bright, Harbour, Ember, Ink, or Custom. Every palette colour carries white or near-black text at readable contrast. New palettes must pass the contrast test in `test/core.test.js`.
- **Meaning is never colour alone.** Selected has a ring, done has a strike-through and a tick, late has an outline.
- Red (`#b3261e`) is used once: the Not saved button.

## Type

One family, the system's rounded face: `ui-rounded, "SF Pro Rounded", "Nunito", "Segoe UI Variable Text", "Segoe UI", system-ui, sans-serif`. No web fonts.

| Size | Weight | Use |
| --- | --- | --- |
| 14 px | 500 | Interface text |
| 13 px | 600 | Menu section headings, counts, small labels |
| 12 px | 600 | Keycaps |
| 16 px | 500 | A topic. Main topics 17 px / 650, the central topic 22 px / 700 |
| 20 px | 700 | Dialog titles |
| 24 px | 700 | Page titles on the start screen and in All maps |

Numbers that change in place use `font-variant-numeric: tabular-nums`. Titles get `letter-spacing: -.01em`. Text is cut with an ellipsis on one line, except topic text, which wraps.

## Shape and space

- **Corners:** 6 px keycaps, 8–9 px buttons and fields, 12 px topics, 14 px bars and menus, 16 px cards, 18 px dialogs. Pills are fully round.
- **Borders:** 1 px `--line`. Floating things also get `--shadow`. Dialogs have a deeper shadow of their own.
- **Space:** steps of 2, 4, 8, 12, 14, 18 and 28 px. Bars sit 14 px from the edge of the map.
- **Controls:** 36 px high, 44 px on a phone. Icons are 20 px, drawn with a 1.7 px stroke, round caps and joins, no fills.
- **Panels:** the Outline is 280 px on the left, Advanced mode 296 px on the right. On a phone both become sheets over the map.

## States

| State | Look |
| --- | --- |
| Hover | `--hover` fill |
| On (a toggle that is pressed) | `--ink` fill with `--panel` text |
| Chosen in a group | 2 px inset `--accent` ring |
| Selected topic | 3 px `--accent` ring with a gap. Other topics in the same selection get a dashed ring |
| Selected Outline row | Tinted while the keys are on the map, solid `--hero` while they are in the Outline |
| Keyboard focus | 2 px `--accent` outline, 2 px away, only for `:focus-visible` |
| Disabled | 32% opacity |
| Drop target | `--accent` ring and tint on a topic, an accent bar between topics |

## Motion

- 120–200 ms, for position, opacity and transform only. The topic bar slides in with `cubic-bezier(.2, .8, .3, 1)`.
- A held key skips animation, so the map keeps up.
- `prefers-reduced-motion: reduce` turns every transition off.

## Layout

- Phone: `@media (max-width: 760px)`. Bars shrink, panels become sheets, lists get 44 px rows.
- The bottom bars share an edge, so they follow the width of the map itself with container queries at 1000, 800 and 690 px.
- Menus are popovers and dialogs are `<dialog>`: the browser handles the top layer, Escape and focus.

## Words

Rootling talks like a person who knows the tool and is in no hurry to explain it.

- **Plain words.** "Add child", "Fold", "Not saved". No jargon, no brand voice, no exclamation marks.
- **Sentence case** everywhere: "All maps", "Note and link".
- **Buttons are verbs**, or the thing they open: "Create map", "Open a file", "Style".
- **No helper lines** under controls and no taglines. If a control needs a hint, it gets a tooltip (`data-tip`), with its shortcut.
- **Messages say what happened**, then offer the way out: "Agent added 3 topics · Undo", "Not saved · Download".
- **Errors name the problem and the next step:** "This browser cannot show photo.heic. Save it as PNG or JPEG first."
- **British spelling:** colour, centre, licence.
- **Dates** are written out: 18 December 2026.

The same thing always has the same name:

| Word | Means |
| --- | --- |
| Map | One mind map |
| Topic | One item on a map. The **central topic** is the middle one, a **main topic** hangs off it, a **floating topic** stands alone |
| Child, sibling, parent | Where a topic sits relative to another |
| Branch | A topic with everything under it |
| Line | A connection drawn between two topics |
| Fold | Hide a topic's children |
| Outline | The map as an indented list |
| Advanced mode | The side panel with shapes, dates, tags and filters |
| Project | A group of maps |
| Template | A map to start from |

## Accessibility

- The map and the Outline are trees: `role="tree"`, items with `aria-level`, `aria-expanded` and `aria-selected`, and `aria-activedescendant` on the container that has focus.
- Topics joined by a line say so in `aria-description`.
- Icon buttons have an `aria-label` and a tooltip with the same words.
- Text on colour is checked for contrast in the tests. Do not add a colour pair that skips `onColor()`.
- Touch targets are at least 44 px on a phone.
