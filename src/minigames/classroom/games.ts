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
    text: 'Very hard. A silent class, a phone, and steps behind you',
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
    text: 'Books closed! Ten questions on paper',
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
    { id: 'khansi', label: 'Sir Khamosh (hard)' },
    { id: 'achanak', label: "Ma'am Saaya (harder)" },
    { id: 'radar', label: 'Sir Nazar (nearly impossible)' },
  ],
  () => import('./sneak').then((m) => m.startSneak),
  {
    card: {
      goal: 'Save five courses on your phone before the bell. Every look is heard first, but the teacher bluffs and learns your habits. Seen twice: the office.',
      keys: [
        ['Hold Space', 'phone out: it saves'],
        ['Arrows', 'answer the page (or WASD)'],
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
        ['Mouse', 'aim (or the arrow keys)'],
        ['Hold Space', 'more power'],
        ['Let go', 'throw'],
        ['Q', 'put the arm down'],
      ],
      picture: '/games/cards/paperthrow.webp',
    },
  },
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
      ['F', 'once: Zain asks for more time'],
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
      ['Click, C or E', 'wake the one who sleeps'],
    ],
    picture: '/games/cards/presentation.webp',
  },
  load: () =>
    import('./presentation').then((m) => ({ ...presentation, ...m.game })),
});
