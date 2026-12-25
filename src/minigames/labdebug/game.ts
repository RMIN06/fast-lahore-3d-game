import { QuestionGame } from '../rounds-game';
import type { Question } from '../rounds';
import type { MiniGameDef } from '../types';

// CS lab debugging puzzle: four buggy snippets from data/minigames.json,
// 45 seconds each: pick what is wrong. Played in a CS lab.

export const labdebug: MiniGameDef = {
  id: 'labdebug',
  title: 'CS lab debugging puzzle',
  modes: [{ id: 'four', label: 'Four bugs' }],
  start: (ctx) =>
    new QuestionGame(
      ctx,
      (ctx.data as { labdebug: Question[] }).labdebug,
      4,
      45,
      'bugs fixed',
      () => import('../classroom/lab-class').then((m) => m.startLabClass),
      true,
    ),
};
