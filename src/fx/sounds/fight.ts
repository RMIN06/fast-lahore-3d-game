import {
  attackDecay,
  band,
  blur,
  buf,
  burst,
  hump,
  low,
  mix,
  pink,
  range,
  seconds,
  shape,
  strike,
  vary,
} from '../../world/audio-dsp';
import type { Mode } from '../../world/audio-dsp';
import type { Recipes } from '../recipe';

// Two students push each other about (src/fight): cloth, a dull "tup", a breath,
// a shoe. No crack of bones, nothing sharp. Computed, own work.

/** A fist on a padded chest: deep, and gone at once. */
const CHEST: readonly Mode[] = [
  [86, 1, 0.09],
  [141, 0.5, 0.06],
  [233, 0.16, 0.035],
];

export default {
  /** A sleeve goes through the air. */
  cloth: {
    lufs: -31,
    takes: 4,
    out: 0.05,
    make: (sr, r) => {
      const long = range(r, 0.17, 0.25);
      const n = seconds(sr, long);
      const x = band(pink(n, r), sr, range(r, 620, 900), 0.7);
      return low(shape(x, hump(n)), sr, 2600);
    },
  },
  /** The fist arrives. */
  tup: {
    lufs: -23,
    takes: 5,
    half: true,
    out: 0.06,
    make: (sr, r) => {
      const out = buf(seconds(sr, 0.3));
      strike(out, sr, 0.003, vary(CHEST, r, 0.07), 1, 0.004);
      burst(out, sr, r, 0.002, 0.05, 'low', 520, 0.6, 0.5, 0.003);
      return blur(low(out, sr, 900), sr, 0.4, 0.1);
    },
  },
  /** A shoe, and somebody who is moved by it: lower and longer. */
  thud: {
    lufs: -22,
    takes: 4,
    half: true,
    out: 0.08,
    make: (sr, r) => {
      const out = buf(seconds(sr, 0.42));
      strike(
        out,
        sr,
        0.004,
        vary(
          CHEST.map(([f, g, t]) => [f * 0.82, g, t * 1.5] as const),
          r,
          0.06,
        ),
        1,
        0.006,
      );
      burst(out, sr, r, 0.003, 0.09, 'low', 430, 0.6, 0.55, 0.005);
      return blur(low(out, sr, 760), sr, 0.4, 0.12);
    },
  },
  /** Drawn in through the nose, before a blow: the moment to jump aside. */
  breath: {
    lufs: -30,
    takes: 4,
    out: 0.05,
    make: (sr, r) => {
      const n = seconds(sr, range(r, 0.26, 0.34));
      const x = band(pink(n, r), sr, range(r, 1050, 1400), 0.9);
      // Rises, and is held.
      return low(
        shape(
          x,
          (i) => Math.pow(i / n, 1.4) * Math.min(1, (n - i) / (0.05 * sr)),
        ),
        sr,
        3000,
      );
    },
  },
  /** Both soles leave the ground and come down again. */
  shoe: {
    lufs: -28,
    takes: 4,
    out: 0.05,
    make: (sr, r) => {
      const out = buf(seconds(sr, 0.55));
      const n = seconds(sr, 0.12);
      const scrape = band(pink(n, r), sr, range(r, 700, 1000), 0.8);
      mix(out, shape(scrape, attackDecay(sr, 0.012, 0.09)), 0, 0.8);
      for (const [t, g] of [
        [0.34, 1],
        [range(r, 0.365, 0.385), 0.7],
      ] as const)
        burst(out, sr, r, t, 0.05, 'low', 600, 0.6, g, 0.003);
      return low(out, sr, 2400);
    },
  },
} satisfies Recipes;
