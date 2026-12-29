import type { Motion } from '../sports/athlete';
import {
  BACK_HEEL,
  BACK_HEEL_L,
  CHIP,
  CHIP_L,
  HEADER,
  PASS_INSIDE,
  PASS_INSIDE_L,
  PASS_OUTSIDE,
  PASS_OUTSIDE_L,
  SHOT_LACES,
  SHOT_LACES_L,
  SHOT_PLACED,
  SHOT_PLACED_L,
  TOE_POKE,
  TOE_POKE_L,
  VOLLEY,
  VOLLEY_L,
} from '../sports/motion-futsal';
import type { Kicked, Verdict } from './events';
import type { Level } from './think';

// Which kick fits the moment, how good the power was, and who falls for a
// feint. Pure logic; heights in metres above the ground, power 0..1.

/** From here on a ball is hit in the air, and from here with the head. */
export const AIR = 0.38,
  HEAD = 1.2,
  /** Nobody gets higher than this. */
  TOP = 2.15;

/** [right foot, left foot] */
export const KICKS: Record<Kicked, readonly [Motion, Motion]> = {
  laces: [SHOT_LACES, SHOT_LACES_L],
  placed: [SHOT_PLACED, SHOT_PLACED_L],
  poke: [TOE_POKE, TOE_POKE_L],
  volley: [VOLLEY, VOLLEY_L],
  header: [HEADER, HEADER],
  inside: [PASS_INSIDE, PASS_INSIDE_L],
  outside: [PASS_OUTSIDE, PASS_OUTSIDE_L],
  chip: [CHIP, CHIP_L],
  heel: [BACK_HEEL, BACK_HEEL_L],
};

/** A shot with less power than this, from nearer than this (m), is placed: it bends. */
export const PLACED = 0.62,
  BENDS = 9;
/**
 * Spin about the upright axis (rad/s) for a placed shot that goes `along` the
 * court to `to` across it: out round the keeper and back in at the post.
 */
export const curl = (along: number, to: number) =>
  Math.sign(along) * Math.sign(to) * 95 * Math.min(1, Math.abs(to));
/** So long a chip at the goal is in the air (s): over a keeper who comes out. */
export const chipTime = (metres: number) =>
  Math.min(1.4, Math.max(1, 0.85 + metres * 0.045));

/** The shot for a ball at this height, this far from the goal. */
export function shotFor(
  height: number,
  power: number,
  metres: number,
  luck: number,
): Kicked {
  if (height > HEAD) return 'header';
  if (height > AIR) return 'volley';
  if (power < 0.2 && metres < 9) return 'poke';
  if (metres < BENDS && power < PLACED) return luck < 0.72 ? 'placed' : 'laces';
  return 'laces';
}

/**
 * The pass: `turn` is the way to the friend seen from the body (rad, left
 * positive), `blocked` when somebody stands in between.
 */
export function passFor(
  height: number,
  turn: number,
  metres: number,
  blocked: boolean,
  luck: number,
): Kicked {
  if (height > HEAD) return 'header';
  if (Math.abs(turn) > 2.3 && metres < 9) return 'heel';
  if (blocked && metres > 3.5) return 'chip';
  if (Math.abs(turn) > 0.45 && Math.abs(turn) < 1.5 && luck < 0.55)
    return 'outside';
  return 'inside';
}

/** The bar: where a shot is best, and from where on it goes over. */
export const POWER: Record<
  Level,
  { green: readonly [number, number]; over: number; help: number }
> = {
  // `help`: this near beside the post the ball still finds the goal (m).
  easy: { green: [0.42, 0.84], over: 0.97, help: 0.7 },
  normal: { green: [0.48, 0.8], over: 0.93, help: 0.25 },
  hard: { green: [0.54, 0.76], over: 0.9, help: 0 },
};
export function verdictOf(power: number, level: Level): Verdict {
  const { green, over } = POWER[level];
  return power >= over
    ? 'over'
    : power > green[1]
      ? 'hard'
      : power >= green[0]
        ? 'perfect'
        : power < green[0] - 0.22
          ? 'soft'
          : 'none';
}

/** Metres to a man in front of whom a feint looks best. */
const BEST = [0.9, 2.1] as const;
const FALLS: Record<Level, number> = { easy: 0.9, normal: 0.7, hard: 0.5 };
/**
 * Does he go the wrong way? `metres` to him, `front` is how much he stands in
 * front of you (1) or behind (−1). Doing it again and again gives it away.
 */
export function falls(
  metres: number,
  front: number,
  level: Level,
  again: number,
  luck: number,
): boolean {
  if (metres > 3 || front < 0.1) return false;
  const off =
    metres < BEST[0] ? BEST[0] - metres : Math.max(0, metres - BEST[1]);
  return luck < FALLS[level] * Math.max(0, 1 - off * 0.8) * 0.75 ** again;
}
