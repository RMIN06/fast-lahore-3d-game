import {
  attackDecay,
  band,
  blur,
  buf,
  burst,
  grains,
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

// What a ball of paper hits in "Paper throw", and what then happens.
// Everything is calculated, no recordings. Own work.

/** A half full plastic bottle. */
const BOTTLE: Mode[] = [
  [210, 1, 0.07],
  [470, 0.7, 0.05],
  [1050, 0.45, 0.03],
  [2300, 0.3, 0.016],
];
/** Blade of a ceiling fan: thin steel. */
const BLADE: Mode[] = [
  [186, 0.9, 0.3],
  [403, 0.7, 0.24],
  [871, 0.5, 0.17],
  [1630, 0.3, 0.1],
];
const DESK: Mode[] = [
  [120, 1, 0.1],
  [235, 0.7, 0.07],
  [520, 0.35, 0.03],
];

export default {
  /** The fan bats the paper away. */
  fan: {
    lufs: -18,
    takes: 2,
    out: 0.15,
    make: (sr, r) => {
      const out = buf(seconds(sr, 1.3));
      let t = 0.003;
      for (const g of [1, 0.5, 0.22]) {
        strike(out, sr, t, vary(BLADE, r, 0.04), g, 0.0012);
        burst(out, sr, r, t, 0.03, 'band', 2600, 0.7, 0.3 * g, 0.001);
        t += range(r, 0.09, 0.13);
      }
      return blur(out, sr, 0.8, 0.25);
    },
  },
  /** The bottle falls over and rolls off the desk. */
  bottle: {
    lufs: -19,
    takes: 2,
    out: 0.12,
    make: (sr, r) => {
      const out = buf(seconds(sr, 1.9));
      strike(out, sr, 0.003, vary(BOTTLE, r, 0.05), 1, 0.0012);
      strike(out, sr, 0.16, vary(DESK, r, 0.05), 0.5, 0.0015);
      strike(out, sr, 0.162, vary(BOTTLE, r, 0.08), 0.8, 0.0012);
      // Water inside.
      grains(out, sr, r, 0.05, 0.9, () => 46, {
        f: [420, 1500],
        length: [0.02, 0.05],
        gain: 0.05,
      });
      let t = 0.9;
      for (const g of [0.95, 0.5, 0.28, 0.14]) {
        strike(out, sr, t, vary(BOTTLE, r, 0.1), g, 0.0012);
        t += 0.1 + 0.16 * g;
      }
      return blur(out, sr, 0.7, 0.24);
    },
  },
  /** A palm closes round the paper. */
  catch: {
    lufs: -21,
    takes: 2,
    out: 0.05,
    make: (sr, r) => {
      const out = buf(seconds(sr, 0.4));
      burst(out, sr, r, 0.002, 0.05, 'band', 1100, 0.6, 0.6, 0.001);
      burst(out, sr, r, 0.03, 0.12, 'band', 3400, 0.8, 0.2, 0.01);
      return blur(out, sr, 0.5, 0.2);
    },
  },
  /** Somebody wakes up: knees against the desk, the chair jumps. */
  wake: {
    lufs: -18,
    takes: 2,
    out: 0.1,
    make: (sr, r) => {
      const out = buf(seconds(sr, 1.1));
      strike(out, sr, 0.004, vary(DESK, r, 0.05), 1.1, 0.002);
      strike(out, sr, 0.09, vary(DESK, r, 0.1), 0.6, 0.002);
      const n = seconds(sr, 0.35);
      const x = band(pink(n, r), sr, 820, 1.4);
      const env = attackDecay(sr, 0.02, 0.12);
      mix(
        out,
        shape(x, (i) => env(i) * (0.6 + 0.4 * Math.sin(i * 0.031))),
        0.1 * sr,
        3,
      );
      return blur(out, sr, 0.7, 0.24);
    },
  },
} satisfies Recipes;
