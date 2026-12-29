import { badminton } from './badminton/game';
import { basketball } from './basketball/game';
import { card as bikeCard } from './bikerepair/card';
import { bookhunt } from './bookhunt/game';
import { CARDS } from './cards';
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
  futsal: { ...futsal, card: CARDS.futsal },
  cricket: { ...cricket, card: CARDS.cricket },
  basketball: { ...basketball, card: CARDS.basketball },
  badminton: { ...badminton, card: CARDS.badminton },
  tabletennis: { ...tabletennis, card: CARDS.tabletennis },
  bookhunt: { ...bookhunt, card: CARDS.bookhunt },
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
  chess: askFirst({ ...chess, card: CARDS.chess }),
  carrom: lazyGame({
    id: 'carrom',
    title: 'Carrom',
    card: CARDS.carrom,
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
    card: CARDS.chairush,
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
    card: CARDS.parkingpuzzle,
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
    card: CARDS.streetcricket,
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
    card: CARDS.armwrestling,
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
      goal: 'Find four beeping toy boxes, put one at each corner of the empty F Block and press the red button from the safe line. Be faster than the clock, and stay out of the lamp of the guard.',
      keys: [
        ['WASD', 'walk'],
        ['Shift', 'run'],
        ['E', 'pick up a box, take a car, press the button'],
        ['Hold E', 'put a box down'],
      ],
      picture: '/games/cards/bombfblock.webp',
    },
    modes: [{ id: 'boom', label: 'The big boom' }],
    load: () => import('./bombfblock/game').then((m) => m.bombfblock),
  }),
};
