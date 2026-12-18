// Starter maps, written as plain indented outlines. Add one here and it shows up in the picker.
import { docFromForest, parseOutline } from './io.js';

export const TEMPLATES = [
  { id: 'blank', name: 'Blank', outline: 'Untitled map' },
  {
    id: 'brainstorm', name: 'Brainstorm', palette: 'bright',
    outline: `
Brainstorm
  Obvious ideas
    First thing that comes to mind
    What others already do
  Odd ideas
    The opposite of the usual
    With no budget
    With no limits
  Questions
    Who is it for?
    What would make it fail?
  Keep
    Best one so far
    Try this week`,
  },
  {
    id: 'project', name: 'Project plan', layout: 'right', palette: 'harbour',
    outline: `
Project plan
  Goal
    What done looks like
    How we will measure it
  Work
    [ ] Research
    [ ] First version
    [ ] Test with people
    [ ] Release
  People
    Owner
    Helpers
    Decides
  Risks
    What could slip
    Plan B
  Dates
    Start
    Halfway check
    Finish`,
  },
  {
    id: 'meeting', name: 'Meeting notes', layout: 'right', palette: 'bright',
    outline: `
Meeting
  Agenda
    Topic one
    Topic two
  Notes
    What was said
  Decisions
    Decision and reason
  Next steps
    [ ] Who does what
    [ ] By when`,
  },
  {
    id: 'week', name: 'Week plan', palette: 'ember',
    outline: `
This week
  Monday
    [ ] Most important thing
  Tuesday
    [ ] Most important thing
  Wednesday
    [ ] Most important thing
  Thursday
    [ ] Most important thing
  Friday
    [ ] Most important thing
    Look back
  Weekend
    Rest`,
  },
  {
    id: 'swot', name: 'SWOT', palette: 'bright', line: 'straight', spacing: 'roomy',
    outline: `
SWOT
  Strengths
    What works well
    What only we have
  Weaknesses
    What slows us down
    What we lack
  Opportunities
    What is changing
    Who is not served
  Threats
    Who else is moving
    What could cost us`,
  },
  {
    id: 'decision', name: 'Decision', palette: 'harbour',
    outline: `
Should we?
  For
    Strongest reason
    Second reason
  Against
    Biggest worry
    Cost
  Other options
    Wait
    Do a smaller version
  Decide
    What we need to know
    Date`,
  },
  {
    id: 'goals', name: 'Goals', layout: 'down', palette: 'harbour',
    outline: `
Goals this quarter
  First goal
    Result we can count
    Result we can count
  Second goal
    Result we can count
    Result we can count
  Third goal
    Result we can count`,
  },
  {
    id: 'study', name: 'Study notes', palette: 'bright',
    outline: `
Subject
  Key ideas
    In my own words
    Example
  Terms
    Word and meaning
  How it connects
    To what I know
    To the next chapter
  Still unclear
    Ask about this
  Test myself
    [ ] Explain it without notes`,
  },
  {
    id: 'team', name: 'Team chart', layout: 'down', palette: 'ink', line: 'angled',
    outline: `
Lead
  Product
    Design
    Research
  Engineering
    Web
    Mobile
  Growth
    Content
    Support`,
  },
  {
    id: 'launch', name: 'Launch checklist', layout: 'right', palette: 'ember',
    outline: `
Launch
  Before
    [ ] Name and domain
    [ ] Page is live
    [ ] Someone else tried it
  On the day
    [ ] Post it
    [ ] Answer every reply
    [ ] Watch for errors
  After
    [ ] Thank early users
    [ ] Write down what happened
    [ ] Choose the next step`,
  },
  {
    id: 'trip', name: 'Trip', palette: 'bright',
    outline: `
Trip
  Getting there
    [ ] Tickets
    [ ] Documents
  Stay
    Address
    Check-in time
  See
    Must see
    If it rains
  Eat
    Places to try
  Pack
    [ ] Chargers
    [ ] Something warm`,
  },
  {
    id: 'article', name: 'Article outline', layout: 'right', palette: 'ink',
    outline: `
Working title
  Reader
    What they already know
    What they want
  Opening
    The moment it starts
  Middle
    Point and proof
    Point and proof
    What went wrong
  End
    What to do next
  Sources
    Link and date`,
  },
];

export function templateDoc(id) {
  const t = TEMPLATES.find((x) => x.id === id) ?? TEMPLATES[0];
  const doc = docFromForest(parseOutline(t.outline), t.name);
  for (const key of ['layout', 'palette', 'line', 'spacing']) if (t[key]) doc[key] = t[key];
  return doc;
}
