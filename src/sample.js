import { normalize } from './model.js';

const t = (text, children = [], extra = {}) => ({ text, children, ...extra });

export const sampleDoc = () => normalize({
  title: 'Start here',
  root: t('Start here', [
    t('Grow', [
      t('Tab adds a child'),
      t('Enter adds the next one'),
      t('Start typing to rename'),
    ], { side: 'right', color: 0 }),
    t('Move', [
      t('Arrow keys walk the map'),
      t('Drag me onto another topic'),
      t('Drop me between two topics'),
      t('Alt + arrows reorder'),
    ], { side: 'right', color: 1 }),
    t('Mark', [
      t('Try the checkbox', [], { task: 'todo' }),
      t('Most important', [], { priority: 1 }),
      t('Drop a picture on me'),
      t('Notes hide here', [], { note: 'Notes hold the longer text, so topics can stay short.' }),
    ], { side: 'left', color: 2 }),
    t('Keep', [
      t('Saved in this browser'),
      t('Export to Markdown, OPML, SVG or PNG'),
      t('Open XMind files', [t('Topics'), t('Notes'), t('Relationships')], { folded: true }),
    ], { side: 'left', color: 4 }),
  ]),
});
