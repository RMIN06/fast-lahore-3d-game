import {
  buf,
  burst,
  grains,
  mix,
  pink,
  range,
  seconds,
  shape,
  strike,
  sweep,
  vary,
} from '../../world/audio-dsp';
import type { Buf, Rng } from '../../world/audio-dsp';
import type { Recipes } from '../recipe';

// Books, papers and pens of the class quiz.

/** Ball pen on paper over a hard desk: a short scratch with the desk under it. */
const scratch = (
  out: Buf,
  sr: number,
  r: Rng,
  at: number,
  length: number,
  gain: number,
) => {
  const n = seconds(sr, length);
  const x = sweep(
    pink(n, r),
    sr,
    'band',
    (i) => 2300 + 1500 * Math.sin((Math.PI * i) / n),
    1.1,
  );
  shape(x, (i) => Math.sin((Math.PI * i) / n) ** 0.6);
  mix(out, x, seconds(sr, at), gain);
  burst(out, sr, r, at, 0.02, 'band', 700, 1, gain * 0.4, 0.001);
  return out;
};

/** Paper that is moved: air and small crackles. */
const rustle = (
  out: Buf,
  sr: number,
  r: Rng,
  length: number,
  crackle: number,
) => {
  const n = seconds(sr, length);
  const x = sweep(pink(n, r), sr, 'band', (i) => 1500 + 2600 * (i / n), 0.7);
  shape(x, (i) => Math.sin((Math.PI * i) / n) ** 1.4);
  mix(out, x, 0, 0.8);
  return grains(out, sr, r, 0.01, length, () => crackle, {
    f: [1800, 7000],
    length: [0.001, 0.005],
    gain: 0.5,
  });
};

export default {
  /** A notebook is shut: a soft clap with air. */
  book: {
    lufs: -21,
    takes: 3,
    out: 0.04,
    make: (sr, r) => {
      const out = buf(seconds(sr, 0.5));
      rustle(out, sr, r, 0.16, 160);
      strike(
        out,
        sr,
        0.17,
        vary(
          [
            [120, 1, 0.07],
            [260, 0.8, 0.05],
            [610, 0.4, 0.03],
          ],
          r,
        ),
        1.2,
        0.002,
      );
      return burst(out, sr, r, 0.17, 0.06, 'band', 1100, 0.7, 0.9, 0.001);
    },
  },
  /** The whole class shuts its books, one after the other. */
  books: {
    lufs: -23,
    takes: 1,
    out: 0.08,
    make: (sr, r) => {
      const out = buf(seconds(sr, 1.7));
      for (let i = 0; i < 17; i += 1) {
        const at = 0.05 + r() ** 1.2 * 1.35;
        const far = range(r, 0.2, 0.75);
        strike(
          out,
          sr,
          at,
          vary(
            [
              [130, 1, 0.06],
              [280, 0.8, 0.04],
              [640, 0.4, 0.025],
            ],
            r,
            0.2,
          ),
          far,
          0.002,
        );
        burst(
          out,
          sr,
          r,
          at,
          0.06,
          'band',
          range(r, 700, 1400),
          0.7,
          far,
          0.001,
        );
      }
      return grains(out, sr, r, 0, 1.6, () => 90, {
        f: [1500, 5000],
        length: [0.001, 0.005],
        gain: 0.25,
      });
    },
  },
  /** One sheet slides over a desk. */
  sheet: {
    lufs: -26,
    takes: 4,
    out: 0.05,
    make: (sr, r) => {
      const out = buf(seconds(sr, 0.42));
      return rustle(out, sr, r, range(r, 0.26, 0.34), 130);
    },
  },
  /** A sheet is turned over and lies flat. */
  flip: {
    lufs: -23,
    takes: 3,
    out: 0.05,
    make: (sr, r) => {
      const out = buf(seconds(sr, 0.62));
      rustle(out, sr, r, 0.42, 210);
      return burst(out, sr, r, 0.43, 0.08, 'band', 900, 0.7, 0.8, 0.003);
    },
  },
  /** A tick: short down, long up. */
  tick: {
    lufs: -26,
    takes: 5,
    out: 0.03,
    make: (sr, r) => {
      const out = buf(seconds(sr, 0.36));
      scratch(out, sr, r, 0.004, range(r, 0.06, 0.08), 0.7);
      return scratch(out, sr, r, 0.09, range(r, 0.13, 0.17), 1);
    },
  },
  /** A wrong tick is scribbled out. */
  scribble: {
    lufs: -25,
    takes: 3,
    out: 0.04,
    make: (sr, r) => {
      const out = buf(seconds(sr, 0.6));
      for (let i = 0; i < 8; i += 1)
        scratch(out, sr, r, 0.004 + i * 0.062, 0.058, range(r, 0.6, 1));
      return out;
    },
  },
  /** The teacher's red cross: two hard strokes. */
  cross: {
    lufs: -23,
    takes: 4,
    out: 0.03,
    make: (sr, r) => {
      const out = buf(seconds(sr, 0.48));
      scratch(out, sr, r, 0.004, 0.13, 1);
      return scratch(out, sr, r, 0.22, 0.14, 1.1);
    },
  },
  /** A bundle of paper is knocked straight on the desk, twice. */
  bundle: {
    lufs: -20,
    takes: 2,
    out: 0.05,
    make: (sr, r) => {
      const out = buf(seconds(sr, 0.75));
      for (const [at, g] of [
        [0.01, 1],
        [0.3, 0.8],
      ] as const) {
        strike(
          out,
          sr,
          at,
          vary(
            [
              [150, 1, 0.08],
              [330, 0.7, 0.05],
              [820, 0.3, 0.03],
            ],
            r,
          ),
          g,
          0.002,
        );
        burst(out, sr, r, at, 0.05, 'band', 1800, 0.7, g * 0.8, 0.001);
      }
      return grains(out, sr, r, 0, 0.6, () => 120, {
        f: [2000, 7000],
        length: [0.001, 0.004],
        gain: 0.3,
      });
    },
  },
} satisfies Recipes;
