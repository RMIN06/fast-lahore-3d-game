import type { Vec3 } from '../types';

export type Step =
  | 'find'
  | 'plant'
  | 'dark'
  | 'out'
  | 'button'
  | 'count'
  | 'show'
  | 'again'
  | 'ruins'
  /** Out of time, or caught too often. */
  | 'lost';

/** Boxes for the block: one at each corner. */
export const NEED = 4;
/** Of all the bombs somebody has earned, so many go into the bag. */
export const mostHeld = (bombs: number): number =>
  Math.min(NEED, Math.max(0, Math.floor(bombs)));
/** One to ten, as everybody counts along. */
export const URDU = [
  'ek',
  'do',
  'teen',
  'chaar',
  'paanch',
  'chhe',
  'saat',
  'aath',
  'nau',
  'das',
] as const;

/**
 * Cars: between the hiding places, which lie far apart, and on the way to the
 * safe line. Nowhere else: not under the eyes of the guard, not in the ruins.
 */
export const mayRide = (step: Step, film: boolean): boolean =>
  !film && (step === 'find' || step === 'out');
/** Films and black: nobody is hurt then. */
export const isFilm = (step: Step): boolean =>
  step === 'dark' ||
  step === 'count' ||
  step === 'show' ||
  step === 'again' ||
  step === 'lost';
/** So near a box E means the box, not a car beside it (m). */
export const BOX_FIRST = 3;

/** The tape stands so far before the line; a car reaches over its own middle (m). */
const TAPE = 5.6,
  LONG = 2.2,
  /** Among the people at the line is good enough, and so is far away. */
  BESIDE = 9,
  FAR = 70;
/** So long everybody waits for a car that is not moved (s). */
export const CAR_WAIT = 25;
/** Does a car at (x, z) stand well enough for the blast? */
export function carSafe(
  x: number,
  z: number,
  line: Vec3,
  /** Yaw from the line to the block. */
  toBlock: number,
  middle: Vec3,
): boolean {
  const dx = x - line[0],
    dz = z - line[2];
  if (Math.hypot(dx, dz) < BESIDE) return true;
  if (Math.hypot(x - middle[0], z - middle[2]) > FAR) return true;
  const ahead = -dx * Math.sin(toBlock) - dz * Math.cos(toBlock);
  return ahead < TAPE - LONG;
}
