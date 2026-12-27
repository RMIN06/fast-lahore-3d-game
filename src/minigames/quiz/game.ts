import { lazyGame } from '../lazy';
import type { MiniGameDef } from '../types';

// Class quiz: a surprise paper of ten questions, played in a real class
// (src/minigames/classroom/surprise.ts). There is one way to play it, so nobody
// is asked for one.

const MODE = 'surprise';
const def = lazyGame({
  id: 'quiz',
  title: 'Class quiz',
  modes: [{ id: MODE, label: 'Ten questions' }],
  card: {
    goal: 'Tick five of ten boxes right before the papers are collected.',
    picture: '/games/cards/quiz.webp',
    keys: [
      ['1 2 3 4', 'tick a box (or click it)'],
      ['A D', 'hold: ask a neighbour'],
      ['W', 'hold: look up'],
      ['Space', 'turn the sheet'],
      ['E', 'hand in'],
    ],
  },
  about: 'Ten questions, four minutes, and the teacher walks around.',
  load: () =>
    import('../classroom/surprise').then((m) => ({
      ...quiz,
      start: m.startSurprise,
    })),
});

export const quiz: MiniGameDef = {
  ...def,
  start: (ctx) => def.start(ctx, MODE),
};
