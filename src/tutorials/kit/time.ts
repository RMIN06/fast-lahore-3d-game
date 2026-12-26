// Time on the stage. Everything is worked out from `t` (seconds since the step
// began), so a picture can be paused, repeated and tested.

export type Ease = (k: number) => number;

export const clamp = (v: number, lo = 0, hi = 1): number =>
  v < lo ? lo : v > hi ? hi : v;
export const lerp = (a: number, b: number, k: number): number =>
  a + (b - a) * k;

/** How a movement starts and stops. `smooth` is right for nearly everything. */
export const ease = {
  linear: (k: number) => k,
  smooth: (k: number) => k * k * (3 - 2 * k),
  /** Slow start, for something that falls or takes a run-up. */
  in: (k: number) => k * k,
  /** Quick start, soft stop: a throw, a sign that slides in. */
  out: (k: number) => 1 - (1 - k) * (1 - k),
  /** Goes a little too far and comes back: stamps, boxes, buttons. */
  back: (k: number) => 1 + 2.7 * (k - 1) ** 3 + 1.7 * (k - 1) ** 2,
  /** Falls and jumps a few times. */
  bounce: (k: number) => {
    const n = 7.5625;
    if (k < 1 / 2.75) return n * k * k;
    if (k < 2 / 2.75) return n * (k - 1.5 / 2.75) ** 2 + 0.75;
    if (k < 2.5 / 2.75) return n * (k - 2.25 / 2.75) ** 2 + 0.9375;
    return n * (k - 2.625 / 2.75) ** 2 + 0.984375;
  },
} satisfies Record<string, Ease>;

/** 0 before `a`, 1 after `b`, and an eased way between: the most used helper. */
export const between = (
  t: number,
  a: number,
  b: number,
  how: Ease = ease.smooth,
): number => how(clamp((t - a) / (b - a || 1e-6)));

/** 0, then 1 from `a` to `b`, then 0 again, with soft edges of `edge` seconds. */
export const during = (t: number, a: number, b: number, edge = 0.25): number =>
  Math.min(between(t, a, a + edge), 1 - between(t, b - edge, b));

/** 0..1 again and again: `loop(t, 0.8)` is the phase of a step of 0.8 s. */
export const loop = (t: number, seconds: number): number => {
  const k = (t / seconds) % 1;
  return k < 0 ? k + 1 : k;
};
/** Swings softly between 0 and 1. */
export const swing = (t: number, seconds: number): number =>
  0.5 - 0.5 * Math.cos((t / seconds) * Math.PI * 2);

/** Something that appears with a pop: 0 before `at`, too big for a moment, then 1. */
export const pop = (t: number, at: number, seconds = 0.35): number =>
  t <= at ? 0 : between(t, at, at + seconds, ease.back);

/** A number that goes through given values: `[[0, 100], [1.2, 400], [2, 380]]`. */
export function through(
  t: number,
  keys: readonly (readonly [at: number, value: number])[],
  how: Ease = ease.smooth,
): number {
  let before = keys[0]!;
  if (t <= before[0]) return before[1];
  for (const key of keys) {
    if (t < key[0])
      return lerp(before[1], key[1], between(t, before[0], key[0], how));
    before = key;
  }
  return before[1];
}

/** The same for a point: `[[0, 100, 400], [1, 300, 400]]` (seconds, x, y). */
export function walkThrough(
  t: number,
  keys: readonly (readonly [at: number, x: number, y: number])[],
  how: Ease = ease.smooth,
): [x: number, y: number] {
  let before = keys[0]!;
  if (t <= before[0]) return [before[1], before[2]];
  for (const key of keys) {
    if (t < key[0]) {
      const k = between(t, before[0], key[0], how);
      return [lerp(before[1], key[1], k), lerp(before[2], key[2], k)];
    }
    before = key;
  }
  return [before[1], before[2]];
}

/** A thrown thing at 0..1 of its way from a to b, `high` px above the straight line. */
export const fly = (
  k: number,
  from: readonly [number, number],
  to: readonly [number, number],
  high: number,
): [x: number, y: number] => [
  lerp(from[0], to[0], k),
  lerp(from[1], to[1], k) - 4 * high * k * (1 - k),
];

/** Looks like chance, but is always the same for the same number: 0..1. */
export const chance = (n: number): number => {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return s - Math.floor(s);
};

/** A knock at `at` that shakes the picture for a moment (px). */
export const shake = (
  t: number,
  at: number,
  px = 6,
  seconds = 0.4,
): [x: number, y: number] => {
  const k = (t - at) / seconds;
  if (k < 0 || k > 1) return [0, 0];
  const a = px * (1 - k) ** 2;
  return [Math.sin(t * 71) * a, Math.cos(t * 83) * a];
};
