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
  softClip,
  strike,
  sweep,
  TAU,
  vary,
  white,
} from '../../world/audio-dsp';
import type { Buf, Mode, Rng } from '../../world/audio-dsp';
import type { Recipes } from '../recipe';

// A dark classroom: shoes with weight, a chair that scrapes, breath, doors,
// lamps that die. Everything is calculated, no recordings. Own work.

/** Door leaf of wood in a steel frame. */
const LEAF: Mode[] = [
  [68, 1, 0.34],
  [113, 0.85, 0.26],
  [187, 0.55, 0.17],
  [296, 0.4, 0.11],
  [540, 0.22, 0.06],
  [1240, 0.1, 0.03],
];
/** Handle and lock. */
const STEEL: Mode[] = [
  [820, 0.6, 0.1],
  [1730, 0.7, 0.08],
  [2950, 0.5, 0.05],
  [4600, 0.3, 0.03],
];
const CHAIR: Mode[] = [
  [310, 0.8, 0.12],
  [640, 0.7, 0.14],
  [1180, 0.6, 0.12],
  [2260, 0.4, 0.09],
  [3700, 0.25, 0.05],
];

/** A leather heel, then the sole, on tiles in a room where nobody speaks. */
function step(sr: number, r: Rng): Buf {
  const out = buf(seconds(sr, 0.95));
  const heel: Mode[] = [
    [74, 1.1, 0.13],
    [142, 0.8, 0.09],
    [265, 0.45, 0.05],
    [980, 0.28, 0.018],
    [2100, 0.14, 0.012],
  ];
  strike(out, sr, 0.004, vary(heel, r, 0.07), 1, 0.0028);
  burst(out, sr, r, 0.004, 0.03, 'band', 1500, 0.7, 0.16, 0.0008);
  const sole = range(r, 0.085, 0.12);
  strike(out, sr, sole, vary(heel, r, 0.1), 0.34, 0.006);
  burst(out, sr, r, sole, 0.07, 'band', 620, 0.6, 0.16, 0.008);
  // Leather gives a little.
  grains(out, sr, r, sole, sole + 0.12, () => 70, {
    f: [700, 2400],
    length: [0.003, 0.011],
    gain: 0.09,
  });
  return blur(out, sr, 0.75, 0.3, 0.5);
}

/** Air through the mouth: in, a stop, out; `f` is where it is bright. */
function air(
  out: Buf,
  sr: number,
  r: Rng,
  t: number,
  long: number,
  from: number,
  to: number,
  gain: number,
  shake: number,
) {
  const n = seconds(sr, long);
  const w = drift(n, sr, 13, r);
  const x = white(n, r);
  const y = new Float32Array(x) as Buf;
  sweep(x, sr, 'band', (i) => from + ((to - from) * i) / n, 1.1);
  sweep(y, sr, 'band', (i) => 2.7 * (from + ((to - from) * i) / n), 1.6);
  mix(x, y, 0, 0.45);
  const env = hump(n, 1.25);
  shape(x, (i) => env(i) * (1 - shake + shake * w[i]!));
  mix(out, x, t * sr, gain);
}

/** Wood or steel dragged over tiles: it sticks and slips, faster and slower. */
function scrape(out: Buf, sr: number, r: Rng, t: number, long: number) {
  const n = seconds(sr, long);
  const x = buf(n);
  const speed = drift(n, sr, 9, r);
  let p = 0;
  for (let i = 0; i < n; i += 1) {
    const k = i / n;
    p += (150 + 210 * Math.sin(Math.PI * k) + 130 * speed[i]!) / sr;
    p -= Math.floor(p);
    // It slips once per turn.
    x[i] = (p - 0.5) * 0.9 + (r() * 2 - 1) * (0.25 + 0.5 * (1 - p));
  }
  const body = band(new Float32Array(x) as Buf, sr, 720, 1.6);
  mix(body, band(new Float32Array(x) as Buf, sr, 1750, 2.4), 0, 0.8);
  mix(body, band(x, sr, 3300, 2), 0, 0.35);
  shape(body, (i) => {
    const k = i / n;
    return (
      Math.min(1, k / 0.06) * Math.min(1, (1 - k) / 0.12) * (0.5 + speed[i]!)
    );
  });
  mix(out, body, t * sr, 1);
}

