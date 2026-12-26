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
  spinner,
  strike,
  sweep,
  TAU,
  vary,
  white,
} from '../../world/audio-dsp';
import type { Buf, Mode, Rng } from '../../world/audio-dsp';
import type { Recipes } from '../recipe';

// A power cut on the campus: crickets, humming lamps, switch boxes, a generator
// with a pull cord, and everything that makes one jump. All computed.

const IRON: readonly Mode[] = [
  [92, 1, 0.5],
  [187, 0.9, 0.42],
  [341, 0.6, 0.3],
  [702, 0.4, 0.2],
  [1490, 0.25, 0.12],
];
const SHEET: readonly Mode[] = [
  [143, 1, 0.55],
  [271, 0.8, 0.5],
  [463, 0.7, 0.42],
  [811, 0.5, 0.32],
  [1630, 0.35, 0.2],
  [2790, 0.2, 0.12],
];
const CLICK: readonly Mode[] = [
  [1900, 1, 0.03],
  [3400, 0.7, 0.025],
  [5200, 0.4, 0.02],
];
const WOOD: readonly Mode[] = [
  [205, 1, 0.12],
  [478, 0.8, 0.09],
  [1010, 0.45, 0.06],
  [1880, 0.25, 0.04],
];
const CARD: readonly Mode[] = [
  [110, 1, 0.16],
  [238, 0.7, 0.1],
  [540, 0.35, 0.06],
];

type Vowel = readonly [number, number, number];
const HA: Vowel = [760, 1220, 2550],
  HE: Vowel = [540, 1780, 2600],
  AH: Vowel = [700, 1120, 2500],
  EE: Vowel = [330, 2150, 2900],
  OO: Vowel = [340, 740, 2300];

/** One syllable of an invented throat. */
function voice(
  out: Buf,
  sr: number,
  r: Rng,
  s: {
    t: number;
    long: number;
    pitch: readonly [number, number];
    vowel: Vowel;
    to?: Vowel;
    gain: number;
    air: number;
    puff?: number;
    rough?: number;
  },
): void {
  const n = seconds(sr, s.long),
    x = buf(n),
    shake = drift(n, sr, 9, r),
    puff = s.puff ?? 0.03;
  let phase = r(),
    soft = 0;
  for (let i = 0; i < n; i += 1) {
    const k = i / n,
      t = i / sr;
    const f =
      (s.pitch[0] + (s.pitch[1] - s.pitch[0]) * k) * (0.97 + 0.06 * shake[i]!);
    phase += (f * (1 + (s.rough ?? 0) * (r() - 0.5))) / sr;
    phase -= Math.floor(phase);
    const open = phase < 0.58 ? Math.sin((Math.PI * phase) / 0.58) ** 1.4 : 0;
    const tone = Math.min(1, Math.max(0, (t - puff) / 0.02));
    const breath =
      (r() * 2 - 1) * (t < puff + 0.02 ? 0.5 : s.air * (0.15 + 0.4 * open));
    x[i] = (open - soft) * 6 * tone + breath * 0.55;
    soft = open;
  }
  const y = new Float32Array(x) as Buf,
    z = new Float32Array(x) as Buf,
    to = s.to ?? s.vowel;
  const way = (j: 0 | 1 | 2) => (i: number) =>
    s.vowel[j] + ((to[j] - s.vowel[j]) * i) / n;
  sweep(x, sr, 'band', way(0), 4);
  sweep(y, sr, 'band', way(1), 7);
  sweep(z, sr, 'band', way(2), 8);
  mix(x, y, 0, 0.7);
  mix(x, z, 0, 0.32);
  shape(x, (i) => {
    const t = i / sr,
      left = (n - i) / sr;
    return Math.min(1, t / 0.014) * Math.min(1, left / (s.long * 0.45)) ** 1.3;
  });
  mix(out, x, s.t * sr, s.gain);
}

