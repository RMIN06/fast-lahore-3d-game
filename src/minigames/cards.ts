import { card as futsalMatch } from './futsal/card';
import { LENS_GAMES } from '../state/zoom';
import type { MiniGameId } from './schema';
import type { GameCard, MiniGameDef } from './types';

// What the small games of the first months say before they begin: the goal in a
// sentence and every key. The words follow the code of each game (`help`, the
// key handlers), so change them together.
// The sports show their keys on their setup screen (GroundMenu.tsx), all others
// on the start card.

type Card = GameCard | ((mode: string) => GameCard);

const bat: GameCard = {
  goal: 'Hit the ball when the needle is in the green, and run.',
  keys: [
    ['Mouse', 'turn the arrow until it is green (or A D)'],
    ['Left click', 'hit along the ground, for a four'],
    ['Right click', 'hit high, for a six'],
    ['Shift + click', 'special stroke for this ball'],
    ['Space', 'block'],
    ['W / S', 'before the hit: front or back foot'],
    ['W', 'after the hit: run (S: go back)'],
  ],
};
const bowl: GameCard = {
  goal: 'Choose a ball and where it lands, then let go in the green.',
  keys: [
    ['Mouse', 'where the ball lands (or WASD)'],
    ['1–8', 'which ball'],
    ['9', 'where the fielders stand'],
    ['F', 'draw a field of your own'],
    ['Hold left mouse', 'run in, let go in the green'],
  ],
};
const cricket = (mode: string): GameCard =>
  mode === 'bowling'
    ? bowl
    : mode === 'match'
      ? {
          goal: 'Bat and bowl. Whoever has more runs at the end wins.',
          keys: [
            ['Mouse', 'aim (or A D)'],
            ['Left click', 'batting: for a four'],
            ['Right click', 'batting: for a six'],
            ['Space', 'batting: block'],
            ['Shift + click', 'batting: special stroke'],
            ['W / S', 'batting: front or back foot, then run or go back'],
            ['1–8', 'bowling: which ball'],
            ['9 / F', 'bowling: move the fielders, or draw your own field'],
            ['Hold left mouse', 'bowling: run in, let go in the green'],
          ],
        }
      : bat;

const penalties: GameCard = {
  goal: 'Five kicks each: shoot, then keep the goal.',
  keys: [
    ['WASD', 'move the ring: the ball goes there (or the mouse)'],
    ['Hold K', 'power, let go in the green (or the left mouse button)'],
    ['A / D', 'as keeper: dive when you see the ball go'],
  ],
};
const futsal = (mode: string): GameCard =>
  mode === 'penalties' ? penalties : futsalMatch;

const duel: GameCard = {
  goal: 'One against one. Get free, then let go of the shot in the green.',
  keys: [
    ['WASD', 'run'],
    ['Shift', 'run faster'],
    ['Hold left mouse', 'shoot, let go in the green'],
    ['Right click', 'fake a shot'],
    ['Space', 'dribble past him; in defence jump'],
    ['F', 'in defence: steal the ball'],
  ],
};
const shooting: GameCard = {
  goal: 'Aim, and let go in the green.',
  keys: [
    ['Mouse', 'aim'],
    ['Hold left mouse', 'power, let go in the green'],
  ],
};
const basketball = (mode: string): GameCard =>
  mode === 'freethrows' || mode === 'shootout' ? shooting : duel;

const badminton: GameCard = {
  goal: 'Hit the shuttle when the needle is in the green. You run by yourself.',
  keys: [
    ['Mouse', 'aim left or right (or A D)'],
    ['Left click', 'serve; the safe stroke: clear, drive, lift'],
    ['Right click', 'smash, only when it comes high'],
    ['Space', 'the soft one: drop, net shot'],
  ],
};
const tabletennis: GameCard = {
  goal: 'Hit the ball when the needle is in the green. You move by yourself.',
  keys: [
    ['Mouse', 'aim left or right (or A D)'],
    ['Left click', 'serve; topspin, the safe stroke'],
    ['Right click', 'smash, only when it comes high'],
    ['Space', 'the soft one: block, push'],
    ['Hold S', 'with a stroke: lob, when nothing else helps'],
  ],
};

