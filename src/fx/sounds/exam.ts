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
  scale,
  seconds,
  shape,
  softClip,
  strike,
  sweep,
  TAU,
  vary,
  white,
} from '../../world/audio-dsp';
import type { Buf, Rng } from '../../world/audio-dsp';
import { rustle } from '../../world/audio-synth-places';
import type { Recipes } from '../recipe';

// Exam week: book and pen at night, the rush in the morning, forty sheets of
// paper. All computed, own work. No voice says a word.

const LOOP = 6;

/** Breath through an open mouth: up (in) or down (out). */
function breath(sr: number, r: Rng, long: number, from: number, to: number) {
  const n = seconds(sr, long);
  const x = sweep(
    white(n, r),
    sr,
    'band',
    (i) => from + (to - from) * (i / n),
    0.9,
  );
  return shape(x, hump(n, 1.5));
}
/** Paper as one hears it in a room: without the edge that hurts. */
const dull = (x: Buf, sr: number) => low(x, sr, 4500, 0.7);
/** A wooden or stone thing hit by something round. */
function knock(
  sr: number,
  r: Rng,
  f: number,
  t60: number,
  contact: number,
): Buf {
  const out = buf(seconds(sr, t60 * 1.6 + 0.12));
  strike(
    out,
    sr,
    0.004,
    vary(
      [
        [f, 1, t60],
        [f * 2.32, 0.55, t60 * 0.6],
        [f * 4.1, 0.25, t60 * 0.35],
      ],
      r,
    ),
    1,
    contact,
  );
  return out;
}
/** A saw with a soft top: throat, wing, motor. */
const reed = (n: number, sr: number, f: (i: number) => number): Buf => {
  const x = buf(n);
  let p = 0;
  for (let i = 0; i < n; i += 1) {
    p += f(i) / sr;
    p -= Math.floor(p);
    x[i] = p < 0.12 ? p / 0.12 : 1 - (2 * (p - 0.12)) / 0.88;
  }
  return x;
};

