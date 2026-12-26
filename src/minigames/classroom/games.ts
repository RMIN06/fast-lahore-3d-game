import { lazyGame as wholeGame } from '../lazy';
import { lazyGame } from './lazy';
import type { MiniGameDef } from '../types';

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

export const attendance: MiniGameDef = wholeGame({
  id: 'attendance',
  title: 'Attendance rush',
  modes: [
    { id: 'arrows', label: 'With arrows' },
    { id: 'memory', label: 'Without arrows' },
  ],
  about: 'Your class is reading the register, and you are not there.',
  card: (mode) => ({
    goal: `Your class is somewhere else and the register is being read. ${
      mode === 'memory' ? 'Find the room without arrows' : 'Follow the arrows'
    } and be there before your name.`,
    keys: [
      ['W + Shift', 'run (the mouse steers)'],
      ['A D', 'dodge people, keep your balance'],
      ['E', '"Side please!"'],
      ['Space', 'slide through the door, say "Present!"'],
    ],
    picture: '/games/cards/attendance.webp',
  }),
  load: () =>
    import('./attendance').then((m) => ({ ...attendance, ...m.game })),
});

export const presentation: MiniGameDef = wholeGame({
  id: 'presentation',
  title: 'Presentation day',
  modes: [{ id: 'talk', label: 'My turn' }],
  about: 'Your turn at the front. Say what fits the slide.',
  card: {
    goal: 'Your turn at the front. Say the sentence that fits each of the five slides, and the class will stand up for you.',
    keys: [
      ['W', 'hold: walk to the front'],
      ['1 2 3', 'say a sentence'],
      ['Space', 'hold: breathe, when you cannot read'],
    ],
    picture: '/games/cards/presentation.webp',
  },
  load: () =>
    import('./presentation').then((m) => ({ ...presentation, ...m.game })),
});
