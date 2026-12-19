// Every action in one list. The keyboard, toolbars, palette and help sheet all read from it.
// needs: 'topic' = something selected, 'branch' = something other than the central topic.

export const GROUPS = ['Topics', 'Move', 'Mark', 'View', 'Map'];

export const commands = [
  { id: 'child', group: 'Topics', label: 'Add child', short: 'Child', keys: ['Tab'], icon: 'child', needs: 'topic', run: (a) => a.addChild() },
  { id: 'sibling', group: 'Topics', label: 'Add sibling', short: 'Sibling', keys: ['Enter'], icon: 'sibling', needs: 'topic', run: (a) => a.addSibling('after') },
  { id: 'siblingBefore', group: 'Topics', label: 'Add sibling before', keys: ['Shift+Enter'], needs: 'branch', run: (a) => a.addSibling('before') },
  { id: 'wrap', group: 'Topics', label: 'Add parent', keys: ['Mod+Enter'], needs: 'branch', run: (a) => a.wrap() },
  { id: 'float', group: 'Topics', label: 'Add floating topic', keys: ['Mod+Shift+Enter'], run: (a) => a.addFloating() },
  { id: 'next', group: 'Topics', label: 'Next topic, while typing', keys: ['Mod+Enter'], helpOnly: true },
  { id: 'edit', group: 'Topics', label: 'Edit text', keys: ['Space', 'F2'], icon: 'edit', needs: 'topic', run: (a) => a.beginEdit(a.store.current) },
  { id: 'image', group: 'Topics', label: 'Add image', keys: ['Alt+I'], icon: 'image', run: (a) => a.pickImage() },
  { id: 'duplicate', group: 'Topics', label: 'Duplicate', keys: ['Mod+D'], needs: 'branch', run: (a) => a.duplicate() },
  { id: 'delete', group: 'Topics', label: 'Delete', keys: ['Backspace', 'Delete'], icon: 'trash', needs: 'any', run: (a) => a.remove() },
  { id: 'deleteKeep', group: 'Topics', label: 'Delete, keep children', keys: ['Mod+Backspace'], needs: 'branch', run: (a) => a.remove({ keepChildren: true }) },

  ...['Up', 'Down', 'Left', 'Right'].flatMap((d) => [
    { id: `go${d}`, keys: [`Arrow${d}`], hidden: true, run: (a) => a.go(d.toLowerCase()) },
    { id: `extend${d}`, keys: [`Shift+Arrow${d}`], hidden: true, run: (a) => a.go(d.toLowerCase(), true) },
    { id: `carry${d}`, keys: [`Alt+Arrow${d}`], hidden: true, run: (a) => a.carry(d.toLowerCase()) },
  ]),
  { id: 'arrows', group: 'Move', label: 'Walk the map', keys: ['Arrows'], helpOnly: true },
  { id: 'extend', group: 'Move', label: 'Select more', keys: ['Shift+Arrows'], helpOnly: true },
  { id: 'carry', group: 'Move', label: 'Move topic', keys: ['Alt+Arrows'], helpOnly: true },
  { id: 'moveTo', group: 'Move', label: 'Move to another topic', keys: ['Alt+T'], needs: 'branch', run: (a) => a.openFinder({ moving: true }) },
  { id: 'selectAll', group: 'Move', label: 'Select all', keys: ['Mod+A'], run: (a) => a.selectAll() },
  { id: 'home', group: 'Move', label: 'Go to the centre', keys: ['Home'], run: (a) => a.goCentre() },
  { id: 'tools', group: 'Move', label: 'Go to the topic tools', keys: ['Alt+F10'], needs: 'topic', run: (a) => a.focusTools() },
  { id: 'cut', group: 'Move', label: 'Cut', keys: ['Mod+X'], helpOnly: true },
  { id: 'copy', group: 'Move', label: 'Copy', keys: ['Mod+C'], helpOnly: true },
  { id: 'paste', group: 'Move', label: 'Paste topics or a list', keys: ['Mod+V'], helpOnly: true },

  { id: 'task', group: 'Mark', label: 'Task', keys: ['Alt+Enter'], icon: 'task', needs: 'topic', run: (a) => a.cycleTask(a.store.selection) },
  { id: 'priority', group: 'Mark', label: 'Priority', icon: 'flag', needs: 'topic', run: (a) => a.cyclePriority() },
  { id: 'group', group: 'Mark', label: 'Group branch', keys: ['Alt+G'], needs: 'topic', run: (a) => a.toggleGroup() },
  ...[1, 2, 3].map((p) => ({ id: `priority${p}`, group: 'Mark', label: `Priority ${p}`, keys: [`Alt+${p}`], needs: 'topic', run: (a) => a.setPriority(p) })),
  { id: 'priority0', group: 'Mark', label: 'No priority', keys: ['Alt+0'], needs: 'topic', run: (a) => a.setPriority(null) },
  { id: 'color', group: 'Mark', label: 'Next colour', keys: ['Alt+C'], needs: 'topic', run: (a) => a.nextColor() },
  { id: 'details', group: 'Mark', label: 'Note and link', keys: ['Mod+E'], icon: 'note', needs: 'topic', run: (a) => a.openDetails() },
  { id: 'connect', group: 'Mark', label: 'Connect to another topic', keys: ['Mod+Shift+L'], icon: 'connect', needs: 'topic', run: (a) => a.connect() },

  { id: 'fold', group: 'View', label: 'Fold', keys: ['Mod+/'], icon: 'fold', needs: 'topic', run: (a) => a.toggleFold(a.store.selection) },
  { id: 'foldAll', group: 'View', label: 'Fold or unfold everything', keys: ['Mod+Alt+/'], run: (a) => a.foldAll() },
  ...[1, 2, 3].map((n) => ({ id: `levels${n}`, group: 'View', label: `Show ${n} ${n === 1 ? 'level' : 'levels'}`, keys: [`Mod+Alt+${n}`], run: (a) => a.showLevels(n) })),
  { id: 'fit', group: 'View', label: 'Fit map', keys: ['Mod+0'], icon: 'fit', run: (a) => a.view.fit() },
  { id: 'zoomIn', group: 'View', label: 'Zoom in', keys: ['Mod+=', 'Mod+Shift+='], icon: 'plus', run: (a) => a.view.zoomAt(1.25, undefined, undefined, true) },
  { id: 'zoomOut', group: 'View', label: 'Zoom out', keys: ['Mod+-'], icon: 'minus', run: (a) => a.view.zoomAt(0.8, undefined, undefined, true) },
  { id: 'outline', group: 'View', label: 'Outline', keys: ['Mod+\\'], icon: 'outline', run: (a) => a.toggleOutline() },
  { id: 'advanced', group: 'View', label: 'Advanced mode', keys: ['Mod+I'], icon: 'sliders', run: (a) => a.toggleAdvanced() },
  { id: 'focus', group: 'View', label: 'Focus branch', keys: ['Alt+F'], run: (a) => a.toggleFocus() },
  { id: 'theme', group: 'View', label: 'Switch light or dark', run: (a) => a.setTheme(a.view.theme === 'dark' ? 'light' : 'dark') },
  { id: 'layoutMap', group: 'View', label: 'Layout: both sides', run: (a) => a.setLayout('map') },
  { id: 'layoutRight', group: 'View', label: 'Layout: to the right', run: (a) => a.setLayout('right') },
  { id: 'layoutDown', group: 'View', label: 'Layout: top down', run: (a) => a.setLayout('down') },

  { id: 'undo', group: 'Map', label: 'Undo', keys: ['Mod+Z'], icon: 'undo', run: (a) => a.store.undo() },
  { id: 'redo', group: 'Map', label: 'Redo', keys: ['Mod+Shift+Z', 'Mod+Y'], icon: 'redo', run: (a) => a.store.redo() },
  { id: 'find', group: 'Map', label: 'Find a topic or command', keys: ['Mod+K', 'Mod+F'], icon: 'search', run: (a) => a.openFinder() },
  { id: 'library', group: 'Map', label: 'All maps', keys: ['Alt+M'], icon: 'grid', run: (a) => a.showMaps() },
  { id: 'start', group: 'Map', label: 'Home', keys: ['Alt+H'], icon: 'home', run: (a) => a.goHome() },
  { id: 'new', group: 'Map', label: 'New map', keys: ['Alt+N'], icon: 'plus', run: (a) => a.library.pick() },
  { id: 'saveTemplate', group: 'Map', label: 'Save as template', run: (a) => a.saveTemplate() },
  { id: 'backup', group: 'Map', label: 'Download all maps', run: (a) => a.download('all') },
  { id: 'open', group: 'Map', label: 'Open a file', keys: ['Mod+O'], run: (a) => a.pickFile() },
  { id: 'save', group: 'Map', label: 'Download as JSON', keys: ['Mod+S'], run: (a) => a.download('json') },
  { id: 'exportMd', group: 'Map', label: 'Download as Markdown', run: (a) => a.download('md') },
  { id: 'exportOpml', group: 'Map', label: 'Download as OPML', run: (a) => a.download('opml') },
  { id: 'exportSvg', group: 'Map', label: 'Download as SVG', run: (a) => a.download('svg') },
  { id: 'exportPng', group: 'Map', label: 'Download as PNG', run: (a) => a.download('png') },
  { id: 'help', group: 'Map', label: 'Keyboard shortcuts', keys: ['F1'], icon: 'help', run: (a) => a.openHelp() },
];

export const byId = new Map(commands.map((c) => [c.id, c]));
export const byKey = new Map(commands.filter((c) => c.run).flatMap((c) => (c.keys ?? []).map((k) => [k, c])));
