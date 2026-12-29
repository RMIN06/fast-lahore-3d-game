import type { GameCard } from '../types';
import type { View } from './control';

const KEYS: Readonly<Record<View, GameCard['keys']>> = {
  side: [
    ['W A S D', 'run (or the arrow keys)'],
    ['J', 'tap: pass; hold: into the run; without the ball hold: win it'],
    ['K', 'hold and let go: shoot; without the ball slide'],
    ['Space', 'trick; while J or K is held: over them'],
    ['Shift', 'sprint'],
    ['L', 'change player'],
  ],
  behind: [
    ['W A S D', 'run'],
    ['Mouse', 'look around and aim'],
    ['Right click', 'pass, or ask for the ball'],
    ['Hold left mouse', 'shoot, let go in the green'],
    ['Space', 'trick'],
    ['Shift', 'sprint'],
    ['F', 'tackle, with Shift slide'],
    ['E', 'change player'],
  ],
};

/** Only with friends: alone it is chosen before the match. */
const CAMERA = ['V', 'other camera, only for you'] as const;

/** Among friends everybody is his own man all the time. */
export const keysWithFriends = (of: View): GameCard['keys'] => [
  ...KEYS[of].filter(([, what]) => what !== 'change player'),
  CAMERA,
];

let view: View = 'side';
/** The view that is chosen on the setup screen: its keys stand beside it. */
export const showKeysOf = (chosen: View, alone = true): void => {
  view = chosen;
  changes = alone;
};
/** False among friends. */
let changes = true;

/** Beside the setup screen and the pause menu. */
export const card: GameCard = {
  goal: 'Futsal on the campus court. Pass to your friends, get past the others and score more goals than they do.',
  get keys() {
    return changes ? KEYS[view] : keysWithFriends(view);
  },
};
