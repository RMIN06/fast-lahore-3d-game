import { lazyGame } from '../lazy';
import type { MiniGameDef } from '../types';

// CS lab debugging: five programs with one wrong line each, on a real screen in
// a CS lab (src/minigames/classroom/lab-class.ts). One way to play it.

const MODE = 'lab';
const def = lazyGame({
  id: 'labdebug',
  title: 'CS lab debugging',
  modes: [{ id: MODE, label: 'Five programs' }],
  card: {
    goal: 'Get three of five programs to run. A wrong repair burns the computer.',
    picture: '/games/cards/labdebug.webp',
    keys: [
      ['Mouse', 'point and click on the screen'],
      ['1 2 3', 'choose the new line'],
      ['R', 'run it'],
      ['Space', 'hold: look round'],
    ],
  },
  about: 'Find the wrong line, write it new, and run the program.',
  load: () =>
    import('../classroom/lab-class').then((m) => ({
      ...labdebug,
      start: m.startLabDebug,
    })),
});

export const labdebug: MiniGameDef = {
  ...def,
  start: (ctx) => def.start(ctx, MODE),
};
