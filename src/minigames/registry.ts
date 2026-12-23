import { badminton } from './badminton/game';
import { basketball } from './basketball/game';
import { bookhunt } from './bookhunt/game';
import { chess } from './chess/game';
import { cricket } from './cricket/game';
import { futsal } from './futsal/game';
import { askFirst, lazyGame } from './lazy';
import { labdebug } from './labdebug/game';
import { ludo } from './ludo/game';
import { quiz } from './quiz/game';
import { tabletennis } from './tabletennis/game';
import type { MiniGameId } from './schema';
import type { MiniGameDef } from './types';

/** Every mini-game module (GAMEPLAY_SPEC §7), by id. */
export const MINIGAMES: Record<MiniGameId, MiniGameDef> = {
  futsal,
  cricket,
  basketball,
  badminton,
  tabletennis,
  bookhunt,
  labdebug,
  quiz,
  chess: askFirst(chess, 'Against the computer. You choose the colour next.'),
  ludo: askFirst(ludo, 'Bring all your tokens home before the others do.'),
  carrom: lazyGame({
    id: 'carrom',
    title: 'Carrom',
    about:
      'Flick the striker and pocket all coins of your colour. The red queen must be won and covered before your last coin.',
    modes: [
      { id: 'easy', label: 'Easy' },
      { id: 'medium', label: 'Medium' },
      { id: 'hard', label: 'Hard' },
      { id: 'two', label: '2 players' },
    ],
    load: () => import('./carrom/game').then((m) => m.carrom),
  }),
  chairush: lazyGame({
    id: 'chairush',
    title: 'Chai rush',
    about:
      'You stand behind the counter at lunch time. Make tea, samosas and parathas, serve before people lose patience, and give exact change.',
    modes: [
      { id: 'week', label: 'A week at the counter' },
      { id: 'friday', label: 'Friday rush' },
      { id: 'calm', label: 'Calm practice' },
    ],
    load: () => import('./chairush/game').then((m) => m.chairush),
  }),
};
