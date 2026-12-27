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
  pick,
  pink,
  range,
  scale,
  seconds,
  shape,
  spinner,
  strike,
  sweep,
  TAU,
  vary,
  white,
} from '../../world/audio-dsp';
import type { Buf, Rng } from '../../world/audio-dsp';
import type { Recipes } from '../recipe';

// The whisper that flies over the campus, and the things people say they saw.

/** Whispered syllables: breath through a mouth that moves. */
function whispers(
  sr: number,
  r: Rng,
  long: number,
  mouths: number,
  wrap: boolean,
): Buf {
  const out = buf(seconds(sr, long));
  for (let k = 0; k < mouths; k += 1) {
    let t = range(r, 0, 0.3);
    while (t < long - (wrap ? 0 : 0.3)) {
      const n = seconds(sr, range(r, 0.07, 0.2));
      const x = white(n, r);
      const s = r() < 0.35;
      const f0 = s ? range(r, 4200, 6800) : range(r, 700, 2300),
        f1 = s ? f0 : f0 * range(r, 0.6, 1.6);
      sweep(x, sr, 'band', (i) => f0 + ((f1 - f0) * i) / n, s ? 2.2 : 3.4);
      shape(x, hump(n, 1.3));
      mix(out, x, t * sr, range(r, 0.4, 1) * (s ? 0.4 : 1), wrap);
      t += n / sr + range(r, 0.01, 0.12) + (r() < 0.14 ? 0.22 : 0);
    }
  }
  return out;
}
/** A low thud of something heavy with a rattle on top. */
function fall(sr: number, r: Rng, long: number, f: number, grit: number): Buf {
  const out = buf(seconds(sr, long));
  let phase = 0;
  const n = out.length;
  const env = attackDecay(sr, 0.004, long * 0.75);
  for (let i = 0; i < n; i += 1) {
    phase += (f * (0.55 + 0.75 * Math.exp((-i / sr) * 16))) / sr;
    out[i] = Math.sin(TAU * phase) * env(i);
  }
  burst(out, sr, r, 0, 0.16, 'low', 420, 0.7, 0.8, 0.002);
  grains(out, sr, r, 0.02, long * 0.7, (t) => 260 * Math.exp(-t * 6), {
    f: [300, 2600],
    length: [0.004, 0.02],
    gain: grit,
  });
  return out;
}

