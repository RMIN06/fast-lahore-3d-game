import {
  attackDecay,
  blur,
  buf,
  burst,
  low,
  mix,
  pink,
  range,
  seconds,
  shape,
  strike,
  sweep,
  vary,
} from '../../world/audio-dsp';
import type { Recipes } from '../recipe';

// An accident of the player: a dull hit through clothes, a fall that is felt
// more than heard, and the first breath afterwards. Nothing breaks, no voice.

export default {
  /** Something hits the player: cloth and a bag, no bones. */
  hit: {
    lufs: -22,
    takes: 3,
    half: true,
    out: 0.05,
    make: (sr, r) => {
      const out = buf(seconds(sr, 0.4));
      strike(
        out,
        sr,
        0.003,
        vary(
          [
            [86, 1, 0.12],
            [151, 0.6, 0.08],
          ],
          r,
        ),
        1.1,
        0.004,
      );
      burst(out, sr, r, 0.002, 0.07, 'low', 520, 0.7, 0.8, 0.004);
      return burst(out, sr, r, 0.05, 0.12, 'band', 700, 0.6, 0.16, 0.02);
    },
  },
  /** Health is at 0: a sack falls in the next room, and the ears close. */
  thud: {
    lufs: -16,
    takes: 1,
    half: true,
    out: 0.4,
    make: (sr, r) => {
      const n = seconds(sr, 1.9);
      const out = buf(n);
      for (const [at, g] of [
        [0.004, 1],
        [0.21, 0.34],
      ] as const) {
        strike(
          out,
          sr,
          at,
          vary(
            [
              [47, 1, 0.42],
              [79, 0.6, 0.26],
              [133, 0.25, 0.12],
            ],
            r,
          ),
          1.5 * g,
          0.006,
        );
        burst(out, sr, r, at, 0.14, 'low', 260, 0.7, 0.9 * g, 0.006);
      }
      const hush = low(pink(n, r), sr, 170);
      shape(hush, attackDecay(sr, 0.12, 1.5));
      mix(out, hush, 0, 0.5);
      return blur(out, sr, 0.8, 0.2, 0.5);
    },
  },
  /** Awake: one breath in through the nose, and out. */
  breath: {
    lufs: -30,
    takes: 2,
    half: true,
    out: 0.1,
    make: (sr, r) => {
      const out = buf(seconds(sr, 1.7));
      for (const [at, long, from, to, g] of [
        [0, 0.7, 700, 1500, 1],
        [0.82, 0.8, 1100, 480, 0.6],
      ] as const) {
        const n = seconds(sr, long * range(r, 0.94, 1));
        const air = sweep(
          pink(n, r),
          sr,
          'band',
          (i) => from + ((to - from) * i) / n,
          0.8,
        );
        shape(air, (i) => Math.sin((Math.PI * i) / n) ** 1.4);
        mix(out, air, Math.round(at * sr), g);
      }
      return out;
    },
  },
} satisfies Recipes;
