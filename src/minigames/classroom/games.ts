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
    text: 'A silent class, a phone, and steps behind you',
  },
  {
    id: 'paperthrow',
    mode: 'round',
    title: 'Paper throw',
    text: 'Hit everything. But never the teacher',
  },
  {
    id: 'quiz',
    mode: 'surprise',
    title: 'Surprise quiz',
    text: 'Three neighbours whisper. Trust whom?',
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
    { id: 'day', label: 'My class' },
    { id: 'khansi', label: 'Sir Khamosh' },
    { id: 'achanak', label: "Ma'am Saaya" },
    { id: 'radar', label: 'Sir Nazar (hard)' },
  ],
  () => import('./sneak').then((m) => m.startSneak),
  {
    card: {
      goal: 'Save five courses on your phone before the bell. If the teacher sees the phone three times, you are out.',
      keys: [
        ['Hold Space', 'phone out: it saves'],
        ['Let go', 'hide the phone'],
        ['Mouse', 'look around, also behind you'],
        ['E', 'silence a call'],
      ],
      picture: '/games/cards/sneakphone.webp',
    },
  },
);

export const paperthrow = lazyGame(
  'paperthrow',
  'Paper throw',
  [{ id: 'round', label: 'My class' }],
  () => import('./paperthrow').then((m) => m.startPaper),
  {
    card: {
      goal: 'Hit everything with a ball of paper: bin, sleeper, bottle, fan and a hand. Never hit the teacher.',
      keys: [
        ['Mouse', 'aim'],
        ['Hold Space', 'more power'],
        ['Let go', 'throw'],
        ['Q', 'put the arm down'],
      ],
      picture: '/games/cards/paperthrow.webp',
    },
  },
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
