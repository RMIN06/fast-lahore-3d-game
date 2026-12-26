import { badminton } from './badminton/game';
import { basketball } from './basketball/game';
import { card as bikeCard } from './bikerepair/card';
import { bookhunt } from './bookhunt/game';
import { chess } from './chess/game';
import {
  attendance,
  paperthrow,
  presentation,
  sneakphone,
} from './classroom/games';
import { cricket } from './cricket/game';
import { futsal } from './futsal/game';
import { askFirst, lazyGame } from './lazy';
import { labdebug } from './labdebug/game';
import { quiz } from './quiz/game';
import { tabletennis } from './tabletennis/game';
import {
  examweek,
  fypdemo,
  rumours,
  radio,
  farewell,
  societyweek,
} from '../stories/defs';
import {
  afterdark,
  fogfriend,
  ghostrace,
  kites,
  photohunt,
  raindash,
} from './world/defs';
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
  sneakphone,
  paperthrow,
  attendance,
  presentation,
  fypdemo,
  examweek,
  rumours,
  radio,
  farewell,
  societyweek,
  chess: askFirst(chess, 'Against the computer. You choose the colour next.'),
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
  parkingpuzzle: lazyGame({
    id: 'parkingpuzzle',
    title: 'Free your motorbike',
    about:
      'Everybody parked after you. Bikes and carts roll only forwards and backwards: clear the way so that the red bike gets out on the right.',
    modes: [
      { id: 'first', label: 'From the first yard' },
      { id: 'middle', label: 'Full yards' },
      { id: 'hard', label: 'Friday evening' },
    ],
    load: () => import('./parkingpuzzle/game').then((m) => m.parkingpuzzle),
  }),
  streetcricket: lazyGame({
    id: 'streetcricket',
    title: 'Street cricket',
    about:
      'Tape ball, house rules, nobody runs. Bounce the ball to the walls for runs; on the full it is out, and so is one hand after one bounce.',
    modes: [{ id: 'three', label: 'Three quick rounds' }],
    load: () => import('./streetcricket/game').then((m) => m.streetcricket),
  }),
  bikerepair: lazyGame({
    id: 'bikerepair',
    title: 'The bike won’t start',
    about:
      'A friend’s motorbike is dead. Kick it, listen, look at the parts and find out why. Click looks, holding works.',
    card: bikeCard,
    modes: [
      { id: 'friends', label: 'Seven friends' },
      { id: 'mystery', label: 'Mystery faults' },
    ],
    load: () => import('./bikerepair/game').then((m) => m.bikerepair),
  }),
  raindash,
  photohunt,
  fogfriend,
  ghostrace,
  kites,
  afterdark,
  armwrestling: lazyGame({
    id: 'armwrestling',
    title: 'Arm wrestling',
    about:
      'Best of three. A ring closes round the hands: click when it meets them to push. When the other one pushes, hold the right button.',
    modes: [
      { id: 'easy', label: 'Easy opponent' },
      { id: 'medium', label: 'Medium opponent' },
      { id: 'strong', label: 'Strong opponent' },
    ],
    load: () => import('./armwrestling/game').then((m) => m.armwrestling),
  }),
  bombfblock: lazyGame({
    id: 'bombfblock',
    title: 'Bomb F Block',
    about:
      'The university wants the old block gone and took the cheapest offer: the students. Four toy boxes, one guard, one red button.',
    card: {
      goal: 'Put a box at each corner of the empty F Block, get everybody behind the safe line and press the red button.',
      keys: [
        ['WASD', 'walk'],
        ['Shift', 'run'],
        ['E', 'pick up a box, press the button'],
        ['Hold E', 'put a box down'],
      ],
      picture: '/games/cards/bombfblock.webp',
    },
    modes: [{ id: 'boom', label: 'The big boom' }],
    load: () => import('./bombfblock/game').then((m) => m.bombfblock),
  }),
};
