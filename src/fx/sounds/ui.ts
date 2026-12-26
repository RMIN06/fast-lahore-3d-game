import {
  attackDecay,
  blur,
  buf,
  burst,
  grains,
  low,
  mix,
  pink,
  range,
  seconds,
  shape,
  strike,
  sweep,
  TAU,
  vary,
} from '../../world/audio-dsp';
import type { Buf, Rng } from '../../world/audio-dsp';
import type { Recipes } from '../recipe';

// The office and the wall of tiles: a letter falls, a stamp bangs, a glazed tile
// breaks off, a sign is hung up. No tones in a row, only single knocks.

/** One glazed tile against another: short, hard, dull below. */
const tile = (out: Buf, sr: number, r: Rng, at: number, gain: number) => {
  strike(
    out,
    sr,
    at,
    vary(
      [
        [640, 0.5, 0.05],
        [1730, 1, 0.06],
        [3120, 0.7, 0.045],
        [5050, 0.4, 0.025],
      ],
      r,
      0.09,
    ),
    gain,
    0.0004,
  );
  return burst(out, sr, r, at, 0.018, 'band', 2600, 0.7, 0.3 * gain, 0.0008);
};

export default {
  /** A sheet sails down and lies: air under it, then a flat slap. */
  letter: {
    lufs: -25,
    takes: 3,
    out: 0.04,
    make: (sr, r) => {
      const out = buf(seconds(sr, 0.7));
      const n = seconds(sr, 0.42);
      const flutter = range(r, 15, 19);
      const air = sweep(
        pink(n, r),
        sr,
        'band',
        (i) => 700 + 1500 * Math.abs(Math.sin((Math.PI * flutter * i) / sr)),
        0.9,
      );
      shape(
        air,
        (i) =>
          Math.sin((Math.PI * i) / n) *
          (0.35 + 0.65 * Math.abs(Math.sin((Math.PI * flutter * i) / sr))),
      );
      mix(out, air, 0, 1.1);
      burst(out, sr, r, 0.4, 0.09, 'band', 950, 0.7, 0.75, 0.002);
      return grains(out, sr, r, 0.05, 0.6, (t) => (t < 0.4 ? 190 : 420), {
        f: [1700, 6200],
        length: [0.001, 0.005],
        gain: 0.42,
      });
    },
  },
  /** The rubber stamp of the office on a wooden desk. */
  stamp: {
    lufs: -13,
    takes: 3,
    out: 0.05,
    make: (sr, r) => {
      const out = buf(seconds(sr, 0.75));
      strike(
        out,
        sr,
        0.003,
        vary(
          [
            [72, 1, 0.26],
            [118, 0.9, 0.2],
            [205, 0.7, 0.14],
            [390, 0.45, 0.09],
            [870, 0.25, 0.05],
          ],
          r,
        ),
        1.5,
        0.0035,
      );
      burst(out, sr, r, 0.003, 0.05, 'band', 900, 0.7, 0.55, 0.0012);
      // The pens in the cup jump, and the rubber lets go of the paper.
      grains(out, sr, r, 0.05, 0.24, (t) => 150 * (1 - t * 3), {
        f: [1900, 4800],
        length: [0.002, 0.006],
        gain: 0.3,
      });
      burst(out, sr, r, 0.27, 0.05, 'band', 1500, 1, 0.12, 0.012);
      return blur(out, sr, 0.4, 0.12, 0.5);
    },
  },
  /** A glazed tile cracks, falls and breaks on the floor. */
  crack: {
    lufs: -20,
    takes: 3,
    out: 0.05,
    make: (sr, r) => {
      const out = buf(seconds(sr, 0.95));
      burst(out, sr, r, 0.002, 0.03, 'high', 2600, 0.8, 0.8, 0.0006);
      tile(out, sr, r, 0.004, 0.9);
      const floor = range(r, 0.4, 0.46);
      tile(out, sr, r, floor, 1);
      for (let i = 0; i < 6; i += 1)
        tile(out, sr, r, floor + 0.03 + r() ** 1.6 * 0.3, range(r, 0.12, 0.45));
      return grains(out, sr, r, floor, floor + 0.3, (t) => 260 * (1.2 - t), {
        f: [2600, 7800],
        length: [0.001, 0.004],
        gain: 0.4,
      });
    },
  },
  /** Something won is put on the shelf: a tile clicks into its place. */
  place: {
    lufs: -21,
    takes: 4,
    out: 0.03,
    make: (sr, r) => {
      const out = buf(seconds(sr, 0.3));
      tile(out, sr, r, 0.003, 1);
      tile(out, sr, r, range(r, 0.055, 0.075), 0.4);
      return burst(out, sr, r, 0.004, 0.07, 'low', 300, 0.8, 0.5, 0.002);
    },
  },
  /** An enamel sign is hung on its hooks and swings. */
  sign: {
    lufs: -27,
    takes: 3,
    out: 0.05,
    make: (sr, r) => {
      const out = buf(seconds(sr, 0.6));
      for (const [at, g] of [
        [0.004, 1],
        [0.19, 0.42],
        [0.36, 0.18],
      ] as const)
        strike(
          out,
          sr,
          at + range(r, 0, 0.02),
          vary(
            [
              [310, 0.8, 0.09],
              [742, 0.7, 0.12],
              [1570, 0.35, 0.09],
              [2890, 0.2, 0.05],
            ],
            r,
          ),
          g,
          0.0014,
        );
      return burst(out, sr, r, 0.003, 0.05, 'band', 1500, 0.7, 0.22, 0.004);
    },
  },
  /** The end: a heavy door far below, felt in the floor. */
  wasted: {
    lufs: -13,
    takes: 1,
    half: true,
    out: 0.5,
    make: (sr, r) => {
      const n = seconds(sr, 3.2);
      const out = buf(n);
      let p = 0;
      for (let i = 0; i < n; i += 1) {
        const t = i / sr;
        p += (TAU * (31 + 34 * Math.exp(-t * 5))) / sr;
        out[i] = Math.sin(p) + 0.35 * Math.sin(p * 2.03) * Math.exp(-t * 3);
      }
      shape(out, attackDecay(sr, 0.006, 3));
      const rumble = low(pink(n, r), sr, 120);
      shape(rumble, attackDecay(sr, 0.03, 2.4));
      mix(out, rumble, 0, 2.2);
      burst(out, sr, r, 0.004, 0.12, 'low', 420, 0.8, 1.1, 0.002);
      return blur(out, sr, 1.9, 0.25, 0.6);
    },
  },
} satisfies Recipes;
