// What the hands can do at each moment of a match, for the sign at the edge of
// the picture (src/ui/KeysBar.tsx). At most six lines, few words.

export type Keys = readonly (readonly [key: string, does: string])[];

const PAUSE = ['Esc', 'pause'] as const;

/** The bowler gets ready, runs in or the ball is on its way. */
export const BAT: Keys = [
  ['Mouse or A D', 'turn the arrow'],
  ['Left click', 'low, for four'],
  ['Right click', 'high, for six'],
  ['Shift + click', 'special stroke'],
  ['W / S', 'front or back foot'],
  ['Space', 'block'],
];
/** The ball is hit. */
export const RUN: Keys = [
  ['W', 'run'],
  ['S', 'go back'],
];
/** Both are on their way. */
export const MORE: Keys = [
  ['W', 'one more run'],
  ['S', 'go back'],
];
export const BOWL: Keys = [
  ['Mouse or WASD', 'where it lands'],
  ['1–8', 'which ball'],
  ['9', 'move the fielders'],
  ['F', 'set the field'],
  ['Hold left mouse', 'run in'],
  PAUSE,
];
export const LET_GO: Keys = [['Hold left mouse', 'until the green']];
/** The way in, a repeat, after a ball. */
export const SKIP: Keys = [['Left click', 'go on']];
/** The umpire has decided against you. */
export const REVIEW: Keys = [
  ['E', 'review'],
  ['Left click', 'go on'],
];
export const NONE: Keys = [];