export default {
  /** The thread itself: near it one hears it whisper. */
  thread: {
    lufs: -30,
    takes: 1,
    loop: true,
    make: (sr, r) => {
      const long = 7;
      const out = whispers(sr, r, long, 5, true);
      const air = pink(out.length, r, true);
      band(air, sr, 2400, 0.8, true);
      const gust = drift(out.length, sr, 2.5, r);
      shape(air, (i) => gust[i]! * 0.5);
      mix(out, air, 0, 1);
      return high(out, sr, 400, 0.7, true);
    },
  },
  /** Psst, straight into the ear. */
  psst: {
    lufs: -23,
    takes: 5,
    out: 0.05,
    make: (sr, r) => {
      const out = whispers(sr, r, 1.1, 2, false);
      burst(out, sr, r, 0.02, 0.13, 'band', 6200, 1.4, 0.7, 0.03);
      return high(out, sr, 350);
    },
  },
  /** Caught in the hand: a small bright flutter that ends. */
  caught: {
    lufs: -25,
    takes: 2,
    out: 0.1,
    make: (sr, r) => {
      const out = buf(seconds(sr, 0.8));
      const x = white(out.length, r);
      sweep(x, sr, 'band', (i) => 1000 + 2200 * (i / x.length) ** 0.6, 2);
      shape(
        x,
        (i) =>
          Math.exp((-i / sr) * 5) * (0.6 + 0.4 * Math.sin((TAU * i * 22) / sr)),
      );
      mix(out, x, 0, 1);
      burst(out, sr, r, 0.0, 0.05, 'band', 900, 1, 1.2, 0.001);
      return out;
    },
  },
  /** The air is drawn into the story; and time stands still. */
  swirl: {
    lufs: -24,
    takes: 2,
    out: 0.3,
    make: (sr, r) => {
      const n = seconds(sr, 1.9);
      const x = white(n, r);
      sweep(
        x,
        sr,
        'band',
        (i) => 260 * Math.pow(8, Math.sin((Math.PI * i) / n)),
        1.6,
      );
      shape(x, hump(n, 1.4));
      return blur(x, sr, 1, 0.3, 0.5);
    },
  },
  freeze: {
    lufs: -21.5,
    takes: 1,
    out: 0.5,
    make: (sr, r) => {
      const n = seconds(sr, 1.5);
      const x = white(n, r);
      sweep(x, sr, 'low', (i) => 5200 * Math.exp((-i / sr) * 4.4) + 60, 1.1);
      shape(x, (i) => Math.min(1, i / (sr * 0.03)) * Math.exp((-i / sr) * 2.4));
      strike(x, sr, 0.0, [[74, 1.6, 0.9]], 1, 0.012);
      return x;
    },
  },
  /** A thing swells: rubbery stretch of a balloon, then a dull hop. */
  grow: {
    lufs: -20,
    takes: 3,
    out: 0.08,
    make: (sr, r) => {
      const n = seconds(sr, 0.7);
      const x = buf(n);
      let phase = 0;
      const wob = drift(n, sr, 24, r);
      for (let i = 0; i < n; i += 1) {
        const k = i / n;
        phase += (120 + 340 * k * k + 60 * wob[i]!) / sr;
        const p = phase - Math.floor(phase);
        x[i] = (p < 0.12 ? 1 : -0.13) * (0.5 + 0.5 * wob[i]!);
      }
      low(x, sr, 1900);
      shape(x, hump(n, 0.7));
      burst(x, sr, r, 0.52, 0.12, 'low', 240, 1, 1.4, 0.004);
      return x;
    },
  },
  /** Something as heavy as a car lands or rolls. */
  thump: {
    lufs: -15,
    takes: 4,
    out: 0.1,
    make: (sr, r) => fall(sr, r, 0.95, range(r, 62, 84), 0.5),
  },
  roll: {
    lufs: -18,
    takes: 1,
    loop: true,
    half: true,
    make: (sr, r) => {
      const n = seconds(sr, 6);
      const x = pink(n, r, true);
      low(x, sr, 190, 0.9, true);
      const lump = spinner(12, n, 0);
      shape(x, () => 1.1 + 0.8 * lump());
      grains(
        x,
        sr,
        r,
        0,
        6,
        () => 130,
        { f: [500, 2600], length: [0.004, 0.018], gain: 0.05 },
        true,
      );
      return x;
    },
  },
  crunch: {
    lufs: -25,
    takes: 4,
    out: 0.05,
    make: (sr, r) => {
      const x = buf(seconds(sr, 0.45));
      grains(x, sr, r, 0, 0.4, (t) => 900 * Math.exp(-t * 7), {
        f: [700, 3200],
        length: [0.002, 0.012],
        gain: 0.8,
      });
      burst(x, sr, r, 0, 0.08, 'band', 480, 0.8, 0.9);
      return x;
    },
  },
  splosh: {
    lufs: -20,
    takes: 4,
    out: 0.12,
    make: (sr, r) => {
      const out = buf(seconds(sr, 1.1));
      const x = white(out.length, r);
      sweep(x, sr, 'low', (i) => 3800 * Math.exp((-i / sr) * 5) + 300, 0.9);
      shape(x, attackDecay(sr, 0.012, 0.9));
      mix(out, x, 0, 0.8);
      // Bubbles that rise after it.
      for (let k = 0; k < 14; k += 1) {
        const f = range(r, 380, 1300),
          n = seconds(sr, range(r, 0.03, 0.08)),
          b = buf(n);
        let p = 0;
        for (let i = 0; i < n; i += 1) {
          p += (f * (1 + (0.6 * i) / n)) / sr;
          b[i] = Math.sin(TAU * p);
        }
        shape(b, hump(n, 1));
        mix(out, b, range(r, 0.05, 0.75) * sr, range(r, 0.08, 0.3));
      }
      return out;
    },
  },
  /** Water shoots up without an end. */
  jet: {
    lufs: -27,
    takes: 1,
    loop: true,
    make: (sr, r) => {
      const n = seconds(sr, 6);
      const x = pink(n, r, true);
      const y = white(n, r);
      band(y, sr, 1700, 0.6, true);
      mix(x, y, 0, 0.35);
      const gust = drift(n, sr, 5, r);
      shape(x, (i) => 0.65 + 0.5 * gust[i]!);
      high(x, sr, 220, 0.7, true);
      return low(x, sr, 2300, 0.7, true);
    },
  },
  /** The robot: motors and iron feet. */
  servo: {
    lufs: -23,
    takes: 4,
    out: 0.04,
    make: (sr, r) => {
      const n = seconds(sr, range(r, 0.35, 0.6)),
        x = buf(n);
      const f0 = range(r, 190, 260),
        f1 = f0 * range(r, 1.3, 1.9);
      let p = 0;
      for (let i = 0; i < n; i += 1) {
        const k = Math.sin((Math.PI * i) / n);
        p += (f0 + (f1 - f0) * k) / sr;
        const w = p - Math.floor(p);
        x[i] =
          (w * 2 - 1) * 0.6 +
          Math.sin(TAU * p * 6.02) * 0.24 +
          (r() - 0.5) * 0.12;
      }
      band(x, sr, 1500, 0.5);
      return shape(x, hump(n, 0.5));
    },
  },
  iron: {
    lufs: -16,
    takes: 4,
    out: 0.12,
    make: (sr, r) => {
      const out = fall(sr, r, 0.8, range(r, 66, 80), 0.2);
      strike(
        out,
        sr,
        0.003,
        vary(
          [
            [310, 0.5, 0.5],
            [742, 0.4, 0.42],
            [1333, 0.3, 0.3],
            [2210, 0.2, 0.2],
          ],
          r,
          0.06,
        ),
        0.8,
        0.002,
      );
      return out;
    },
  },
  /** A pigeon as big as a bus. */
  coo: {
    lufs: -18,
    takes: 3,
    out: 0.15,
    make: (sr, r) => {
      const out = buf(seconds(sr, 2.1));
      let t = 0.03;
      for (const [long, f] of [
        [0.34, 112],
        [0.62, 128],
        [0.5, 104],
      ] as const) {
        const n = seconds(sr, long * range(r, 0.9, 1.1)),
          x = buf(n);
        let p = 0;
        for (let i = 0; i < n; i += 1) {
          p +=
            (f *
              (1 + 0.12 * Math.sin((Math.PI * i) / n)) *
              (1 + 0.03 * Math.sin((TAU * 26 * i) / sr))) /
            sr;
          x[i] =
            Math.sin(TAU * p) +
            0.45 * Math.sin(TAU * 2 * p) +
            0.18 * Math.sin(TAU * 3 * p);
        }
        shape(
          x,
          (i) =>
            hump(n, 0.6)(i) * (0.72 + 0.28 * Math.sin((TAU * 26 * i) / sr)),
        );
        mix(out, x, t * sr, 0.8);
        t += long + 0.09;
      }
      burst(out, sr, r, 0, 1.6, 'band', 420, 0.8, 0.06, 0.2);
      return out;
    },
  },
  flap: {
    lufs: -18,
    takes: 3,
    out: 0.08,
    make: (sr, r) => {
      const n = seconds(sr, 0.55);
      const x = pink(n, r);
      sweep(x, sr, 'low', (i) => 300 + 900 * Math.sin((Math.PI * i) / n), 0.9);
      return shape(x, hump(n, 1.6));
    },
  },
  /** Jaws of a crocodile. */
  snap: {
    lufs: -18,
    takes: 3,
    out: 0.05,
    make: (sr, r) => {
      const x = buf(seconds(sr, 0.4));
      strike(
        x,
        sr,
        0.002,
        vary(
          [
            [210, 1, 0.12],
            [520, 0.7, 0.07],
            [1240, 0.4, 0.04],
          ],
          r,
        ),
        1,
        0.002,
      );
      burst(x, sr, r, 0, 0.05, 'band', 1500, 0.7, 0.7);
      return x;
    },
  },
  /** Rubber of balloons that rub on each other. */
  squeak: {
    lufs: -26,
    takes: 5,
    out: 0.04,
    make: (sr, r) => {
      const n = seconds(sr, range(r, 0.14, 0.32)),
        x = buf(n);
      const f = range(r, 620, 1150),
        wob = drift(n, sr, 40, r);
      let p = 0;
      for (let i = 0; i < n; i += 1) {
        p += (f * (0.8 + 0.5 * wob[i]!)) / sr;
        const w = p - Math.floor(p);
        x[i] = (w < 0.3 ? 1 : -0.4) * (0.3 + wob[i]!);
      }
      low(x, sr, 3200);
      return shape(x, hump(n, 0.8));
    },
  },
  pop: {
    lufs: -17,
    takes: 3,
    out: 0.04,
    make: (sr, r) => {
      const x = buf(seconds(sr, 0.22));
      burst(x, sr, r, 0, 0.07, 'low', 3200, 0.7, 1.4, 0.0004);
      strike(x, sr, 0, [[180, 1, 0.06]], 1, 0.001);
      return x;
    },
  },
  bell: {
    lufs: -27,
    takes: 2,
    out: 0.15,
    make: (sr, r) => {
      const x = buf(seconds(sr, 1.1));
      // Tring-tring of a bicycle.
      for (let k = 0; k < 16; k += 1) {
        const t = k * 0.034 + (k > 7 ? 0.14 : 0);
        strike(
          x,
          sr,
          t,
          vary(
            [
              [1300, 0.6, 0.34],
              [1900, 0.35, 0.24],
            ],
            r,
            0.004,
          ),
          0.5,
          0.0012,
        );
      }
      return x;
    },
  },
  /** A tap with two fingers on a shoulder. */
  tap: {
    lufs: -24,
    takes: 3,
    out: 0.03,
    make: (sr, r) => {
      const x = buf(seconds(sr, 0.4));
      for (const t of [0.003, 0.15]) {
        burst(x, sr, r, t, 0.05, 'low', 700, 0.8, 1, 0.003);
        strike(x, sr, t, [[pick(r, [140, 155, 165]), 0.8, 0.06]], 1, 0.004);
      }
      return x;
    },
  },
  /** A sheet is pinned to the board. */
  pin: {
    lufs: -21,
    takes: 2,
    out: 0.05,
    make: (sr, r) => {
      const x = buf(seconds(sr, 0.7));
      grains(x, sr, r, 0, 0.25, () => 420, {
        f: [1500, 7000],
        length: [0.002, 0.008],
        gain: 0.3,
      });
      strike(
        x,
        sr,
        0.36,
        vary(
          [
            [260, 1, 0.09],
            [610, 0.5, 0.06],
          ],
          r,
        ),
        1.3,
        0.001,
      );
      return scale(x, 1);
    },
  },
} satisfies Recipes;
