import { hash } from '../npc';
import type { Vec3 } from '../npc';

// For pickers: import these from here, not from ./index, which imports the pickers.

/** The yaw that looks from one place to another. */
export const yawTo = (from: Vec3, to: Vec3): number =>
  Math.atan2(from[0] - to[0], from[2] - to[2]);

/** One moment that two people share. */
export interface Moment {
  /** On the clock: use it as `start` of both. */
  start: number;
  /** Counts up from moment to moment, to vary what happens. */
  round: number;
  /** True for one of the two, false for the other. */
  first: boolean;
  /** 0..1, the same for both, another one every round. */
  chance: number;
}

/**
 * Two people decide for themselves and must come to the same answer. Every
 * `every` seconds a pair has one moment; both get the same one from this.
 * @example
 * const m = momentOf(ctx.id, friend.id, ctx.clock, 40);
 * // A second to turn to each other, then the clip.
 * if (ctx.clock < m.start + 4)
 *   return { act: 'social.handshake', start: m.start + 1, yaw: friend.bearing };
 */
export function momentOf(
  a: string,
  b: string,
  clock: number,
  every: number,
): Moment {
  const first = a < b;
  const pair = first ? `${a}|${b}` : `${b}|${a}`;
  const shift = (hash(pair) % 1000) / 1000;
  const round = Math.floor(clock / every - shift);
  return {
    start: (round + shift) * every,
    round,
    first,
    chance: (hash(`${pair}|${round}`) % 1000) / 1000,
  };
}
