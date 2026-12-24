import { hash, rng } from '../../systems/npc';

// Bowling against friends. Pure logic: where the bowler aims and when he lets
// the button go make the ball a little faster or slower. The batter's right
// moment comes earlier and passes quicker with a fast one; what a swing is
// worth stays as in src/minigames/cricket/rules.ts.

/** Where the ball may bounce: metres across the pitch and before the bat. */
export const LINE = { min: -0.6, max: 0.5 } as const;
export const LENGTH = { min: 3.6, max: 7 } as const;
/** Where it is hardest to hit. */
export const GOOD = { line: -0.2, length: 5.2 } as const;
/** Speed of the ball; 1 is the bowler of the game for one. */
export const RATE = { min: 0.92, max: 1.12 } as const;

/** Seconds of holding until the bar is full; then it runs empty again. */
export const FULL = 1;
/** Shorter than this was a click and not a run-up. */
export const TOUCH = 0.15;
/** The right moment of the click, seconds after the release at speed 1. */
export const IDEAL = 0.8;

export interface Mark {
  line: number;
  length: number;
}
export interface Bowl extends Mark {
  rate: number;
}

const within = (x: number, { min, max }: { min: number; max: number }) =>
  Math.min(max, Math.max(min, x));

/** Moves the mark, inside the fair limits. */
export function aim(mark: Mark, line: number, length: number) {
  mark.line = within(mark.line + line, LINE);
  mark.length = within(mark.length + length, LENGTH);
}

/** How full the bar is, 0..1. */
export const bar = (held: number) =>
  Math.max(0, 1 - Math.abs(held - FULL) / FULL);

/** How good the place is, 0..1. */
export const placed = (m: Mark) =>
  Math.max(
    0,
    1 - Math.hypot((m.line - GOOD.line) / 0.7, (m.length - GOOD.length) / 2),
  );

export const bowled = (mark: Mark, held: number): Bowl => ({
  line: mark.line,
  length: mark.length,
  rate:
    RATE.min +
    (RATE.max - RATE.min) * bar(held) ** 2 * (0.6 + 0.4 * placed(mark)),
});

/** What nobody chooses about a ball: the same on every computer. */
export interface Chance {
  /** Decides with the timing what a swing is worth. */
  luck: number;
  /** The computer's ball, as in the game for one. */
  bowl: Bowl;
  /** When a computer player swings, seconds after the release; undefined: not. */
  swing: number | undefined;
  /** For everything that only looks: always enough for one ball. */
  more: Float32Array;
}
export function chanceOf(seed: number, ball: number): Chance {
  const r = rng(hash(`${seed}:${ball}`));
  const luck = r();
  const bowl = { line: GOOD.line, length: 4.6 + r() * 1.5, rate: 1 };
  // Mostly near the moment, sometimes far off, now and then no shot at all.
  const off = (r() + r() + r() - 1.5) * 0.24;
  const swing = r() < 0.06 ? undefined : IDEAL + off;
  return { luck, bowl, swing, more: Float32Array.from({ length: 64 }, r) };
}
