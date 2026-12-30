import type { Vec3 } from '../types';

// Time: how long one may look for the boxes and put them down. It is worked out
// from the real ways of this evening, so far hiding places give more of it, and
// every time the block has come down the next evening is shorter. Plain numbers.

/** The share of the time in the first evening, the second and so on. */
export const TIGHTER = [1, 0.9, 0.82, 0.75, 0.7] as const;
/** From here on it is said, and it ticks (s). */
export const WARN = 20;
/** So often he may catch somebody; then the evening is over. */
export const CATCHES = 3;

/** Metres a second on the way, with corners, doubts and rests in between. */
const PACE = 4.2,
  /** To look for one box, and to listen and wait at one corner (s). */
  LOOK = 24,
  CORNER = 17,
  /** To read the first line (s). */
  BEGIN = 12,
  /** The guard walks there as well: one has to go behind him. */
  CREEP = 2.4;

const share = (round: number) =>
  TIGHTER[Math.max(0, Math.min(TIGHTER.length - 1, Math.floor(round)))]!;
const five = (s: number) => Math.ceil(s / 5) * 5;

/** From one to the next nearest until all are visited (m). */
export function tour(
  from: Vec3,
  stops: readonly Vec3[],
  long: (a: Vec3, b: Vec3) => number,
): number {
  const left = [...stops];
  let at = from,
    sum = 0;
  while (left.length) {
    let best = 0,
      d = Infinity;
    left.forEach((s, i) => {
      const l = long(at, s);
      if (l >= d) return;
      d = l;
      best = i;
    });
    sum += d;
    at = left.splice(best, 1)[0]!;
  }
  return sum;
}
/** Seconds to find `boxes` boxes that lie on a way of `metres`. */
export const findTime = (metres: number, boxes: number, round: number) =>
  five((BEGIN + metres / PACE + boxes * LOOK) * share(round));
/** Seconds to come to the block (`there` metres) and put `boxes` boxes down round it. */
export const plantTime = (
  there: number,
  metres: number,
  boxes: number,
  round: number,
) =>
  five((BEGIN + there / PACE + metres / CREEP + boxes * CORNER) * share(round));

/** The guard of a later evening is a little quicker and sees a little farther. */
export const keener = <T extends { pace: number; sees: number }>(
  plan: T,
  round: number,
): T => {
  const n = Math.max(0, Math.min(TIGHTER.length - 1, round));
  return {
    ...plan,
    pace: plan.pace * (1 + 0.07 * n),
    sees: plan.sees * (1 + 0.05 * n),
  };
};

/** One clock. Whoever leads a group says what it shows, the others follow. */
export class Fuse {
  left: number;
  constructor(readonly whole: number) {
    this.left = whole;
  }
  /** True at the moment when the last seconds begin. */
  update(dt: number): boolean {
    const before = this.left;
    this.left = Math.max(0, before - dt);
    return before > WARN && this.left <= WARN;
  }
  /** What the leader says; small differences are only the way of the words. */
  follow(left: number) {
    if (Math.abs(left - this.left) > 0.6) this.left = left;
  }
  get out(): boolean {
    return this.left <= 0;
  }
  get late(): boolean {
    return this.left <= WARN;
  }
}