/** Cloth under a hand. */
function cloth(out: Buf, sr: number, r: Rng, t: number, long: number, g = 1) {
  const n = seconds(sr, long);
  const x = high(low(pink(n, r), sr, 3400), sr, 320);
  const w = drift(n, sr, 24, r);
  const env = hump(n, 0.8);
  mix(
    out,
    shape(x, (i) => env(i) * w[i]! ** 1.6),
    t * sr,
    3.2 * g,
  );
}

const thud = (sr: number, r: Rng, from: number, to: number, long: number) => {
  const n = seconds(sr, long);
  const x = buf(n);
  let p = range(r, 0, 0.1);
  for (let i = 0; i < n; i += 1) {
    p += (to + (from - to) * Math.exp(-i / sr / 0.05)) / sr;
    x[i] = Math.sin(TAU * p);
  }
  return shape(x, attackDecay(sr, 0.003, long * 0.9));
};

export default {
  /** One heavy step; turn it down for steps that are still far away. */
  step: { lufs: -20, takes: 6, out: 0.08, make: step },

  /** The clock on the wall. */
  tick: {
    lufs: -34,
    takes: 4,
    make: (sr, r, take) => {
      const out = buf(seconds(sr, 0.3));
      const f = take % 2 ? 0.86 : 1;
      strike(
        out,
        sr,
        0.002,
        vary(
          [
            [1450 * f, 1, 0.022],
            [2700 * f, 0.8, 0.016],
            [4300 * f, 0.5, 0.01],
            [410 * f, 0.5, 0.03],
          ],
          r,
          0.01,
        ),
      );
      return blur(out, sr, 0.5, 0.22);
    },
  },

  /** Your own breath when you are afraid: quick and not quite steady. */
  breath: {
    lufs: -31,
    takes: 5,
    out: 0.05,
    make: (sr, r) => {
      const out = buf(seconds(sr, 1.55));
      air(out, sr, r, 0.01, range(r, 0.5, 0.62), 1250, 1900, 0.7, 0.55);
      air(out, sr, r, 0.74, range(r, 0.62, 0.76), 1050, 560, 1, 0.65);
      return out;
    },
  },
  /** Somebody else's, slow, through the nose, next to your ear. */
  near: {
    lufs: -26,
    takes: 3,
    out: 0.08,
    make: (sr, r) => {
      const out = buf(seconds(sr, 2.9));
      air(out, sr, r, 0.02, 1.15, 680, 980, 0.55, 0.2);
      air(out, sr, r, 1.32, 1.5, 620, 300, 1, 0.25);
      const chest = low(pink(out.length, r), sr, 170);
      const env = hump(seconds(sr, 1.5), 1.4);
      const from = seconds(sr, 1.32);
      mix(
        out,
        shape(chest, (i) => (i >= from ? env(i - from) : 0)),
        0,
        1.1,
      );
      return out;
    },
  },
  /** A whole class draws its breath and keeps it. */
  gasp: {
    lufs: -25,
    takes: 2,
    out: 0.08,
    make: (sr, r) => {
      const out = buf(seconds(sr, 0.95));
      for (let i = 0; i < 16; i += 1)
        air(
          out,
          sr,
          r,
          0.005 + 0.1 * r(),
          range(r, 0.28, 0.5),
          range(r, 900, 1500),
          range(r, 1700, 2900),
          range(r, 0.25, 1),
          0.25,
        );
      return blur(out, sr, 0.6, 0.25);
    },
  },

  /** A tube goes off and on again. */
  flicker: {
    lufs: -28,
    takes: 4,
    make: (sr, r) => {
      const out = buf(seconds(sr, 0.42));
      strike(
        out,
        sr,
        0.003,
        vary(
          [
            [2350, 1, 0.07],
            [3900, 0.7, 0.05],
            [6100, 0.4, 0.03],
          ],
          r,
          0.06,
        ),
        0.6,
      );
      const n = seconds(sr, range(r, 0.13, 0.24));
      const x = buf(n);
      for (let i = 0; i < n; i += 1) {
        const p = (i * 100) / sr;
        x[i] = (p - Math.floor(p) < 0.16 ? 1 : 0) * (0.4 + 0.6 * r());
      }
      mix(
        out,
        shape(band(x, sr, 1900, 0.8), hump(n, 0.6)),
        seconds(sr, 0.015),
        1.3,
      );
      return out;
    },
  },
  /** The mains go: a relay falls, the hum sinks away. */
  die: {
    lufs: -21,
    takes: 1,
    out: 0.2,
    make: (sr, r) => {
      const out = buf(seconds(sr, 2.1));
      strike(out, sr, 0.004, vary(STEEL, r), 0.35, 0.001);
      mix(out, thud(sr, r, 120, 44, 0.42), 0, 0.9);
      const n = seconds(sr, 1.7);
      const x = buf(n);
      let p = 0;
      for (let i = 0; i < n; i += 1) {
        const k = i / n;
        p += (100 * (1 - 0.72 * Math.sqrt(k))) / sr;
        x[i] = Math.tanh(3 * Math.sin(TAU * p)) * (1 - k) ** 1.6;
      }
      mix(out, low(x, sr, 480), seconds(sr, 0.02), 0.34);
      return blur(out, sr, 1.1, 0.3, 0.6);
    },
  },
  /** Air that grows and stops: something is right behind you. */
  swell: {
    lufs: -22,
    takes: 2,
    out: 0.03,
    make: (sr, r) => {
      const n = seconds(sr, 1.7);
      const x = pink(n, r);
      sweep(x, sr, 'band', (i) => 160 + 1500 * (i / n) ** 3, 0.8);
      const deep = low(pink(n, r), sr, 110);
      mix(x, deep, 0, 1.5);
      return shape(x, (i) => (i / n) ** 2.4 * Math.min(1, (n - i) / 500));
    },
  },
  /** A blow in the stomach: the face is there. */
  hit: {
    lufs: -15,
    takes: 2,
    out: 0.2,
    make: (sr, r) => {
      const out = buf(seconds(sr, 1.5));
      mix(out, thud(sr, r, 170, 38, 1.1), 0, 1);
      burst(out, sr, r, 0.001, 0.24, 'band', 330, 0.5, 0.55, 0.001);
      burst(out, sr, r, 0.001, 0.06, 'high', 2600, 0.7, 0.16, 0.001);
      return blur(softClip(out, 0.6), sr, 1.3, 0.28, 0.65);
    },
  },

  /** A chair is pushed back. */
  chair: {
    lufs: -20,
    takes: 3,
    out: 0.06,
    make: (sr, r) => {
      const out = buf(seconds(sr, 0.95));
      scrape(out, sr, r, 0.01, range(r, 0.42, 0.6));
      return blur(out, sr, 0.6, 0.2);
    },
  },
  /** It falls over. */
  topple: {
    lufs: -18,
    takes: 2,
    out: 0.08,
    make: (sr, r) => {
      const out = buf(seconds(sr, 1.3));
      let t = 0.006;
      for (const g of [1, 0.55, 0.32, 0.18]) {
        strike(out, sr, t, vary(CHAIR, r, 0.08), g, 0.0008);
        mix(out, thud(sr, r, 150, 80, 0.12), t * sr, g * 0.5);
        burst(out, sr, r, t, 0.03, 'band', 1800, 0.7, 0.2 * g, 0.0008);
        t += range(r, 0.085, 0.19) * (0.6 + g);
      }
      return blur(out, sr, 0.7, 0.22);
    },
  },
  /** Two hands take hold of a shirt. */
  grab: {
    lufs: -23,
    takes: 3,
    out: 0.05,
    make: (sr, r) => {
      const out = buf(seconds(sr, 0.6));
      mix(out, thud(sr, r, 130, 72, 0.14), 0, 0.7);
      cloth(out, sr, r, 0.004, range(r, 0.3, 0.46), 1.1);
      return out;
    },
  },
  cloth: {
    lufs: -31,
    takes: 4,
    out: 0.05,
    make: (sr, r) => {
      const out = buf(seconds(sr, 0.55));
      cloth(out, sr, r, 0.005, range(r, 0.3, 0.5));
      return out;
    },
  },

  /** Hinges, slowly. */
  creak: {
    lufs: -25,
    takes: 2,
    out: 0.1,
    make: (sr, r) => {
      const out = buf(seconds(sr, 2.2));
      const n = seconds(sr, 1.75);
      const speed = drift(n, sr, 3.2, r);
      const x = buf(n);
      let p = 0;
      for (let i = 0; i < n; i += 1) {
        p += (26 + 120 * speed[i]! ** 2) / sr;
        if (p >= 1) {
          p -= 1;
          x[i] = 0.6 + 0.4 * r();
        }
      }
      const wood = band(new Float32Array(x) as Buf, sr, 560, 7);
      mix(wood, band(new Float32Array(x) as Buf, sr, 1130, 9), 0, 0.8);
      mix(wood, band(x, sr, 2350, 8), 0, 0.4);
      const env = hump(n, 0.5);
      mix(
        out,
        shape(wood, (i) => env(i) * (0.3 + 0.7 * speed[i]!)),
        seconds(sr, 0.05),
        9,
      );
      return blur(out, sr, 1, 0.34);
    },
  },
  /** A shoulder against the door: it flies open and hits the wall. */
  bang: {
    lufs: -14,
    takes: 1,
    out: 0.2,
    make: (sr, r) => {
      const out = buf(seconds(sr, 2));
      strike(out, sr, 0.003, vary(LEAF, r), 1, 0.002);
      strike(out, sr, 0.004, vary(STEEL, r), 0.3, 0.0008);
      burst(out, sr, r, 0.003, 0.08, 'band', 900, 0.6, 0.4, 0.001);
      strike(out, sr, 0.19, vary(LEAF, r, 0.12), 0.7, 0.0015);
      strike(out, sr, 0.192, vary(STEEL, r, 0.1), 0.35, 0.0008);
      burst(out, sr, r, 0.19, 0.06, 'band', 1400, 0.6, 0.3, 0.001);
      return blur(softClip(out, 0.75), sr, 1.2, 0.26);
    },
  },
  /** The door falls shut, and the corridor answers. */
  slam: {
    lufs: -13,
    takes: 1,
    out: 0.4,
    make: (sr, r) => {
      const out = buf(seconds(sr, 3.4));
      strike(out, sr, 0.003, vary(LEAF, r), 1.2, 0.0014);
      strike(out, sr, 0.016, vary(LEAF, r, 0.1), 0.5, 0.003);
      strike(out, sr, 0.01, vary(STEEL, r), 0.4, 0.0008);
      strike(out, sr, 0.055, vary(STEEL, r, 0.1), 0.18, 0.0008);
      mix(out, thud(sr, r, 110, 46, 0.5), 0, 0.8);
      burst(out, sr, r, 0.003, 0.11, 'band', 1000, 0.5, 0.45, 0.001);
      return blur(softClip(out, 0.75), sr, 2.6, 0.4, 0.4);
    },
  },

  /** Air past the ears. */
  fly: {
    lufs: -21,
    takes: 1,
    out: 0.04,
    make: (sr, r) => {
      const n = seconds(sr, 0.95);
      const x = pink(n, r);
      sweep(x, sr, 'band', (i) => 340 + 900 * Math.sin((i / n) * 3), 0.9);
      return shape(x, (i) => Math.sin(Math.PI * (i / n) ** 1.6));
    },
  },
  /** A body on the tiles, a hand, a slide. */
  land: {
    lufs: -16,
    takes: 2,
    out: 0.15,
    make: (sr, r) => {
      const out = buf(seconds(sr, 1.6));
      mix(out, thud(sr, r, 150, 52, 0.4), 0, 1.1);
      burst(out, sr, r, 0.002, 0.12, 'band', 420, 0.6, 0.5, 0.002);
      mix(out, thud(sr, r, 170, 70, 0.25), 0.13 * sr, 0.6);
      burst(out, sr, r, 0.21, 0.03, 'band', 1300, 0.7, 0.28, 0.001);
      cloth(out, sr, r, 0.1, 0.75, 0.8);
      return blur(out, sr, 1.5, 0.25);
    },
  },
  /** A pencil falls, bounces and rolls. */
  pencil: {
    lufs: -30,
    takes: 2,
    out: 0.08,
    make: (sr, r) => {
      const out = buf(seconds(sr, 1.5));
      const wood: Mode[] = [
        [1350, 1, 0.035],
        [2850, 0.8, 0.025],
        [4700, 0.4, 0.014],
      ];
      let t = 0.005,
        gap = 0.17;
      for (let g = 1; g > 0.05; g *= 0.66) {
        strike(out, sr, t, vary(wood, r, 0.05), g);
        t += gap;
        gap *= 0.7;
      }
      for (let g = 0.14; g > 0.02 && t < 1.35; g *= 0.86) {
        strike(out, sr, t, vary(wood, r, 0.03), g, 0.001);
        t += range(r, 0.045, 0.06);
      }
      return blur(out, sr, 0.7, 0.3);
    },
  },
  /** Paper on a head. */
  tock: {
    lufs: -19,
    takes: 2,
    out: 0.05,
    make: (sr, r) => {
      const out = buf(seconds(sr, 0.45));
      strike(
        out,
        sr,
        0.002,
        vary(
          [
            [330, 1, 0.05],
            [640, 0.8, 0.035],
            [1150, 0.4, 0.02],
          ],
          r,
        ),
        1,
        0.0018,
      );
      burst(out, sr, r, 0.002, 0.045, 'band', 2300, 0.8, 0.3, 0.001);
      return blur(out, sr, 0.5, 0.18);
    },
  },
  /** A thumb on the glass. */
  key: {
    lufs: -33,
    takes: 5,
    make: (sr, r) => {
      const out = buf(seconds(sr, 0.09));
      strike(
        out,
        sr,
        0.002,
        vary(
          [
            [900, 1, 0.012],
            [1900, 0.6, 0.008],
          ],
          r,
          0.08,
        ),
        1,
        0.0012,
      );
      return out;
    },
  },

  /** The marker is lifted off the board: a short squeak and a tap. */
  stop: {
    lufs: -25,
    takes: 3,
    make: (sr, r) => {
      const out = buf(seconds(sr, 0.32));
      const n = seconds(sr, 0.06);
      const x = buf(n);
      let p = 0;
      for (let i = 0; i < n; i += 1) {
        p += (980 + 520 * (i / n)) / sr;
        x[i] = Math.sin(TAU * p) * (0.5 + 0.5 * r());
      }
      mix(out, shape(x, hump(n, 0.7)), 0, 0.22);
      strike(
        out,
        sr,
        0.058,
        vary(
          [
            [240, 1, 0.05],
            [520, 0.8, 0.035],
            [1150, 0.4, 0.018],
          ],
          r,
          0.06,
        ),
        1,
        0.0014,
      );
      return blur(out, sr, 0.5, 0.2);
    },
  },
  /** A leather sole turns on the tiles: somebody is coming round. */
  shoe: {
    lufs: -20,
    takes: 4,
    out: 0.05,
    make: (sr, r) => {
      const out = buf(seconds(sr, 0.6));
      const n = seconds(sr, range(r, 0.2, 0.28));
      const x = pink(n, r);
      sweep(x, sr, 'band', (i) => 420 + 760 * (i / n), 1.8);
      const w = drift(n, sr, 28, r);
      const env = hump(n, 0.7);
      mix(
        out,
        shape(x, (i) => env(i) * (0.4 + w[i]!)),
        0,
        2.4,
      );
      strike(
        out,
        sr,
        n / sr - 0.02,
        vary(
          [
            [92, 1, 0.09],
            [190, 0.7, 0.06],
            [420, 0.35, 0.03],
          ],
          r,
          0.07,
        ),
        0.8,
        0.0025,
      );
      return blur(out, sr, 0.7, 0.26);
    },
  },
  /** A chair creaks under somebody who turns round. */
  seat: {
    lufs: -23,
    takes: 3,
    out: 0.06,
    make: (sr, r) => {
      const out = buf(seconds(sr, 0.7));
      const n = seconds(sr, 0.42);
      const speed = drift(n, sr, 6, r);
      const x = buf(n);
      let p = 0;
      for (let i = 0; i < n; i += 1) {
        p += (60 + 150 * speed[i]! ** 2) / sr;
        if (p >= 1) {
          p -= 1;
          x[i] = 0.5 + 0.5 * r();
        }
      }
      const wood = band(new Float32Array(x) as Buf, sr, 480, 6);
      mix(wood, band(x, sr, 1020, 8), 0, 0.7);
      mix(out, shape(wood, hump(n, 0.5)), 0, 8);
      cloth(out, sr, r, 0.1, 0.4, 0.4);
      return blur(out, sr, 0.5, 0.2);
    },
  },
  /** "Psst", close by. */
  psst: {
    lufs: -27,
    takes: 2,
    out: 0.05,
    make: (sr, r) => {
      const out = buf(seconds(sr, 0.5));
      burst(out, sr, r, 0.002, 0.02, 'band', 900, 0.7, 0.5, 0.001);
      const n = seconds(sr, 0.3);
      const x = band(white(n, r), sr, 4300, 0.9);
      mix(out, shape(x, hump(n, 0.8)), seconds(sr, 0.02), 0.5);
      return out;
    },
  },
  /** The page waits for an arrow: two soft taps of the glass. */
  ask: {
    lufs: -27,
    takes: 1,
    make: (sr, r) => {
      const out = buf(seconds(sr, 0.22));
      for (const t of [0.002, 0.085])
        strike(
          out,
          sr,
          t,
          vary(
            [
              [620, 1, 0.03],
              [1240, 0.5, 0.016],
            ],
            r,
            0.01,
          ),
          1,
          0.0016,
        );
      return out;
    },
  },

  /** An empty, dark room: a low pressure on the ears. */
  dark: {
    lufs: -29,
    takes: 1,
    loop: true,
    half: true,
    make: (sr, r) => {
      const n = seconds(sr, 9);
      const x = low(pink(n, r, true), sr, 95, 0.8, true);
      const slow = drift(n, sr, 0.5, r);
      const far = band(pink(n, r, true), sr, 240, 0.9, true);
      const w = drift(n, sr, 0.8, r);
      for (let i = 0; i < n; i += 1)
        x[i] = x[i]! * (0.55 + 0.6 * slow[i]!) + far[i]! * 0.12 * (0.3 + w[i]!);
      return x;
    },
  },
  /** The fans and thirty people who say nothing. */
  hush: {
    lufs: -38,
    takes: 1,
    loop: true,
    make: (sr, r) => {
      const n = seconds(sr, 8);
      const x = band(pink(n, r, true), sr, 420, 0.5, true);
      const w = drift(n, sr, 2.4, r);
      const hiss = high(pink(n, r, true), sr, 3000, 0.7, true);
      for (let i = 0; i < n; i += 1)
        x[i] = x[i]! * (0.75 + 0.35 * w[i]!) + hiss[i]! * 0.05;
      return x;
    },
  },
} satisfies Recipes;