/** "Hahaha!" of one person. */
function laugh(sr: number, r: Rng, base: number): Buf {
  const out = buf(seconds(sr, 2.1)),
    times = Math.round(range(r, 6, 9)),
    vowel = r() < 0.65 ? HA : HE,
    top = range(r, 1.25, 1.55);
  let t = 0.01;
  for (let i = 0; i < times; i += 1) {
    const k = i / times,
      p = base * (top - k * 0.42) * range(r, 0.95, 1.05),
      long = range(r, 0.105, 0.145) * (i === times - 1 ? 1.9 : 1);
    voice(out, sr, r, {
      t,
      long,
      pitch: [p * 1.08, p * 0.8],
      vowel,
      gain: (1 - k * 0.6) * range(r, 0.85, 1),
      air: 0.35 + k * 0.5,
      puff: 0.026,
    });
    t += long + range(r, 0.035, 0.065) + k * 0.03;
  }
  return blur(low(high(out, sr, 150), sr, 6500), sr, 0.5, 0.12, 0.4);
}
/** "BHAOO!", right behind the ear. */
function boo(sr: number, r: Rng, base: number): Buf {
  const out = buf(seconds(sr, 0.95));
  burst(out, sr, r, 0, 0.05, 'low', 420, 0.8, 1.1, 0.003);
  voice(out, sr, r, {
    t: 0.02,
    long: 0.26,
    pitch: [base * 1.25, base * 1.45],
    vowel: AH,
    gain: 1,
    air: 0.6,
    puff: 0.05,
    rough: 0.3,
  });
  voice(out, sr, r, {
    t: 0.24,
    long: 0.55,
    pitch: [base * 1.45, base * 0.95],
    vowel: AH,
    to: OO,
    gain: 1.1,
    air: 0.5,
    puff: 0.004,
    rough: 0.3,
  });
  return blur(low(out, sr, 7000), sr, 0.45, 0.14, 0.4);
}

/** A small engine fires once. */
function fire(
  out: Buf,
  sr: number,
  r: Rng,
  at: number,
  g: number,
  wrap = false,
) {
  const n = seconds(sr, 0.075),
    x = buf(n),
    f = range(r, 104, 122);
  for (let i = 0; i < n; i += 1) {
    const t = i / sr;
    x[i] =
      Math.sin(TAU * f * t * (1 - 1.8 * t)) * Math.exp(-t * 50) +
      0.5 * Math.sin(TAU * f * 2.6 * t) * Math.exp(-t * 80);
  }
  const puff = band(white(n, r), sr, range(r, 700, 950), 0.8);
  mix(x, shape(puff, attackDecay(sr, 0.002, 0.05)), 0, 1.2);
  shape(
    x,
    (i) => Math.min(1, i / (sr * 0.001)) * Math.min(1, (n - i) / (n * 0.2)),
  );
  mix(out, x, at * sr, g, wrap);
}

