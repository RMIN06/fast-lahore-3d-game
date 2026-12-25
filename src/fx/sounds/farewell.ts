import {
  attackDecay,
  band,
  blur,
  buf,
  burst,
  drift,
  grains,
  high,
  hump,
  low,
  mix,
  pink,
  range,
  seconds,
  shape,
  spinner,
  strike,
  sweep,
  TAU,
  vary,
  white,
} from '../../world/audio-dsp';
import type { Recipes } from '../recipe';

// Powder, eggs, cake, a pen on cloth and an old bus.

export default {
  /** A fistful of powder leaves the hand. */
  throw: {
    lufs: -25,
    takes: 4,
    out: 0.05,
    make: (sr, r) => {
      const n = seconds(sr, 0.36);
      const x = white(n, r);
      sweep(
        x,
        sr,
        'band',
        (i) => 500 + 1500 * Math.sin((Math.PI * i) / n),
        1.1,
      );
      return shape(x, hump(n, 2));
    },
  },
  /** Soft bag bursts, the powder comes down. */
  puff: {
    lufs: -20,
    takes: 6,
    out: 0.1,
    make: (sr, r) => {
      const x = buf(seconds(sr, 0.85));
      burst(x, sr, r, 0, 0.14, 'low', range(r, 420, 700), 0.8, 1.5, 0.004);
      strike(x, sr, 0, [[range(r, 88, 120), 1, 0.14]], 1.1, 0.006);
      burst(x, sr, r, 0.01, 0.6, 'band', 3400, 0.5, 0.3, 0.02);
      return x;
    },
  },
  /** Shell cracks, the wet inside slaps. */
  egg: {
    lufs: -18.5,
    takes: 6,
    out: 0.06,
    make: (sr, r) => {
      const x = buf(seconds(sr, 0.55));
      grains(x, sr, r, 0, 0.05, () => 1100, {
        f: [2200, 8000],
        length: [0.001, 0.005],
        gain: 0.9,
      });
      const wet = white(seconds(sr, 0.35), r);
      sweep(wet, sr, 'band', (i) => 1700 * Math.exp((-i / sr) * 13) + 330, 1.5);
      shape(wet, attackDecay(sr, 0.003, 0.3));
      mix(x, wet, 0.004 * sr, 1.4);
      strike(x, sr, 0.002, [[range(r, 130, 180), 0.9, 0.09]], 1, 0.004);
      return x;
    },
  },
  /** It slides down and drips. */
  drip: {
    lufs: -30,
    takes: 4,
    out: 0.05,
    make: (sr, r) => {
      const x = buf(seconds(sr, 0.5));
      for (const t of [0.01, range(r, 0.2, 0.32)]) {
        const n = seconds(sr, 0.05),
          b = buf(n),
          f = range(r, 700, 1100);
        let p = 0;
        for (let i = 0; i < n; i += 1) {
          p += (f * (1 + i / n)) / sr;
          b[i] = Math.sin(TAU * p);
        }
        shape(b, hump(n, 0.8));
        mix(x, b, t * sr, 0.7);
      }
      return x;
    },
  },
  /** A whole cake in the face. */
  cake: {
    lufs: -15.5,
    takes: 3,
    out: 0.12,
    make: (sr, r) => {
      const x = buf(seconds(sr, 1.1));
      const wet = white(seconds(sr, 0.8), r);
      sweep(wet, sr, 'low', (i) => 2600 * Math.exp((-i / sr) * 9) + 240, 1.4);
      shape(wet, attackDecay(sr, 0.006, 0.6));
      mix(x, wet, 0, 1.3);
      strike(x, sr, 0.001, [[96, 1.4, 0.2]], 1.1, 0.008);
      // It squelches while it slips.
      for (let k = 0; k < 9; k += 1)
        burst(
          x,
          sr,
          r,
          range(r, 0.18, 0.85),
          0.05,
          'band',
          range(r, 500, 1500),
          4,
          range(r, 0.1, 0.3),
          0.012,
        );
      return x;
    },
  },
  wipe: {
    lufs: -26,
    takes: 4,
    out: 0.06,
    make: (sr, r) => {
      const n = seconds(sr, 0.42);
      const x = pink(n, r);
      sweep(x, sr, 'band', (i) => 700 + 900 * (i / n), 1.4);
      return shape(x, hump(n, 1.1));
    },
  },
  /** A felt pen on cloth while it moves. */
  pen: {
    lufs: -31,
    takes: 1,
    loop: true,
    make: (sr, r) => {
      const n = seconds(sr, 6);
      const x = white(n, r);
      band(x, sr, 2900, 1.1, true);
      const rub = drift(n, sr, 16, r);
      return shape(x, (i) => 0.35 + rub[i]!);
    },
  },
  /** Flowers and tinsel land round a neck. */
  garland: {
    lufs: -23,
    takes: 3,
    out: 0.1,
    make: (sr, r) => {
      const x = buf(seconds(sr, 0.7));
      grains(x, sr, r, 0, 0.5, (t) => 700 * Math.exp(-t * 5), {
        f: [1800, 7500],
        length: [0.003, 0.014],
        gain: 0.5,
      });
      burst(x, sr, r, 0, 0.1, 'low', 500, 0.8, 0.7, 0.006);
      return x;
    },
  },
  /** The timer of the camera. */
  beep: {
    lufs: -27,
    takes: 1,
    out: 0.02,
    make: (sr) => {
      const n = seconds(sr, 0.09),
        x = buf(n);
      for (let i = 0; i < n; i += 1) x[i] = Math.sin((TAU * 1900 * i) / sr);
      return shape(x, hump(n, 0.4));
    },
  },
  /** An old diesel that waits, and that pulls when it is played faster. */
  engine: {
    lufs: -20,
    takes: 1,
    loop: true,
    half: true,
    make: (sr, r) => {
      const n = seconds(sr, 6);
      const x = buf(n);
      // Six knocks a turn, none like the other.
      const knocks = 150;
      for (let k = 0; k < knocks; k += 1) {
        const t = ((k + range(r, -0.06, 0.06)) / knocks) * 6;
        strike(
          x,
          sr,
          Math.max(0, t),
          vary(
            [
              [48, 1, 0.13],
              [96, 0.8, 0.1],
              [172, 0.45, 0.07],
              [420, 0.16, 0.04],
            ],
            r,
            0.05,
          ),
          range(r, 0.7, 1),
          0.006,
          true,
        );
      }
      const hiss = pink(n, r, true);
      band(hiss, sr, 900, 0.6, true);
      const beat = spinner(150, n, 0);
      shape(hiss, () => 0.12 + 0.08 * beat());
      mix(x, hiss, 0, 1);
      return high(x, sr, 32, 0.7, true);
    },
  },
  /** Air brake and folding door. */
  door: {
    lufs: -20,
    takes: 2,
    out: 0.1,
    make: (sr, r) => {
      const x = buf(seconds(sr, 1.3));
      burst(x, sr, r, 0, 0.75, 'high', 2600, 0.7, 0.55, 0.02);
      grains(x, sr, r, 0.35, 0.95, () => 90, {
        f: [300, 1600],
        length: [0.004, 0.02],
        gain: 0.4,
      });
      strike(
        x,
        sr,
        0.98,
        vary(
          [
            [150, 1, 0.16],
            [360, 0.7, 0.12],
            [820, 0.35, 0.08],
          ],
          r,
        ),
        1.4,
        0.002,
      );
      return blur(x, sr, 0.4, 0.12, 0.4);
    },
  },
  /** Two notes at once: the horn of an old bus. */
  horn: {
    lufs: -17,
    takes: 2,
    out: 0.08,
    make: (sr, r) => {
      const long = range(r, 0.55, 0.8);
      const n = seconds(sr, long),
        x = buf(n);
      let a = 0,
        b = 0;
      for (let i = 0; i < n; i += 1) {
        a += 311 / sr;
        b += 392 / sr;
        x[i] = ((a % 1) - 0.5) * 0.6 + ((b % 1) - 0.5) * 0.5;
      }
      low(x, sr, 2100);
      high(x, sr, 260);
      return shape(
        x,
        (i) =>
          Math.min(1, i / (sr * 0.02)) * Math.min(1, (n - i) / (sr * 0.06)),
      );
    },
  },
} satisfies Recipes;
