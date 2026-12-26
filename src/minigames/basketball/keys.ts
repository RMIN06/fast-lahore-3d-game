import type { Key } from '../sports/tv';

// The keys of basketball as the sign at the edge shows them (src/ui/KeysBar.tsx):
// what works at this moment. What would be clever just now lights up for a
// moment in the middle as well.

export type Keys = readonly (readonly [key: string, does: string])[];

/** You have the ball. */
const RUN = ['WASD', 'run'] as const,
  FAST = ['Shift', 'run faster'] as const,
  PAST = ['Space', 'dribble past him'] as const,
  FAKE = ['Right click', 'fake a shot'] as const,
  PAUSE = ['Esc', 'pause'] as const;
export const ATTACK: Keys = [
  RUN,
  ['Hold left mouse', 'shoot'],
  PAST,
  FAST,
  FAKE,
  PAUSE,
];
/** The button is down. */
export const SHOOTS: Keys = [
  RUN,
  ['Hold left mouse', 'until the green'],
  PAST,
  FAST,
  FAKE,
  PAUSE,
];
/** You won the ball: it has to go out first. */
export const CLEAR: Keys = [['WASD', 'run behind the arc'], FAST, PAST, PAUSE];
export const GUARD: Keys = [
  ['WASD', 'stay in his way'],
  FAST,
  ['Space', 'jump at his shot'],
  ['F', 'steal the ball'],
  PAUSE,
];
export const LOOSE: Keys = [
  ['WASD', 'get the ball'],
  FAST,
  ['Space', 'jump for it'],
  PAUSE,
];
/** The way in, a repeat, after a basket. */
export const SKIP: Keys = [['Left click', 'go on'], PAUSE];

export const AIM: Keys = [
  ['Mouse', 'aim at the ring'],
  ['Hold left mouse', 'throw'],
  PAUSE,
];
export const POWER: Keys = [
  ['Mouse', 'aim at the ring'],
  ['Hold left mouse', 'until the green'],
  PAUSE,
];

/** In the middle, only at the right moment. */
export const NONE: readonly Key[] = [];
export const STEAL_NOW: readonly Key[] = [
  { key: 'F', text: 'steal', tip: true },
];
export const BLOCK_NOW: readonly Key[] = [
  { key: 'Space', text: 'jump', tip: true },
];
