import { lazyGame } from './lazy';

// The classroom games for the list of mini-games. Their code comes with the
// first start (lazy.ts).

/** Games that need the sounds of a classroom. */
export const CLASSROOM_GAMES: readonly string[] = [
  'sneakphone',
  'paperthrow',
  'quiz',
  'attendance',
  'presentation',
];

/** What the card offers to somebody who sits down in a classroom. */
export const SEAT_MENU = [
  {
    id: 'sneakphone',
    mode: 'day',
    title: "Don't get caught",
    text: 'Phone in your lap, teacher at the board',
  },
  {
    id: 'paperthrow',
    mode: 'round',
    title: 'Paper throw',
    text: 'The bin, the fan and fourteen sheets',
  },
  {
    id: 'quiz',
    mode: 'surprise',
    title: 'Surprise quiz',
    text: 'Three neighbours whisper. Whom do you trust?',
  },
  {
    id: 'presentation',
    mode: 'talk',
    title: 'Presentation day',
    text: 'Your turn at the front',
  },
  {
    id: 'attendance',
    mode: 'arrows',
    title: 'Attendance rush',
    text: 'Wrong room! Yours is reading the register',
  },
] as const;

export const sneakphone = lazyGame(
  'sneakphone',
  "Don't get caught",
  [
    { id: 'day', label: 'All three teachers' },
    { id: 'khansi', label: 'Sir Khansi (easy)' },
    { id: 'achanak', label: "Ma'am Achanak" },
    { id: 'radar', label: 'Sir Radar (hard)' },
  ],
  () => import('./sneak').then((m) => m.startSneak),
);

export const paperthrow = lazyGame(
  'paperthrow',
  'Paper throw',
  [{ id: 'round', label: 'Five desks' }],
  () => import('./paperthrow').then((m) => m.startPaper),
);

/** A mode of the class quiz, which has its own entry. */
export const surprise = lazyGame(
  'surprise',
  'Surprise quiz',
  [{ id: 'surprise', label: 'Surprise quiz' }],
  () => import('./surprise').then((m) => m.startSurprise),
);

export const attendance = lazyGame(
  'attendance',
  'Attendance rush',
  [
    { id: 'arrows', label: 'With arrows' },
    { id: 'memory', label: 'Without arrows' },
  ],
  () => import('./attendance').then((m) => m.startAttendance),
  { walks: true },
);

export const presentation = lazyGame(
  'presentation',
  'Presentation day',
  [{ id: 'talk', label: 'My turn' }],
  () => import('./presentation').then((m) => m.startPresentation),
);
