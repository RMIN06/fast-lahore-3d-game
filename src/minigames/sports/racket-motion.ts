import type { Motion, Tracks } from './athlete';

// What the movements of both racket games share: a motion that also knows how
// it leaves the ground, and small helpers to write them down.

/** A motion that may jump: off the ground `at` seconds in, at `v` m/s upwards. */
export interface Move extends Motion {
  up?: { at: number; v: number } | undefined;
}

/** Height of a jump `t` seconds after the feet left the ground. */
export const jumpAt = (v: number, t: number) =>
  t <= 0 ? 0 : Math.max(0, v * t - 4.905 * t * t);

/**
 * The rows of `m` up to `until`: strokes that begin alike can follow from the
 * same wound-up racket, and the other one cannot read them.
 */
export const begin = (m: Motion, key: keyof Tracks, until: number) =>
  (m.tracks[key] ?? []).filter(([t]) => t! <= until);

/** The same stroke with some tracks written anew. */
export const variant = (m: Move, tracks: Tracks, more: Partial<Move> = {}) => ({
  ...m,
  ...more,
  tracks: { ...m.tracks, ...tracks },
});
