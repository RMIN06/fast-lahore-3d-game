import {
  attackDecay,
  band,
  buf,
  burst,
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

// An old motorbike from half a metre away: what hands do to it, and what it
// answers. Everything is computed: struck metal, air, drops and firings.

const STEEL: readonly Mode[] = [
  [1240, 0.8, 0.09],
  [2310, 0.7, 0.07],
  [3870, 0.5, 0.05],
  [5400, 0.35, 0.035],
];
const CAST: readonly Mode[] = [
  [420, 1, 0.07],
  [910, 0.7, 0.06],
  [1730, 0.45, 0.04],
  [2900, 0.25, 0.03],
];
/** A tank with nothing in it sings, a full one only knocks. */
const HOLLOW: readonly Mode[] = [
  [168, 1, 0.42],
  [297, 0.8, 0.36],
  [455, 0.5, 0.28],
  [760, 0.35, 0.2],
  [1320, 0.2, 0.12],
];
const FULL: readonly Mode[] = [
  [120, 1, 0.09],
  [236, 0.5, 0.07],
  [610, 0.2, 0.04],
];

/** One firing of a small cylinder at the end of a thin pipe. */
function fire(
  out: Buf,
  sr: number,
  r: Rng,
  at: number,
  g: number,
  wrap: boolean,
) {
  const n = seconds(sr, 0.085);
  const x = buf(n);
  const f = range(r, 88, 97);
  for (let i = 0; i < n; i += 1) {
    const t = i / sr;
    x[i] =
      Math.sin(TAU * f * t * (1 - 1.6 * t)) * Math.exp(-t * 46) +
      0.55 * Math.sin(TAU * f * 2.35 * t) * Math.exp(-t * 70);
  }
  const puff = band(white(n, r), sr, range(r, 520, 700), 0.8);
  shape(puff, attackDecay(sr, 0.002, 0.05));
  mix(x, puff, 0, 1.5);
  shape(
    x,
    (i) => Math.min(1, i / (sr * 0.0012)) * Math.min(1, (n - i) / (n * 0.15)),
  );
  mix(out, x, at * sr, g, wrap);
}

function taps(
  sr: number,
  r: Rng,
  long: number,
  hits: readonly (readonly [number, readonly Mode[], number])[],
  contact = 0.0007,
) {
  const out = buf(seconds(sr, long));
  for (const [at, modes, g] of hits)
    strike(out, sr, at, vary(modes, r), g, contact);
  return out;
}

export default {
  /** One cylinder, running: `rate` is its speed. 11 firings a second. */
  engine: {
    lufs: -26,
    takes: 1,
    loop: true,
    half: true,
    make: (sr, r) => {
      const n = seconds(sr, 6),
        out = buf(n),
        beats = 66;
      for (let i = 0; i < beats; i += 1)
        fire(
          out,
          sr,
          r,
          ((i + range(r, -0.035, 0.035)) / beats) * 6,
          range(r, 0.8, 1.05) * (i % 11 === 7 ? 0.72 : 1),
          true,
        );
      // Valves tick twice for each firing, the chain purrs.
      for (let i = 0; i < beats * 2; i += 1)
        strike(
          out,
          sr,
          ((i + 0.37 + range(r, -0.04, 0.04)) / (beats * 2)) * 6,
          vary(STEEL, r),
          0.055,
          0.0005,
          true,
        );
      const purr = band(pink(n, r, true), sr, 1500, 0.7, true);
      mix(out, scale(purr, 0.12));
      return softClip(out, 0.8);
    },
  },
  /** It fires back through the exhaust. */
  bang: {
    lufs: -19,
    takes: 3,
    out: 0.1,
    make: (sr, r) => {
      const out = buf(seconds(sr, 0.9));
      burst(out, sr, r, 0, 0.05, 'low', 2600, 0.8, 2.4, 0.0008);
      burst(out, sr, r, 0.004, 0.32, 'low', 300, 0.9, 2.2, 0.003);
      burst(out, sr, r, 0.03, 0.7, 'band', 620, 0.6, 0.3, 0.02);
      strike(out, sr, 0.002, vary(HOLLOW, r), 0.6, 0.002);
      return softClip(out);
    },
  },
  /** The horn of an old bike: thin, sour, and it does not stop. */
  horn: {
    lufs: -23,
    takes: 1,
    loop: true,
    make: (sr, r) => {
      const n = seconds(sr, 5.4),
        out = buf(n);
      for (let k = 1; k <= 14; k += 1) {
        const spin = spinner(Math.round(396 * k * 5.4), n, r() * TAU),
          g = (k === 3 || k === 6 ? 1 : 0.42) / k ** 0.75;
        for (let i = 0; i < n; i += 1) out[i] = out[i]! + spin() * g;
      }
      // The plate rattles at its rim.
      const flutter = spinner(Math.round(33 * 5.4), n, 0);
      for (let i = 0; i < n; i += 1) out[i] = out[i]! * (1 + 0.14 * flutter());
      return high(out, sr, 340, 0.7, true);
    },
  },
  /** A flat hand hits it. */
  bonk: {
    lufs: -23,
    takes: 3,
    make: (sr, r) => {
      const out = taps(
        sr,
        r,
        0.5,
        [
          [0, HOLLOW, 1],
          [0.006, CAST, 0.5],
        ],
        0.003,
      );
      burst(out, sr, r, 0, 0.05, 'band', 900, 0.7, 0.5, 0.001);
      return out;
    },
  },
  /** Knuckles on a tank: nothing in it. */
  hollow: {
    lufs: -26,
    takes: 3,
    make: (sr, r) =>
      taps(
        sr,
        r,
        0.75,
        [
          [0, HOLLOW, 1],
          [range(r, 0.19, 0.22), HOLLOW, 0.85],
        ],
        0.002,
      ),
  },
  /** The same with petrol behind it. */
  full: {
    lufs: -29,
    takes: 3,
    make: (sr, r) =>
      taps(
        sr,
        r,
        0.5,
        [
          [0, FULL, 1],
          [range(r, 0.19, 0.22), FULL, 0.85],
        ],
        0.003,
      ),
  },
  /** Air through dirt: an old man on the stairs. */
  wheeze: {
    lufs: -30,
    takes: 3,
    out: 0.05,
    make: (sr, r) => {
      const n = seconds(sr, 1.5),
        x = pink(n, r),
        f = range(r, 900, 1150);
      sweep(
        x,
        sr,
        'band',
        (i) => f * (1 + 0.5 * Math.sin((Math.PI * i) / n)),
        7,
      );
      shape(
        x,
        (i) =>
          Math.sin((Math.PI * i) / n) ** 1.6 *
          (0.72 + 0.28 * Math.sin((TAU * i * 23) / sr)),
      );
      return x;
    },
  },
  /** A drop falls into its puddle. */
  drip: {
    lufs: -31,
    takes: 5,
    make: (sr, r) => {
      const n = seconds(sr, 0.22),
        out = buf(n),
        f = range(r, 820, 1350);
      let p = 0;
      for (let i = 0; i < n; i += 1) {
        const t = i / sr;
        p += (f * (1 + 2.4 * Math.max(0, t - 0.012))) / sr;
        out[i] = Math.sin(TAU * p) * Math.exp(-t * 52) * Math.min(1, t / 0.004);
      }
      burst(out, sr, r, 0, 0.012, 'high', 3000, 0.7, 0.16);
      return out;
    },
  },
  /** Oil or petrol, right in the face. */
  splat: {
    lufs: -22,
    takes: 3,
    out: 0.05,
    make: (sr, r) => {
      const out = buf(seconds(sr, 0.7));
      const jet = sweep(
        white(seconds(sr, 0.2), r),
        sr,
        'band',
        (i) => 2600 - i * 0.24,
        1.1,
      );
      mix(out, shape(jet, hump(jet.length, 1.4)), 0, 0.55);
      burst(out, sr, r, 0.13, 0.09, 'low', 900, 0.8, 1.6, 0.002);
      burst(out, sr, r, 0.135, 0.16, 'band', 1700, 0.7, 0.8, 0.004);
      grains(out, sr, r, 0.16, 0.6, (t) => 130 - t * 180, {
        f: [500, 2400],
        length: [0.006, 0.02],
        q: 3,
        gain: 0.5,
      });
      return out;
    },
  },
  /** A cotton cloth over glass, once across. */
  wipe: {
    lufs: -30,
    takes: 4,
    out: 0.04,
    make: (sr, r) => {
      const n = seconds(sr, range(r, 0.34, 0.42));
      const x = sweep(
        pink(n, r),
        sr,
        'band',
        (i) => 1300 + 1500 * Math.sin((Math.PI * i) / n),
        0.8,
      );
      return shape(x, hump(n, 1.1));
    },
  },
  /** The rubber cap comes off. */
  pop: {
    lufs: -26,
    takes: 3,
    make: (sr, r) => {
      const out = buf(seconds(sr, 0.3));
      grains(out, sr, r, 0, 0.07, () => 260, {
        f: [700, 2200],
        length: [0.003, 0.009],
        q: 3,
        gain: 0.35,
      });
      const n = seconds(sr, 0.07),
        x = buf(n);
      for (let i = 0; i < n; i += 1) {
        const t = i / sr;
        x[i] =
          Math.sin(TAU * (330 * t + 1900 * t * t)) *
          Math.exp(-t * 62) *
          Math.min(1, t / 0.0015);
      }
      mix(out, x, seconds(sr, 0.075), 1.1);
      return out;
    },
  },
  /** And on again, until it clicks. */
  snap: {
    lufs: -26,
    takes: 3,
    make: (sr, r) => {
      const out = taps(sr, r, 0.25, [
        [0.05, STEEL, 0.8],
        [0.052, CAST, 0.7],
      ]);
      burst(out, sr, r, 0, 0.05, 'band', 1100, 1, 0.4, 0.02);
      burst(out, sr, r, 0.05, 0.03, 'band', 2400, 1, 0.7);
      return out;
    },
  },
  /** One pull at the plug spanner: thread, thread, and back over the clicks. */
  ratchet: {
    lufs: -28,
    takes: 4,
    make: (sr, r) => {
      const out = buf(seconds(sr, 0.5));
      grains(out, sr, r, 0, 0.17, (t) => 240 - 600 * t, {
        f: [1500, 4200],
        length: [0.002, 0.006],
        q: 5,
        gain: 0.32,
      });
      for (let i = 0; i < 6; i += 1)
        strike(
          out,
          sr,
          0.22 + i * 0.034 + range(r, -0.003, 0.003),
          vary(STEEL, r),
          0.65 - i * 0.05,
          0.0004,
        );
      return out;
    },
  },
  /** Bristles over a plug, there and back. */
  scrub: {
    lufs: -29,
    takes: 5,
    out: 0.02,
    make: (sr, r) => {
      const out = buf(seconds(sr, 0.26));
      for (const at of [0, 0.125])
        grains(out, sr, r, at, at + 0.115, () => 1500, {
          f: [2300, 7000],
          length: [0.001, 0.004],
          q: 2,
          gain: 0.3,
        });
      return shape(
        out,
        (i) => Math.abs(Math.sin((TAU * i) / (sr * 0.25))) ** 0.6,
      );
    },
  },
  /** The filter is knocked out on the palm: dull, and dust falls. */
  knock: {
    lufs: -26,
    takes: 4,
    out: 0.04,
    make: (sr, r) => {
      const out = taps(sr, r, 0.42, [[0, FULL, 1.2]], 0.005);
      burst(out, sr, r, 0, 0.06, 'low', 700, 0.8, 0.9, 0.003);
      grains(out, sr, r, 0.03, 0.36, (t) => 420 - t * 900, {
        f: [2500, 6500],
        length: [0.002, 0.006],
        gain: 0.13,
      });
      return out;
    },
  },
  /** A clip of the side cover lets go or bites. */
  clip: {
    lufs: -27,
    takes: 4,
    make: (sr, r) => {
      const out = taps(
        sr,
        r,
        0.3,
        [
          [
            0.004,
            [
              [310, 1, 0.09],
              [690, 0.8, 0.07],
              [1450, 0.5, 0.05],
            ],
            1,
          ],
        ],
        0.001,
      );
      burst(out, sr, r, 0, 0.02, 'band', 2600, 1.2, 0.7);
      return out;
    },
  },
  /** Ignition: a dry click with a spring behind it. */
  key: {
    lufs: -30,
    takes: 3,
    make: (sr, r) =>
      taps(
        sr,
        r,
        0.3,
        [
          [0, STEEL, 0.45],
          [range(r, 0.055, 0.07), STEEL, 1],
          [0.075, CAST, 0.4],
        ],
        0.0004,
      ),
  },
  /** The stiff lever of the fuel tap. */
  tap: {
    lufs: -30,
    takes: 3,
    make: (sr, r) => {
      const n = seconds(sr, 0.17);
      const out = buf(seconds(sr, 0.34));
      const x = sweep(white(n, r), sr, 'band', (i) => 1500 + 900 * (i / n), 14);
      mix(out, shape(x, hump(n, 0.8)), 0, 0.9);
      strike(out, sr, 0.17, vary(STEEL, r), 0.8, 0.0005);
      return out;
    },
  },
  /** The cap of the tank: a quarter turn, then off. */
  lid: {
    lufs: -28,
    takes: 3,
    make: (sr, r) => {
      const out = buf(seconds(sr, 0.55));
      grains(out, sr, r, 0, 0.2, () => 520, {
        f: [1300, 3600],
        length: [0.002, 0.008],
        q: 4,
        gain: 0.3,
      });
      strike(out, sr, 0.22, vary(HOLLOW, r), 0.4, 0.001);
      strike(out, sr, 0.22, vary(STEEL, r), 0.9, 0.0006);
      return out;
    },
  },
  /** Petrol out of a bottle: glug, glug. */
  pour: {
    lufs: -29,
    takes: 1,
    loop: true,
    half: true,
    make: (sr, r) => {
      const n = seconds(sr, 5.4),
        out = buf(n);
      const run = band(pink(n, r, true), sr, 1100, 0.6, true);
      mix(out, scale(run, 0.4));
      const gulps = 24;
      for (let g = 0; g < gulps; g += 1) {
        const m = seconds(sr, 0.13),
          x = buf(m),
          f = range(r, 210, 330);
        let p = 0;
        for (let i = 0; i < m; i += 1) {
          p += (f * (1 + 0.9 * (i / m))) / sr;
          x[i] = Math.sin(TAU * p) * Math.sin((Math.PI * i) / m) ** 1.3;
        }
        mix(
          out,
          x,
          ((g + range(r, -0.2, 0.2) + 0.5) / gulps) * n,
          range(r, 0.5, 1),
          true,
        );
      }
      return out;
    },
  },
  /** The clutch bites: a jerk through the whole bike and a chirp of the tyre. */
  clutch: {
    lufs: -23,
    takes: 3,
    out: 0.05,
    make: (sr, r) => {
      const out = taps(
        sr,
        r,
        0.6,
        [
          [0, CAST, 1.2],
          [0.02, FULL, 1.4],
          [0.05, STEEL, 0.4],
        ],
        0.002,
      );
      const n = seconds(sr, 0.24);
      const x = sweep(white(n, r), sr, 'band', (i) => 1250 - 380 * (i / n), 18);
      mix(out, shape(x, hump(n, 0.9)), seconds(sr, 0.03), 0.8);
      return out;
    },
  },
  /** A hand takes hold. */
  grab: {
    lufs: -34,
    takes: 5,
    make: (sr, r) => {
      const out = buf(seconds(sr, 0.16));
      burst(out, sr, r, 0, 0.05, 'low', range(r, 500, 800), 0.8, 1, 0.004);
      burst(out, sr, r, 0.004, 0.09, 'band', 1900, 0.7, 0.16, 0.01);
      return out;
    },
  },
  /** A sandal comes down on the kick lever. */
  stamp: {
    lufs: -25,
    takes: 4,
    make: (sr, r) => {
      const out = taps(
        sr,
        r,
        0.45,
        [
          [0.012, CAST, 0.9],
          [0.19, CAST, 0.7],
        ],
        0.003,
      );
      burst(out, sr, r, 0, 0.06, 'low', 420, 0.8, 1.2, 0.004);
      grains(out, sr, r, 0.03, 0.2, () => 90, {
        f: [900, 2600],
        length: [0.004, 0.01],
        q: 4,
        gain: 0.5,
      });
      return out;
    },
  },
  /** Wind and small stones at twenty kilometres an hour. */
  ride: {
    lufs: -30,
    takes: 1,
    loop: true,
    half: true,
    make: (sr, r) => {
      const n = seconds(sr, 6);
      const out = low(pink(n, r, true), sr, 900, 0.6, true);
      grains(
        out,
        sr,
        r,
        0,
        6,
        () => 46,
        { f: [700, 3000], length: [0.004, 0.012], gain: 0.22 },
        true,
      );
      return out;
    },
  },
} satisfies Recipes;