export default {
  // ------------------------------------------------------------ the night
  /** The page lifts, travels through the air and slaps down. */
  page: {
    lufs: -24,
    takes: 4,
    make: (sr, r) => {
      const out = buf(seconds(sr, 0.72));
      mix(out, rustle(sr, r, range(r, 0.3, 0.38), [900, 3600], 190), 0.01 * sr);
      const at = range(r, 0.42, 0.48);
      burst(out, sr, r, at, 0.09, 'low', 900, 0.7, 0.9, 0.004);
      return burst(out, sr, r, at, 0.05, 'high', 2600, 0.7, 0.28, 0.002);
    },
  },
  /** Felt tip of a text marker over a printed line: goes on while it moves. */
  rub: {
    lufs: -30,
    takes: 1,
    loop: true,
    make: (sr, r) => {
      const n = seconds(sr, LOOP);
      const x = band(pink(n, r, true), sr, 2300, 0.8, true);
      const wave = drift(n, sr, 9, r);
      return shape(x, (i) => 0.5 + wave[i]!);
    },
  },
  /** A fact has gone in: two dry taps of the pen's end on the page. */
  got: {
    lufs: -25,
    takes: 3,
    make: (sr, r) => {
      const out = buf(seconds(sr, 0.3));
      const f = range(r, 1500, 1700);
      mix(out, knock(sr, r, f, 0.05, 0.0008), 0);
      return mix(out, knock(sr, r, f * 1.12, 0.06, 0.0008), 0.09 * sr, 0.9);
    },
  },
  /** The head sinks: chair and neck. */
  creak: {
    lufs: -30,
    takes: 3,
    make: (sr, r) => {
      const n = seconds(sr, 0.75);
      const f = range(r, 62, 80);
      const x = reed(n, sr, (i) => f * (1 + 0.7 * Math.sin((3 * i) / n)));
      const y = band(x, sr, range(r, 700, 900), 5);
      mix(y, band(x, sr, 1650, 7), 0, 0.5);
      return shape(y, hump(n, 1.4));
    },
  },
  /** Awake again, at once: a sharp breath in. */
  gasp: {
    lufs: -25,
    takes: 3,
    make: (sr, r) => {
      const out = buf(seconds(sr, 0.55));
      mix(out, breath(sr, r, 0.36, 900, 2100), 0.004 * sr);
      return burst(out, sr, r, 0.02, 0.12, 'low', 260, 0.8, 0.25, 0.02);
    },
  },
  /** Forehead on an open book. */
  thud: {
    lufs: -19,
    takes: 3,
    make: (sr, r) => {
      const out = buf(seconds(sr, 0.6));
      mix(out, knock(sr, r, range(r, 96, 112), 0.2, 0.006), 0);
      burst(out, sr, r, 0.004, 0.12, 'low', 700, 0.7, 0.55, 0.003);
      return mix(out, rustle(sr, r, 0.3, [700, 2400], 120), 0.03 * sr, 0.3);
    },
  },
  /** Long, wet, deep: somebody sleeps on a table (or standing). */
  snore: {
    lufs: -25,
    takes: 3,
    half: true,
    out: 0.1,
    make: (sr, r) => {
      const out = buf(seconds(sr, 2.3));
      const n = seconds(sr, 1.15);
      const f = range(r, 44, 54);
      const wob = drift(n, sr, 14, r);
      const x = reed(n, sr, (i) => f * (0.9 + 0.35 * wob[i]!));
      const nose = band(x, sr, 330, 2.2);
      mix(nose, band(x, sr, 820, 3), 0, 0.5);
      mix(nose, band(white(n, r), sr, 700, 1), 0, 0.3);
      shape(nose, (i) => hump(n, 0.9)(i) * (0.45 + 0.55 * wob[i]!));
      mix(out, nose, 0.01 * sr);
      // Then the air goes out through the lips.
      return mix(out, breath(sr, r, 0.8, 900, 420), 1.32 * sr, 0.34);
    },
  },
  /** One mosquito. Everybody knows it. */
  mosquito: {
    lufs: -31,
    takes: 1,
    loop: true,
    make: (sr, r) => {
      const n = seconds(sr, LOOP);
      const a = drift(n, sr, 2.4, r),
        b = drift(n, sr, 11, r);
      // Whole turns of the wing over the loop, so that the ends meet.
      let sum = 0;
      const f = (i: number) => 545 + 130 * a[i]! + 26 * b[i]!;
      for (let i = 0; i < n; i += 1) sum += f(i) / sr;
      const fix = Math.round(sum) / sum;
      const x = reed(n, sr, (i) => f(i) * fix);
      const y = high(low(x, sr, 5200, 0.7, true), sr, 420, 0.7, true);
      return shape(y, (i) => 0.55 + 0.45 * a[(i + (n >> 2)) % n]!);
    },
  },
  /** An open hand on a table top. */
  slap: {
    lufs: -17,
    takes: 3,
    make: (sr, r) => {
      const out = buf(seconds(sr, 0.42));
      burst(
        out,
        sr,
        r,
        0.003,
        0.05,
        'band',
        range(r, 900, 1200),
        0.6,
        1,
        0.001,
      );
      mix(out, knock(sr, r, range(r, 128, 150), 0.13, 0.003), 0, 0.8);
      return blur(out, sr, 0.35, 0.12, 0.5);
    },
  },
  /** Hammer between two small bells: an alarm clock with no mercy. */
  alarm: {
    lufs: -27,
    takes: 1,
    loop: true,
    make: (sr, r) => {
      const n = seconds(sr, LOOP);
      const out = buf(n);
      // It rings, draws breath, and rings again.
      for (let ring = 0; ring < LOOP / 2; ring += 1)
        for (let i = 0; i < 17; i += 1) {
          const f = i % 2 ? 900 : 1150;
          strike(
            out,
            sr,
            ring * 2 + 0.01 + i / 11 + range(r, 0, 0.005),
            [
              [f, 1, 0.3],
              [f * 1.52, 0.5, 0.2],
              [f * 2.7, 0.2, 0.1],
              [310, 0.4, 0.03],
            ],
            range(r, 0.8, 1),
            0.0012,
            true,
          );
        }
      return softClip(out);
    },
  },
  // -------------------------------------------------------------- the rush
  /** Forty people late: breath that keeps time with the steps. */
  pant: {
    lufs: -35,
    takes: 1,
    loop: true,
    make: (sr, r) => {
      const n = seconds(sr, LOOP);
      const out = buf(n);
      // Nobody breathes like a machine: long and short, deep and flat.
      const turns = Array.from({ length: 9 }, () => range(r, 0.75, 1.3));
      const all = turns.reduce((a, b) => a + b, 0);
      let at = 0;
      for (const turn of turns) {
        const long = (turn / all) * LOOP;
        const deep = range(r, 0.6, 1);
        const up = breath(sr, r, long * 0.42, 800, 1300 + 250 * deep);
        const down = breath(sr, r, long * 0.5, 1150, 560);
        mix(out, up, at * sr, 0.55 * deep, true);
        mix(out, down, (at + long * range(r, 0.44, 0.5)) * sr, deep, true);
        at += long;
      }
      return low(out, sr, 2600, 0.7, true);
    },
  },
  /** Shoulder against shoulder, two school bags. */
  bump: {
    lufs: -19,
    takes: 4,
    make: (sr, r) => {
      const out = buf(seconds(sr, 0.5));
      burst(out, sr, r, 0.003, 0.16, 'low', range(r, 300, 380), 0.8, 1, 0.004);
      mix(out, knock(sr, r, range(r, 84, 100), 0.14, 0.008), 0, 0.9);
      burst(out, sr, r, 0.012, 0.18, 'band', 1500, 0.6, 0.35, 0.01);
      grains(out, sr, r, 0.03, 0.3, (t) => 160 * (1 - t), {
        f: [900, 3800],
        length: [0.002, 0.008],
        gain: 0.35,
      });
      return out;
    },
  },
  /** A pile of papers leaves the hands and goes up. */
  papersup: {
    lufs: -25,
    takes: 2,
    make: (sr, r) => {
      const out = buf(seconds(sr, 1.5));
      mix(out, rustle(sr, r, 0.5, [700, 4200], 620), 0.004 * sr, 1.1);
      for (let i = 0; i < 16; i += 1)
        mix(
          out,
          rustle(sr, r, range(r, 0.07, 0.16), [1200, 5200], 240),
          range(r, 0.05, 1.1) * sr,
          range(r, 0.2, 0.7) * (1 - i / 26),
        );
      return dull(out, sr);
    },
  },
  /** Many sheets in the air: small dry wings. */
  flutter: {
    lufs: -31,
    takes: 1,
    loop: true,
    make: (sr, r) => {
      const n = seconds(sr, LOOP);
      const out = buf(n);
      for (let i = 0; i < 110; i += 1)
        mix(
          out,
          rustle(sr, r, range(r, 0.05, 0.14), [1300, 5600], 160),
          r() * n,
          range(r, 0.25, 1),
          true,
        );
      return out;
    },
  },
  /** A hand closes round a sheet in the air. */
  snatch: {
    lufs: -25,
    takes: 5,
    make: (sr, r) => {
      const out = buf(seconds(sr, 0.3));
      burst(
        out,
        sr,
        r,
        0.003,
        0.05,
        'band',
        range(r, 1700, 2500),
        0.7,
        1,
        0.002,
      );
      mix(out, rustle(sr, r, 0.16, [1500, 5200], 520), 0.008 * sr, 0.9);
      return dull(
        burst(out, sr, r, 0.004, 0.07, 'low', 420, 0.8, 0.4, 0.003),
        sr,
      );
    },
  },
  /** One sheet touches the floor. */
  sheet: {
    lufs: -31,
    takes: 4,
    make: (sr, r) => {
      const out = buf(seconds(sr, 0.22));
      burst(out, sr, r, 0.003, 0.07, 'low', 1100, 0.7, 0.8, 0.004);
      return mix(out, rustle(sr, r, 0.12, [1200, 3800], 120), 0.01 * sr, 0.6);
    },
  },
  /** A forehead and a pillar. The pillar is fine. */
  bonk: {
    lufs: -17,
    takes: 2,
    make: (sr, r) => {
      const out = buf(seconds(sr, 0.7));
      mix(out, knock(sr, r, range(r, 390, 430), 0.17, 0.002), 0);
      mix(out, knock(sr, r, range(r, 118, 130), 0.2, 0.004), 0, 0.8);
      burst(out, sr, r, 0.26, 0.09, 'low', 700, 0.8, 0.4, 0.003);
      return blur(out, sr, 0.6, 0.14, 0.4);
    },
  },
  /** The roller of an old copier, round and round. */
  copier: {
    lufs: -26,
    takes: 1,
    loop: true,
    make: (sr, r) => {
      const n = seconds(sr, LOOP);
      const hum = buf(n);
      for (const [cycles, g] of [
        [100 * LOOP, 1],
        [200 * LOOP, 0.4],
        [317 * LOOP, 0.16],
      ] as const)
        for (let i = 0; i < n; i += 1)
          hum[i] = hum[i]! + g * Math.sin((TAU * cycles * i) / n);
      scale(hum, 0.16);
      mix(hum, band(pink(n, r, true), sr, 1400, 0.8, true), 0, 0.5);
      for (let k = 0; k < 8; k += 1) {
        const at = (k * LOOP) / 8;
        mix(hum, rustle(sr, r, 0.34, [800, 3200], 170), at * sr, 0.9, true);
        mix(hum, knock(sr, r, 240, 0.05, 0.002), (at + 0.4) * sr, 0.6, true);
      }
      return hum;
    },
  },
  /** It shakes on its small wheels and cannot hold it any longer. */
  rumble: {
    lufs: -19,
    takes: 1,
    loop: true,
    half: true,
    make: (sr, r) => {
      const n = seconds(sr, LOOP);
      const out = low(pink(n, r, true), sr, 240, 0.9, true);
      for (let i = 0; i < LOOP * 13; i += 1)
        mix(
          out,
          knock(sr, r, range(r, 120, 260), 0.07, 0.003),
          (i / 13 + range(r, 0, 0.03)) * sr,
          range(r, 0.5, 1.1),
          true,
        );
      return out;
    },
  },
  /** The lid flies open and a whole pack of paper comes out. */
  eruption: {
    lufs: -19,
    takes: 1,
    out: 0.2,
    make: (sr, r) => {
      const out = buf(seconds(sr, 2.6));
      mix(out, knock(sr, r, 92, 0.34, 0.004), 0, 1.6);
      mix(out, knock(sr, r, 610, 0.2, 0.001), 0.01 * sr, 0.7);
      burst(out, sr, r, 0.004, 0.5, 'low', 480, 0.7, 1.1, 0.01);
      for (let i = 0; i < 44; i += 1)
        mix(
          out,
          rustle(sr, r, range(r, 0.07, 0.18), [900, 5200], 300),
          (0.05 + 1.9 * (i / 44) ** 1.3) * sr,
          range(r, 0.5, 1) * (1 - i / 60),
        );
      return dull(softClip(out), sr);
    },
  },
  /** A heavy door on dry hinges comes round. */
  hinge: {
    lufs: -24,
    takes: 2,
    make: (sr, r) => {
      const n = seconds(sr, 2.2);
      const wob = drift(n, sr, 3, r);
      const x = reed(n, sr, (i) => 96 + 70 * wob[i]! + (40 * i) / n);
      const y = band(x, sr, 980, 6);
      mix(y, band(x, sr, 1720, 9), 0, 0.7);
      mix(y, band(x, sr, 420, 3), 0, 0.5);
      shape(y, (i) => hump(n, 0.6)(i) * (0.2 + wob[(i * 3) % n]!));
      return blur(y, sr, 0.8, 0.12, 0.5);
    },
  },
  /** And shuts. */
  bang: {
    lufs: -14,
    takes: 1,
    make: (sr, r) => {
      const out = buf(seconds(sr, 1.3));
      mix(out, knock(sr, r, 78, 0.36, 0.005), 0, 1.4);
      mix(out, knock(sr, r, 205, 0.2, 0.002), 0, 0.8);
      burst(out, sr, r, 0.003, 0.12, 'low', 1300, 0.7, 0.8, 0.002);
      mix(out, knock(sr, r, 1450, 0.06, 0.0007), 0.05 * sr, 0.4);
      return blur(out, sr, 1.1, 0.2, 0.4);
    },
  },
  /** Trousers over a polished floor. */
  slide: {
    lufs: -19,
    takes: 2,
    make: (sr, r) => {
      const n = seconds(sr, 1.05);
      const x = sweep(pink(n, r), sr, 'band', (i) => 1500 - (900 * i) / n, 0.7);
      const wob = drift(n, sr, 26, r);
      shape(x, (i) => attackDecay(sr, 0.05, 1.5)(i) * (0.6 + 0.6 * wob[i]!));
      const squeak = reed(n, sr, (i) => 640 + (300 * i) / n + 60 * wob[i]!);
      shape(squeak, (i) => hump(n, 5)(i) * 0.16);
      return mix(x, band(squeak, sr, 1300, 1.4));
    },
  },
  // -------------------------------------------------------------- the exam
  /** Forty sheets are turned over at the same moment. */
  turnall: {
    lufs: -22.5,
    takes: 1,
    out: 0.15,
    make: (sr, r) => {
      const out = buf(seconds(sr, 1.4));
      for (let i = 0; i < 34; i += 1) {
        const at = 0.02 + Math.abs(r() + r() - 1) * 0.55;
        mix(
          out,
          rustle(sr, r, range(r, 0.16, 0.3), [900, 4600], 190),
          at * sr,
          range(r, 0.35, 1),
        );
        burst(
          out,
          sr,
          r,
          at + range(r, 0.2, 0.34),
          0.05,
          'low',
          900,
          0.7,
          range(r, 0.1, 0.35),
          0.003,
        );
      }
      return dull(blur(out, sr, 0.7, 0.14, 0.5), sr);
    },
  },
  /** One's own ball pen, as long as it writes. */
  pen: {
    lufs: -31.5,
    takes: 1,
    loop: true,
    make: (sr, r) => {
      const n = seconds(sr, LOOP);
      const x = band(pink(n, r, true), sr, 3100, 1.1, true);
      mix(x, band(pink(n, r, true), sr, 700, 1.5, true), 0, 0.4);
      const wave = drift(n, sr, 13, r);
      return shape(x, (i) => 0.35 + 1.1 * wave[i]!);
    },
  },
  /** A whole hall that writes. */
  pens: {
    lufs: -34,
    takes: 1,
    loop: true,
    make: (sr, r) => {
      const n = seconds(sr, LOOP);
      const out = buf(n);
      for (let i = 0; i < 210; i += 1) {
        const m = seconds(sr, range(r, 0.05, 0.2));
        const x = band(white(m, r), sr, range(r, 1900, 4600), 1.2);
        shape(x, hump(m, 0.8));
        mix(out, x, r() * n, range(r, 0.2, 1), true);
      }
      return out;
    },
  },
  /** The dry pen is shaken. */
  rattle: {
    lufs: -24,
    takes: 3,
    make: (sr, r) => {
      const out = buf(seconds(sr, 0.2));
      for (const at of [0, 0.05, 0.085])
        mix(
          out,
          knock(sr, r, range(r, 2300, 2900), 0.03, 0.0005),
          at * sr,
          1 - at * 6,
        );
      return burst(out, sr, r, 0.003, 0.09, 'band', 1400, 0.7, 0.14, 0.02);
    },
  },
  /** The red pen: down and up. */
  tick: {
    lufs: -23,
    takes: 3,
    make: (sr, r) => {
      const out = buf(seconds(sr, 0.36));
      for (const [at, long, f] of [
        [0.004, 0.07, 1900],
        [0.09, 0.16, 2700],
      ] as const) {
        const n = seconds(sr, long);
        const x = band(pink(n, r), sr, f * range(r, 0.92, 1.08), 1);
        mix(out, shape(x, hump(n, 0.7)), at * sr);
      }
      return burst(out, sr, r, 0.002, 0.03, 'low', 500, 0.8, 0.5, 0.002);
    },
  },
  /** Forty pens are put down. */
  down: {
    lufs: -21,
    takes: 1,
    make: (sr, r) => {
      const out = buf(seconds(sr, 1));
      for (let i = 0; i < 26; i += 1)
        mix(
          out,
          knock(sr, r, range(r, 900, 2600), 0.045, 0.0008),
          (0.01 + Math.abs(r() + r() - 1) * 0.55) * sr,
          range(r, 0.2, 1),
        );
      return blur(out, sr, 0.5, 0.12, 0.5);
    },
  },
  /** The paper is pulled out from under the pen. */
  yank: {
    lufs: -23,
    takes: 1,
    make: (sr, r) => {
      const n = seconds(sr, 0.34);
      const out = buf(seconds(sr, 0.5));
      const x = sweep(pink(n, r), sr, 'band', (i) => 900 + (4200 * i) / n, 0.8);
      mix(
        out,
        shape(x, (i) => (i / n) ** 0.7 * hump(n, 0.4)(i)),
        0.002 * sr,
      );
      return dull(
        mix(out, rustle(sr, r, 0.2, [1500, 5600], 420), 0.2 * sr, 0.7),
        sr,
      );
    },
  },
} satisfies Recipes;