export default {
  /** Crickets in the hedges and air between the trees. */
  crickets: {
    lufs: -37,
    takes: 1,
    loop: true,
    make: (sr, r) => {
      const n = seconds(sr, 9.6),
        out = buf(n);
      for (let c = 0; c < 5; c += 1) {
        const f = range(r, 3900, 5100),
          every = range(r, 0.52, 0.9),
          g = range(r, 0.25, 1);
        const times = Math.round(9.6 / every);
        for (let k = 0; k < times; k += 1) {
          if (r() < 0.12) continue;
          for (let p = 0; p < 3; p += 1) {
            const m = seconds(sr, 0.024),
              x = buf(m);
            for (let i = 0; i < m; i += 1)
              x[i] =
                Math.sin((TAU * f * i) / sr) * Math.sin((Math.PI * i) / m) ** 2;
            mix(
              out,
              x,
              ((k / times) * 9.6 + p * 0.042 + c * 0.11) * sr,
              g * (0.6 + 0.2 * p),
              true,
            );
          }
        }
      }
      const air = low(pink(n, r, true), sr, 420, 0.6, true);
      return mix(out, scale(air, 0.9));
    },
  },
  /** Lamps and wires under power. */
  hum: {
    lufs: -38,
    takes: 1,
    loop: true,
    make: (sr, r) => {
      const n = seconds(sr, 6),
        out = buf(n);
      for (const [f, g] of [
        [100, 1],
        [200, 0.7],
        [300, 0.28],
        [400, 0.2],
        [600, 0.12],
        [1000, 0.05],
      ] as const) {
        const spin = spinner(f * 6, n, r() * TAU);
        for (let i = 0; i < n; i += 1) out[i] = out[i]! + spin() * g;
      }
      return mix(out, band(white(n, r), sr, 5200, 0.6, true), 0, 0.05);
    },
  },
  /** A block goes dark: a switch falls far away and the hum sinks. */
  out: {
    lufs: -24,
    takes: 4,
    out: 0.1,
    make: (sr, r) => {
      const out = buf(seconds(sr, 1.3));
      strike(out, sr, 0, vary(IRON, r), 1.2, 0.002);
      strike(out, sr, 0.012, vary(CLICK, r), 0.4);
      const n = seconds(sr, 0.8),
        x = buf(n);
      let p = 0;
      for (let i = 0; i < n; i += 1) {
        const k = i / n;
        p += (100 * (1 - 0.6 * k)) / sr;
        x[i] =
          (Math.sin(TAU * p) + 0.5 * Math.sin(TAU * 2 * p)) * (1 - k) ** 1.6;
      }
      mix(out, x, seconds(sr, 0.02), 0.5);
      return blur(out, sr, 1.1, 0.22, 0.5);
    },
  },
  /** A block comes back: clunk, tubes that tick, and the hum rises. */
  block: {
    lufs: -23,
    takes: 4,
    out: 0.15,
    make: (sr, r) => {
      const out = buf(seconds(sr, 1.7));
      strike(out, sr, 0, vary(IRON, r), 1.4, 0.0016);
      strike(out, sr, 0.004, vary(SHEET, r), 0.5, 0.001);
      for (const t of [0.12, 0.2, 0.34, 0.5])
        strike(out, sr, t + range(r, -0.02, 0.02), vary(CLICK, r), 0.5, 0.0005);
      const n = seconds(sr, 1.3),
        x = buf(n);
      for (let i = 0; i < n; i += 1) {
        const t = i / sr;
        x[i] =
          (Math.sin(TAU * 100 * t) +
            0.7 * Math.sin(TAU * 200 * t) +
            0.3 * Math.sin(TAU * 300 * t)) *
          Math.sin((Math.PI * i) / n) ** 1.2;
      }
      mix(out, x, seconds(sr, 0.12), 0.24);
      return blur(out, sr, 1, 0.2, 0.5);
    },
  },
  /** A flat hand on a torch that has a will of its own. */
  slap: {
    lufs: -25,
    takes: 4,
    make: (sr, r) => {
      const out = buf(seconds(sr, 0.22));
      burst(out, sr, r, 0, 0.035, 'band', 1300, 0.6, 1.4, 0.0008);
      strike(out, sr, 0, vary(SHEET, r), 0.25, 0.0015);
      strike(out, sr, 0.018, vary(CLICK, r), 0.4);
      return out;
    },
  },
  click: {
    lufs: -31,
    takes: 3,
    make: (sr, r) => {
      const out = buf(seconds(sr, 0.12));
      strike(out, sr, 0, vary(CLICK, r), 0.6);
      strike(out, sr, 0.032, vary(CLICK, r), 1);
      return out;
    },
  },
  /** The door of an old box. */
  creak: {
    lufs: -26,
    takes: 3,
    out: 0.08,
    make: (sr, r) => {
      const out = buf(seconds(sr, 1.2)),
        n = seconds(sr, 0.95),
        x = buf(n);
      // Stick and slip: a row of little knocks that gets slower.
      let at = sr * 0.012;
      while (at < n - sr * 0.006) {
        const k = at / n;
        x[Math.floor(at)] = range(r, 0.5, 1);
        at += sr / (range(r, 0.92, 1.08) * (210 - 120 * Math.sin(Math.PI * k)));
      }
      const y = new Float32Array(x) as Buf;
      band(x, sr, range(r, 850, 1050), 9);
      band(y, sr, range(r, 2100, 2500), 11);
      mix(x, y, 0, 0.8);
      shape(x, hump(n, 0.7));
      mix(out, x, 0, 6);
      strike(out, sr, 0.97, vary(SHEET, r), 0.7, 0.002);
      return blur(out, sr, 0.6, 0.12, 0.5);
    },
  },
  /** A lever that nobody moved for ten years; goes on while one pulls. */
  strain: {
    lufs: -30,
    takes: 1,
    loop: true,
    make: (sr, r) => {
      const n = seconds(sr, 6.3),
        x = buf(n);
      let at = sr * 0.012;
      while (at < n - sr * 0.006) {
        x[Math.floor(at)] = range(r, 0.3, 1);
        at +=
          sr / (range(r, 0.8, 1.2) * (52 + 26 * Math.sin((TAU * 3 * at) / n)));
      }
      const y = new Float32Array(x) as Buf;
      band(x, sr, 410, 6, true);
      band(y, sr, 1240, 8, true);
      mix(x, y, 0, 0.6);
      return scale(x, 5);
    },
  },
  /** It is over: iron on iron. */
  clunk: {
    lufs: -17,
    takes: 3,
    out: 0.1,
    make: (sr, r) => {
      const out = buf(seconds(sr, 1.2));
      strike(out, sr, 0, vary(IRON, r), 2, 0.0022);
      strike(out, sr, 0.006, vary(SHEET, r), 1.2, 0.001);
      burst(out, sr, r, 0, 0.08, 'low', 240, 0.8, 1.6, 0.002);
      strike(out, sr, 0.055, vary(SHEET, r), 0.4, 0.0008);
      return softClip(blur(out, sr, 0.8, 0.16, 0.5));
    },
  },
  /** Wrong cable: a fat spark that says no. */
  zap: {
    lufs: -20,
    takes: 4,
    make: (sr, r) => {
      const out = buf(seconds(sr, 0.5));
      const n = seconds(sr, 0.3),
        x = white(n, r);
      for (let i = 0; i < n; i += 1) {
        const p = (i * 100) / sr;
        x[i] = x[i]! * (p - Math.floor(p) < 0.4 ? 1 : 0.08);
      }
      high(x, sr, 1500);
      shape(x, attackDecay(sr, 0.001, 0.32));
      mix(out, x, 0, 0.9);
      burst(out, sr, r, 0, 0.012, 'high', 2500, 0.7, 2.4, 0.0003);
      grains(out, sr, r, 0.05, 0.42, (t) => 260 - t * 520, {
        f: [3000, 8000],
        length: [0.001, 0.003],
        gain: 0.6,
      });
      return softClip(out);
    },
  },
  /** A cable is taken: rubber in the hand. */
  wire: {
    lufs: -33,
    takes: 4,
    make: (sr, r) => {
      const out = buf(seconds(sr, 0.25));
      grains(out, sr, r, 0, 0.16, () => 420, {
        f: [600, 2600],
        length: [0.002, 0.008],
        q: 2,
        gain: 0.4,
      });
      return out;
    },
  },
  /** Copper slides into its clamp, the screw bites. */
  plug: {
    lufs: -25,
    takes: 4,
    make: (sr, r) => {
      const out = buf(seconds(sr, 0.42));
      burst(out, sr, r, 0, 0.05, 'band', 2700, 1.2, 0.5, 0.015);
      strike(out, sr, 0.055, vary(CLICK, r), 1.2);
      strike(out, sr, 0.057, vary(SHEET, r), 0.3, 0.0008);
      grains(out, sr, r, 0.12, 0.3, () => 260, {
        f: [1700, 3900],
        length: [0.002, 0.005],
        q: 5,
        gain: 0.45,
      });
      return out;
    },
  },
  /** A porcelain fuse out of its holder, or in again. */
  fuse: {
    lufs: -26,
    takes: 4,
    make: (sr, r) => {
      const out = buf(seconds(sr, 0.3));
      const pot: readonly Mode[] = [
        [1180, 1, 0.06],
        [2660, 0.8, 0.05],
        [4300, 0.5, 0.03],
      ];
      grains(out, sr, r, 0, 0.09, () => 300, {
        f: [1300, 3800],
        length: [0.002, 0.005],
        q: 3,
        gain: 0.4,
      });
      strike(out, sr, 0.095, vary(pot, r), 1);
      strike(out, sr, 0.1, vary(CLICK, r), 0.5);
      return out;
    },
  },
  /** A tin bin falls over behind a hedge. */
  bin: {
    lufs: -21,
    takes: 3,
    out: 0.15,
    make: (sr, r) => {
      const out = buf(seconds(sr, 2.1));
      let t = 0,
        g = 1.4;
      for (let i = 0; i < 9; i += 1) {
        strike(out, sr, t, vary(SHEET, r, 0.1), g, 0.0012);
        burst(out, sr, r, t, 0.05, 'band', 1700, 0.7, 0.3 * g, 0.001);
        t += range(r, 0.09, 0.24) * (1 - i * 0.05);
        g *= 0.78;
      }
      return blur(out, sr, 0.9, 0.2, 0.5);
    },
  },
  /** The cat is not amused. */
  yowl: {
    lufs: -19,
    takes: 4,
    out: 0.08,
    make: (sr, r) => {
      const out = buf(seconds(sr, 1.15)),
        base = range(r, 560, 680);
      voice(out, sr, r, {
        t: 0,
        long: 0.34,
        pitch: [base, base * 1.7],
        vowel: [600, 2300, 3400],
        to: [1050, 1900, 3600],
        gain: 1,
        air: 0.35,
        puff: 0.004,
        rough: 0.5,
      });
      voice(out, sr, r, {
        t: 0.3,
        long: 0.42,
        pitch: [base * 1.7, base * 0.9],
        vowel: [1050, 1900, 3600],
        to: [480, 1100, 3000],
        gain: 1.1,
        air: 0.35,
        puff: 0.002,
        rough: 0.6,
      });
      // And a hiss.
      const n = seconds(sr, 0.42),
        x = high(white(n, r), sr, 3200);
      mix(out, shape(x, hump(n, 0.7)), seconds(sr, 0.68), 0.4);
      return blur(out, sr, 0.5, 0.12, 0.4);
    },
  },
  /** Four quick paws. */
  paws: {
    lufs: -32,
    takes: 4,
    make: (sr, r) => {
      const out = buf(seconds(sr, 0.5));
      for (let i = 0; i < 6; i += 1)
        burst(
          out,
          sr,
          r,
          i * 0.068 + range(r, 0, 0.015),
          0.03,
          'band',
          range(r, 500, 900),
          1,
          1,
          0.002,
        );
      return out;
    },
  },
  'boo-man': {
    lufs: -16,
    takes: 3,
    out: 0.05,
    make: (sr, r) => boo(sr, r, range(r, 175, 205)),
  },
  'boo-woman': {
    lufs: -16,
    takes: 3,
    out: 0.05,
    make: (sr, r) => boo(sr, r, range(r, 290, 335)),
  },
  'laugh-man': {
    lufs: -21,
    takes: 5,
    out: 0.08,
    make: (sr, r) => laugh(sr, r, range(r, 118, 160)),
  },
  'laugh-woman': {
    lufs: -21,
    takes: 5,
    out: 0.08,
    make: (sr, r) => laugh(sr, r, range(r, 215, 280)),
  },
  /** Your own breath when something jumps out. */
  'gasp-man': {
    lufs: -22,
    takes: 3,
    make: (sr, r) => {
      const out = buf(seconds(sr, 0.7));
      voice(out, sr, r, {
        t: 0,
        long: 0.5,
        pitch: [190, 265],
        vowel: HE,
        to: AH,
        gain: 1,
        air: 1,
        puff: 0.14,
      });
      return out;
    },
  },
  'gasp-woman': {
    lufs: -22,
    takes: 3,
    make: (sr, r) => {
      const out = buf(seconds(sr, 0.7));
      voice(out, sr, r, {
        t: 0,
        long: 0.5,
        pitch: [320, 455],
        vowel: EE,
        to: AH,
        gain: 1,
        air: 1,
        puff: 0.12,
      });
      return out;
    },
  },
  /** A blow of air and a deep thud: the moment of a fright, no tune. */
  fright: {
    lufs: -15,
    takes: 3,
    out: 0.2,
    make: (sr, r) => {
      const out = buf(seconds(sr, 1.5));
      burst(out, sr, r, 0, 0.5, 'low', 130, 0.9, 3, 0.002);
      burst(out, sr, r, 0, 0.12, 'band', 900, 0.5, 1, 0.001);
      strike(out, sr, 0.004, vary(WOOD, r), 0.9, 0.002);
      const n = seconds(sr, 0.5),
        x = buf(n);
      for (let i = 0; i < n; i += 1) {
        const t = i / sr;
        x[i] = Math.sin(TAU * (74 * t - 38 * t * t)) * Math.exp(-t * 9);
      }
      mix(out, x, 0, 1.3);
      return softClip(blur(out, sr, 1.2, 0.2, 0.55));
    },
  },
  /** Life-size cardboard falls flat on its face. */
  flop: {
    lufs: -20,
    takes: 3,
    out: 0.06,
    make: (sr, r) => {
      const out = buf(seconds(sr, 0.9));
      const n = seconds(sr, 0.34),
        x = sweep(pink(n, r), sr, 'band', (i) => 300 + (900 * i) / n, 0.8);
      mix(
        out,
        shape(x, (i) => (i / n) ** 2.5),
        0,
        1.2,
      );
      strike(out, sr, 0.34, vary(CARD, r), 1.8, 0.004);
      burst(out, sr, r, 0.34, 0.14, 'low', 900, 0.7, 1.6, 0.002);
      strike(out, sr, 0.45, vary(CARD, r), 0.5, 0.004);
      return out;
    },
  },
  /** A stick, and a wet head of strings right after it. */
  mop: {
    lufs: -19,
    takes: 3,
    out: 0.05,
    make: (sr, r) => {
      const out = buf(seconds(sr, 1.1));
      burst(out, sr, r, 0, 0.16, 'low', 700, 0.7, 1.7, 0.004);
      grains(out, sr, r, 0.02, 0.3, (t) => 180 - t * 300, {
        f: [500, 1900],
        length: [0.006, 0.02],
        q: 3,
        gain: 0.5,
      });
      let t = 0.32,
        g = 1.3;
      for (let i = 0; i < 6; i += 1) {
        strike(out, sr, t, vary(WOOD, r), g, 0.0012);
        t += range(r, 0.06, 0.15) * (1 - i * 0.09);
        g *= 0.66;
      }
      return out;
    },
  },
  /** The cord comes out of the housing, and the wheel turns the engine over. */
  pull: {
    lufs: -22,
    takes: 4,
    out: 0.05,
    make: (sr, r) => {
      const out = buf(seconds(sr, 0.8)),
        n = seconds(sr, 0.42);
      const x = sweep(
        pink(n, r),
        sr,
        'band',
        (i) => 500 + 1900 * Math.sin((Math.PI * 0.6 * i) / n),
        1.4,
      );
      mix(out, shape(x, hump(n, 0.6)), 0, 1.1);
      for (let i = 0; i < 7; i += 1)
        strike(out, sr, 0.03 + i * 0.052, vary(CLICK, r), 0.5, 0.0006);
      for (let i = 0; i < 3; i += 1)
        burst(out, sr, r, 0.1 + i * 0.13, 0.1, 'low', 320, 0.8, 0.9, 0.012);
      return out;
    },
  },
  /** And back in by itself. */
  rewind: {
    lufs: -29,
    takes: 3,
    out: 0.03,
    make: (sr, r) => {
      const out = buf(seconds(sr, 0.5));
      grains(out, sr, r, 0, 0.36, (t) => 160 - t * 200, {
        f: [1300, 3600],
        length: [0.002, 0.005],
        q: 4,
        gain: 0.5,
      });
      strike(out, sr, 0.39, vary(CLICK, r), 0.9);
      return out;
    },
  },
  /** "Khh … khh … puff." */
  cough: {
    lufs: -20,
    takes: 3,
    out: 0.1,
    make: (sr, r) => {
      const out = buf(seconds(sr, 1.2));
      let t = 0.02;
      for (let i = 0; i < 5; i += 1) {
        fire(out, sr, r, t, 1.1 - i * 0.16);
        t += 0.085 + i * 0.045;
      }
      burst(out, sr, r, t, 0.4, 'low', 700, 0.6, 0.5, 0.05);
      return softClip(blur(out, sr, 0.5, 0.12, 0.5));
    },
  },
  /** It runs; `rate` is its speed. */
  generator: {
    lufs: -25,
    takes: 1,
    loop: true,
    half: true,
    make: (sr, r) => {
      const long = 6,
        n = seconds(sr, long),
        out = buf(n),
        beats = 150;
      for (let i = 0; i < beats; i += 1)
        fire(
          out,
          sr,
          r,
          ((i + range(r, -0.03, 0.03)) / beats) * long,
          range(r, 0.8, 1.05),
          true,
        );
      for (let i = 0; i < beats; i += 1)
        strike(
          out,
          sr,
          ((i + 0.4) / beats) * long,
          vary(SHEET, r),
          0.07,
          0.0006,
          true,
        );
      mix(out, band(pink(n, r, true), sr, 1900, 0.6, true), 0, 0.16);
      return softClip(out, 0.8);
    },
  },
  /** Shoes on paving, somebody else's. */
  steps: {
    lufs: -28,
    takes: 5,
    make: (sr, r) => {
      const out = buf(seconds(sr, 0.35));
      burst(out, sr, r, 0, 0.05, 'low', 380, 0.8, 1.3, 0.002);
      grains(out, sr, r, 0.004, 0.13, (t) => 420 - t * 2400, {
        f: [1200, 4200],
        length: [0.002, 0.007],
        gain: 0.34,
      });
      burst(out, sr, r, 0.11, 0.05, 'band', 900, 0.8, 0.35, 0.006);
      return blur(out, sr, 0.5, 0.12, 0.5);
    },
  },
  /** Many keys on one ring. */
  keys: {
    lufs: -31,
    takes: 4,
    make: (sr, r) => {
      const out = buf(seconds(sr, 0.5));
      for (let i = 0; i < 9; i += 1)
        strike(
          out,
          sr,
          range(r, 0, 0.32),
          vary(
            [
              [3300, 1, 0.09],
              [5100, 0.8, 0.07],
              [7400, 0.5, 0.05],
            ],
            r,
            0.14,
          ),
          range(r, 0.3, 1),
          0.0004,
        );
      return out;
    },
  },
  /** An owl that has seen everything. */
  owl: {
    lufs: -28,
    takes: 2,
    out: 0.2,
    make: (sr, r) => {
      const out = buf(seconds(sr, 2.4)),
        f = range(r, 330, 370);
      for (const [t, long, g] of [
        [0, 0.28, 0.7],
        [0.5, 0.13, 0.5],
        [0.72, 0.62, 1],
      ] as const) {
        const n = seconds(sr, long),
          x = buf(n);
        let p = 0;
        for (let i = 0; i < n; i += 1) {
          const k = i / n;
          p += (f * (1 + 0.05 * Math.sin(Math.PI * k))) / sr;
          x[i] =
            (Math.sin(TAU * p) + 0.08 * Math.sin(TAU * 2 * p)) *
            Math.sin(Math.PI * k) ** 0.8;
        }
        mix(out, x, t * sr, g);
      }
      return blur(out, sr, 1.4, 0.3, 0.5);
    },
  },
} satisfies Recipes;
