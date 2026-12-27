import {
  attackDecay,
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
  white,
} from '../../world/audio-dsp';
import type { Recipes } from '../recipe';

// A lab computer: keys, the mouse, a fan that screams, sparks, and the restart.
// The only tone is the one short beep every old PC makes.

export default {
  /** One key of a cheap keyboard, down and up. */
  key: {
    lufs: -27,
    takes: 8,
    out: 0.03,
    make: (sr, r) => {
      const out = buf(seconds(sr, 0.16));
      const up = range(r, 0.06, 0.085);
      for (const [at, g] of [
        [0.002, 1],
        [up, 0.45],
      ] as const) {
        burst(
          out,
          sr,
          r,
          at,
          0.012,
          'band',
          range(r, 2400, 3600),
          0.8,
          g,
          0.0006,
        );
        strike(
          out,
          sr,
          at,
          vary(
            [
              [190, 0.7, 0.03],
              [520, 0.5, 0.02],
              [1450, 0.4, 0.012],
            ],
            r,
            0.12,
          ),
          g * 0.8,
          0.0008,
        );
      }
      return out;
    },
  },
  /** Mouse button. */
  click: {
    lufs: -27,
    takes: 3,
    out: 0.02,
    make: (sr, r) => {
      const out = buf(seconds(sr, 0.12));
      burst(out, sr, r, 0.002, 0.006, 'band', 3800, 1.2, 1, 0.0004);
      return burst(out, sr, r, 0.07, 0.006, 'band', 4600, 1.2, 0.6, 0.0004);
    },
  },
  /** The program writes a line: the old hard disk ticks. */
  line: {
    lufs: -30,
    takes: 4,
    out: 0.03,
    make: (sr, r) => {
      const out = buf(seconds(sr, 0.14));
      for (let i = 0; i < 3; i += 1)
        strike(
          out,
          sr,
          0.004 + i * range(r, 0.024, 0.036),
          vary(
            [
              [880, 0.7, 0.012],
              [2300, 0.5, 0.008],
            ],
            r,
            0.15,
          ),
          range(r, 0.5, 1),
          0.0006,
        );
      return out;
    },
  },
  /** The fan goes up until something gives: 1.1 s. */
  whine: {
    lufs: -20,
    takes: 1,
    out: 0.02,
    make: (sr, r) => {
      const n = seconds(sr, 1.15);
      const out = sweep(
        pink(n, r),
        sr,
        'band',
        (i) => 260 + 2100 * (i / n) ** 1.7,
        2.2,
      );
      let a = 0;
      for (let i = 0; i < n; i += 1) {
        const k = i / n;
        a += (TAU * (90 + 520 * k ** 1.6)) / sr;
        out[i] = out[i]! * 1.2 + 0.16 * Math.sin(a) * (0.4 + k);
      }
      return shape(out, (i) => 0.15 + 0.85 * (i / n) ** 1.3);
    },
  },
  /** Something in the case goes: a dull crack and a few sparks. */
  sparks: {
    lufs: -21,
    takes: 2,
    out: 0.12,
    make: (sr, r) => {
      const out = buf(seconds(sr, 1.5));
      burst(out, sr, r, 0.002, 0.05, 'band', 1100, 0.6, 0.8, 0.003);
      strike(
        out,
        sr,
        0.002,
        [
          [95, 1.2, 0.12],
          [210, 0.8, 0.08],
        ],
        0.4,
        0.004,
      );
      // Mains hum that is torn into pieces.
      const n = seconds(sr, 0.7);
      const buzz = white(n, r);
      for (let i = 0; i < n; i += 1)
        buzz[i] =
          (Math.sin((TAU * 100 * i) / sr) > 0.55 ? buzz[i]! : 0) *
          Math.exp(-i / sr / 0.24);
      mix(out, low(buzz, sr, 2200), seconds(sr, 0.05), 0.5);
      return grains(out, sr, r, 0.03, 1.4, (t) => 130 * Math.exp(-t / 0.4), {
        f: [1800, 4800],
        length: [0.0015, 0.005],
        gain: 0.35,
      });
    },
  },
  /** Smoke comes out of it and the fan runs down. */
  hiss: {
    lufs: -24,
    takes: 1,
    out: 0.4,
    make: (sr, r) => {
      const n = seconds(sr, 2.6);
      const out = sweep(
        pink(n, r),
        sr,
        'band',
        (i) => 3800 - 2900 * (i / n) ** 0.6,
        0.8,
      );
      return shape(out, attackDecay(sr, 0.12, 2.4));
    },
  },
  /** On again: relay, fan, and the one beep. */
  boot: {
    lufs: -23,
    takes: 1,
    out: 0.2,
    make: (sr, r) => {
      const n = seconds(sr, 1.5);
      const out = shape(
        sweep(pink(n, r), sr, 'band', (i) => 200 + 420 * (i / n), 0.8),
        (i) => Math.min(1, i / sr / 0.6) * 0.8,
      );
      strike(
        out,
        sr,
        0.01,
        [
          [340, 1, 0.03],
          [1200, 0.6, 0.02],
        ],
        1,
        0.0008,
      );
      const from = seconds(sr, 0.82),
        long = seconds(sr, 0.14);
      for (let i = 0; i < long; i += 1)
        out[from + i]! +=
          0.3 *
          Math.sign(Math.sin((TAU * 1000 * i) / sr)) *
          Math.min(1, i / 60, (long - i) / 60);
      return out;
    },
  },
} satisfies Recipes;