const chess: GameCard = {
  goal: 'Checkmate the king of the other side.',
  keys: [
    ['Drag', 'move a piece, or click it and then its square'],
    ['Arrows', 'choose a square, Enter takes it'],
    ['H', 'a hint'],
    ['U', 'take a move back'],
    ['Right drag', 'turn the view'],
    ['C', 'look from above'],
  ],
};
const carrom: GameCard = {
  goal: 'Pocket all coins of your colour first. The red queen must be won and covered before your last coin.',
  keys: [
    ['Drag', 'put the striker on your line (or A D)'],
    ['Mouse', 'aim (or ← →)'],
    ['Hold left mouse', 'power, let go to flick'],
    ['↑ / ↓', 'power (with Shift: finer)'],
    ['Enter', 'flick'],
    ['C', 'look from above'],
  ],
};
const chairush: GameCard = {
  goal: 'Serve everybody at the counter before they lose patience, and give exact change.',
  keys: [
    ['Left click', 'use a thing, serve a guest'],
    ['Q / W / E', 'tea: milk, leaves, sugar'],
    ['R / T', 'light a flame, pour when the pot says “pour!”'],
    ['A / S / D', 'samosa, paratha, cold drink'],
    ['1–4', 'serve the guest at this place'],
    ['U / I / O / P', 'give back 10, 20, 50, 100'],
    ['X', 'bin: throw away'],
  ],
};
const parkingpuzzle: GameCard = {
  goal: 'Bikes and carts roll only forwards and backwards. Clear the way, so that the red bike gets out on the right.',
  keys: [
    ['Drag', 'roll a bike'],
    ['Arrows', 'push the chosen one (or WASD)'],
    ['Q / E', 'choose another one'],
    ['U', 'take a move back'],
    ['H', 'show the next move'],
    ['R', 'start the yard again'],
    ['N / B', 'next yard, yard before'],
  ],
};
const streetcricket: GameCard = {
  goal: 'Tape ball, nobody runs. Bounce the ball to the walls for runs. On the full it is out, and so is one hand after one bounce.',
  keys: [
    ['Mouse', 'where to (or A D)'],
    ['Left click', 'hit hard, when the arrow is green (or Space)'],
    ['Right click', 'push softly (or Shift + Space)'],
  ],
};
const armwrestling: GameCard = {
  goal: 'Best of three. Push when the ring meets the hands, hold when the other one pushes.',
  keys: [
    ['Left click', 'push when the ring turns green (or Space, Enter)'],
    ['Hold right mouse', 'hold against a push (or F, Shift); it makes tired'],
  ],
};
const bookhunt: GameCard = {
  goal: 'Find the books by the number of their shelf before the time is over. A wrong shelf costs 5 seconds.',
  keys: [
    ['WASD', 'walk along the shelves'],
    ['Shift', 'run'],
    ['E', 'search the shelf in front of you'],
  ],
};

export const CARDS = {
  cricket,
  futsal,
  basketball,
  badminton,
  tabletennis,
  chess,
  carrom,
  chairush,
  parkingpuzzle,
  streetcricket,
  armwrestling,
  bookhunt,
} satisfies Partial<Record<MiniGameId, Card>>;

/** These begin with a screen of their own that has the keys: no start card, and a pause of their own. */
const OWN_SETUP: ReadonlySet<string> = new Set<MiniGameId>([
  'cricket',
  'futsal',
  'basketball',
  'badminton',
  'tabletennis',
]);
export const hasSetupScreen = (id: string): boolean => OWN_SETUP.has(id);

export const cardOf = (
  def: MiniGameDef,
  mode: string,
): GameCard | undefined => {
  const card = typeof def.card === 'function' ? def.card(mode) : def.card;
  return card && LENS_GAMES.has(def.id)
    ? { ...card, keys: [...card.keys, ['Wheel', 'zoom']] }
    : card;
};
