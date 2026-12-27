import {
  attackDecay,
  band,
  blur,
  buf,
  burst,
  drift,
  grains,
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
import type { Buf, Rng } from '../../world/audio-dsp';
import { rustle } from '../../world/audio-synth-places';
import type { Recipes } from '../recipe';

// Project demo: plugs, screws and tape on the table, heels in the hall, and
// three machines that work or do not. All computed, own work, only noises.

const LOOP = 6;

const knock = (
  sr: number,
  r: Rng,
  list: [number, number, number][],
  contact: number,
  long = 0.4,
): Buf => {
  const out = buf(seconds(sr, long));
  strike(out, sr, 0.003, vary(list, r), 1, contact);
  return out;
};
/** Electric motor: a buzzing tone with its brushes, whole turns in the loop. */
const motor = (sr: number, r: Rng, f: number, rough: number): Buf => {
  const n = seconds(sr, LOOP);
  const turns = Math.round(f * LOOP);
  const out = buf(n);
  const wob = drift(n, sr, 3, r);
  for (let i = 0; i < n; i += 1) {
    const p = (turns * i * TAU) / n + wob[i]! * 0.6;
    out[i] =
      0.5 * Math.sin(p) +
      0.32 * Math.sin(p * 2 + 0.4) +
      0.24 * Math.sin(p * 5 + 1.1) +
      0.14 * Math.sin(p * 11);
  }
  mix(out, band(pink(n, r, true), sr, f * 9, 1.1, true), 0, rough);
  return softClip(out, 1.4);
};

export default {
  // ---------------------------------------------------------- hands and tools
  /** A plug goes in: plastic slides, then it sits. */
  plug: {
    lufs: -23,
    takes: 3,
    make: (sr, r) => {
      const out = buf(seconds(sr, 0.34));
      burst(out, sr, r, 0.004, 0.07, 'band', 2400, 1.2, 0.35, 0.02);
      return mix(
        out,
        knock(
          sr,
          r,
          [
            [range(r, 520, 600), 1, 0.06],
            [1900, 0.7, 0.03],
          ],
          0.0006,
          0.2,
        ),
        0.075 * sr,
      );
    },
  },
  /** The rocker of the extension board. */
  switch: {
    lufs: -22,
    takes: 3,
    make: (sr, r) => {
      const out = buf(seconds(sr, 0.2));
      mix(
        out,
        knock(
          sr,
          r,
          [
            [2700, 1, 0.02],
            [900, 0.8, 0.04],
          ],
          0.0003,
          0.1,
        ),
        0,
      );
      return mix(
        out,
        knock(
          sr,
          r,
          [
            [1900, 1, 0.03],
            [620, 0.9, 0.05],
          ],
          0.0004,
          0.12,
        ),
        0.028 * sr,
      );
    },
  },
  /** One tooth of a screw that bites. */
  ratchet: {
    lufs: -27,
    takes: 5,
    make: (sr, r) => {
      const out = buf(seconds(sr, 0.13));
      mix(
        out,
        knock(
          sr,
          r,
          [
            [range(r, 2900, 3400), 1, 0.018],
            [1250, 0.6, 0.03],
          ],
          0.0003,
          0.09,
        ),
        0,
      );
      return burst(
        out,
        sr,
        r,
        0.004,
        0.09,
        'band',
        range(r, 900, 1300),
        3,
        0.35,
        0.02,
      );
    },
  },
  /** The screw sits: a short groan of wood and metal. */
  tight: {
    lufs: -23,
    takes: 2,
    make: (sr, r) => {
      const n = seconds(sr, 0.4);
      const f = range(r, 170, 200);
      const x = buf(n);
      let p = 0;
      for (let i = 0; i < n; i += 1) {
        p += (f * (1 + (0.6 * i) / n)) / sr;
        x[i] = (p % 1) * 2 - 1;
      }
      const y = shape(band(x, sr, 1100, 3), hump(n, 0.7));
      return mix(
        y,
        knock(
          sr,
          r,
          [
            [800, 1, 0.05],
            [2100, 0.6, 0.03],
          ],
          0.0005,
          0.12,
        ),
        0.26 * sr,
        0.8,
      );
    },
  },
  /** Tape comes off the roll as long as one pulls. */
  tape: {
    lufs: -30,
    takes: 1,
    loop: true,
    make: (sr, r) => {
      const n = seconds(sr, LOOP);
      const out = buf(n);
      grains(out, sr, r, 0, LOOP - 0.02, () => 260, {
        f: [800, 2700],
        length: [0.002, 0.007],
        gain: 1,
      });
      mix(out, band(white(n, r), sr, 1900, 0.7, true), 0, 0.12);
      return out;
    },
  },
  /** Torn off. */
  tear: {
    lufs: -23,
    takes: 3,
    make: (sr, r) => {
      const n = seconds(sr, 0.22);
      const x = sweep(
        white(n, r),
        sr,
        'band',
        (i) => 1800 + 5200 * (i / n),
        0.9,
      );
      return shape(x, attackDecay(sr, 0.06, 0.05));
    },
  },
  /** Pressed in: rubber, and a pop at the end. */
  press: {
    lufs: -23,
    takes: 3,
    make: (sr, r) => {
      const n = seconds(sr, 0.42);
      const out = shape(
        band(pink(n, r), sr, range(r, 480, 640), 2.4),
        hump(n, 0.9),
      );
      return mix(
        out,
        knock(
          sr,
          r,
          [
            [range(r, 250, 300), 1, 0.07],
            [720, 0.5, 0.04],
          ],
          0.002,
          0.2,
        ),
        0.2 * sr,
        1.2,
      );
    },
  },
  /** A stiff tap or a wheel turns a little. */
  squeak: {
    lufs: -27,
    takes: 4,
    make: (sr, r) => {
      const n = seconds(sr, range(r, 0.12, 0.17));
      const f = range(r, 780, 1050);
      const x = buf(n);
      let p = 0;
      for (let i = 0; i < n; i += 1) {
        p += (f * (1 + 0.3 * Math.sin((2.4 * i) / n))) / sr;
        x[i] =
          Math.sin(p * TAU) +
          0.5 * Math.sin(p * 2 * TAU) +
          0.3 * Math.sin(p * 3 * TAU);
      }
      mix(x, band(white(n, r), sr, 2600, 1), 0, 0.5);
      return shape(x, hump(n, 1.1));
    },
  },
  /** Do not touch it while it is on. */
  spark: {
    lufs: -24,
    takes: 3,
    make: (sr, r) => {
      const out = buf(seconds(sr, 0.7));
      burst(out, sr, r, 0.002, 0.05, 'band', 1500, 0.6, 1.2, 0.001);
      grains(out, sr, r, 0.01, 0.5, (t) => 110 * Math.exp(-t * 6), {
        f: [1700, 4600],
        length: [0.0015, 0.005],
        gain: 1,
      });
      const n = seconds(sr, 0.32);
      const hum = buf(n);
      for (let i = 0; i < n; i += 1)
        hum[i] = Math.sign(Math.sin((TAU * 100 * i) / sr)) * 0.5;
      return mix(
        out,
        shape(low(hum, sr, 1400), attackDecay(sr, 0.004, 0.08)),
        0,
        0.8,
      );
    },
  },
  // ----------------------------------------------------------------- the hall
  /** A hard heel on a stone floor in a big hall. */
  heel: {
    lufs: -21,
    takes: 5,
    make: (sr, r) => {
      const out = buf(seconds(sr, 0.62));
      mix(
        out,
        knock(
          sr,
          r,
          [
            [range(r, 780, 920), 1, 0.035],
            [2300, 0.7, 0.02],
            [310, 0.6, 0.05],
          ],
          0.0004,
          0.12,
        ),
        0,
      );
      burst(out, sr, r, 0.05, 0.03, 'band', 1500, 1, 0.22, 0.004);
      return blur(out, sr, 0.75, 0.34, 0.5);
    },
  },
  /** A pencil makes a note about you. */
  scribble: {
    lufs: -27,
    takes: 3,
    make: (sr, r) => {
      const out = buf(seconds(sr, 0.95));
      let t = 0.01;
      while (t < 0.8) {
        const l = range(r, 0.05, 0.12);
        burst(
          out,
          sr,
          r,
          t,
          l,
          'band',
          range(r, 2600, 3900),
          1.3,
          range(r, 0.5, 1),
          l * 0.4,
        );
        t += l + range(r, 0.01, 0.05);
      }
      return out;
    },
  },
  // -------------------------------------------------------------- the machines
  motor: {
    lufs: -25,
    takes: 1,
    loop: true,
    make: (sr, r) => motor(sr, r, 74, 0.5),
  },
  /** Small wheels on a cardboard road. */
  wheels: {
    lufs: -26,
    takes: 1,
    loop: true,
    make: (sr, r) => {
      const n = seconds(sr, LOOP);
      const out = low(pink(n, r, true), sr, 700, 0.8, true);
      return mix(out, motor(sr, r, 168, 0.2), 0, 0.3);
    },
  },
  /** Tea that boils in a pot. */
  bubble: {
    lufs: -25,
    takes: 1,
    loop: true,
    make: (sr, r) => {
      const n = seconds(sr, LOOP);
      const out = buf(n);
      let t = 0;
      while (t < LOOP - 0.08) {
        const f = range(r, 240, 760),
          l = seconds(sr, range(r, 0.02, 0.05)),
          at = Math.floor(t * sr),
          g = range(r, 0.3, 1);
        let p = 0;
        for (let i = 0; i < l; i += 1) {
          p += (f * (1 + (0.9 * i) / l)) / sr;
          out[at + i]! += Math.sin(p * TAU) * g * Math.sin((Math.PI * i) / l);
        }
        t += range(r, 0.008, 0.04);
      }
      return mix(out, low(pink(n, r, true), sr, 420, 0.8, true), 0, 0.5);
    },
  },
  /** A thin stream falls into a glass. */
  pour: {
    lufs: -25,
    takes: 1,
    loop: true,
    make: (sr, r) => {
      const n = seconds(sr, LOOP);
      const out = band(white(n, r), sr, 1500, 0.8, true);
      const deep = drift(n, sr, 14, r);
      shape(out, (i) => 0.6 + deep[i]! * 0.8);
      return mix(out, band(pink(n, r, true), sr, 620, 2, true), 0, 0.8);
    },
  },
  /** Chai or water hits a person. */
  splash: {
    lufs: -22,
    takes: 4,
    make: (sr, r) => {
      const n = seconds(sr, 0.7);
      const x = sweep(
        white(n, r),
        sr,
        'low',
        (i) => 5200 * Math.exp((-3.4 * i) / n) + 500,
        0.8,
      );
      const out = shape(x, attackDecay(sr, 0.006, 0.12));
      grains(out, sr, r, 0.08, 0.6, (t) => 90 * (1 - t), {
        f: [700, 2600],
        length: [0.006, 0.02],
        gain: 0.5,
      });
      return out;
    },
  },
  /** A hose has jumped off and hisses. */
  hiss: {
    lufs: -29,
    takes: 1,
    loop: true,
    make: (sr, r) => {
      const n = seconds(sr, LOOP);
      const out = band(white(n, r), sr, 1100, 0.5, true);
      low(out, sr, 2400, 0.7, true);
      const w = drift(n, sr, 7, r);
      shape(out, (i) => 0.55 + w[i]!);
      return mix(out, band(pink(n, r, true), sr, 700, 1.4, true), 0, 0.6);
    },
  },
  pop: {
    lufs: -20,
    takes: 3,
    make: (sr, r) => {
      const n = seconds(sr, 0.16);
      const x = buf(n);
      let p = 0;
      const f = range(r, 260, 330);
      for (let i = 0; i < n; i += 1) {
        p += (f * (1 + (1.8 * i) / n)) / sr;
        x[i] = Math.sin(p * TAU);
      }
      shape(x, attackDecay(sr, 0.002, 0.03));
      return burst(x, sr, r, 0.001, 0.02, 'high', 1500, 0.7, 0.5, 0.0006);
    },
  },
  /** The horn of a very small bus. One tone, twice. */
  horn: {
    lufs: -20,
    takes: 2,
    make: (sr, r) => {
      const out = buf(seconds(sr, 0.62));
      const f = range(r, 505, 525);
      for (const at of [0.005, 0.24]) {
        const n = seconds(sr, at > 0.1 ? 0.32 : 0.15);
        const x = buf(n);
        for (let i = 0; i < n; i += 1) {
          const p = (f * i) / sr;
          x[i] = ((p % 1) * 2 - 1) * 0.6 + ((p * 1.012) % 1) * 0.6 - 0.3;
        }
        const m = n;
        shape(x, (i) => Math.min(1, i / (0.008 * sr), (m - i) / (0.03 * sr)));
        mix(out, band(x, sr, 1500, 0.9), at * sr);
      }
      return out;
    },
  },
  /** Doors of the bus. */
  pssh: {
    lufs: -24,
    takes: 2,
    make: (sr, r) => {
      const n = seconds(sr, 0.5);
      const x = sweep(
        white(n, r),
        sr,
        'band',
        (i) => 4200 - (2600 * i) / n,
        0.7,
      );
      return shape(x, attackDecay(sr, 0.02, 0.13));
    },
  },
  /** Plastic falls on stone, twice, and a wheel rolls away. */
  crash: {
    lufs: -18,
    takes: 3,
    make: (sr, r) => {
      const out = buf(seconds(sr, 1.3));
      for (const [at, g] of [
        [0.004, 1],
        [0.19, 0.5],
        [0.33, 0.28],
        [0.42, 0.16],
      ] as const) {
        const k = knock(
          sr,
          r,
          [
            [range(r, 380, 520), 1, 0.06],
            [1350, 0.8, 0.04],
            [2900, 0.5, 0.025],
          ],
          0.0008,
          0.24,
        );
        mix(out, k, at * sr, g);
        burst(out, sr, r, at, 0.05, 'band', 1900, 0.8, 0.5 * g, 0.001);
      }
      grains(out, sr, r, 0.45, 1.2, (t) => 34 * (1.2 - t), {
        f: [1700, 2600],
        length: [0.004, 0.009],
        gain: 0.2,
      });
      return out;
    },
  },
  /** Something grows much too fast: a stem that stretches. */
  grow: {
    lufs: -23,
    takes: 1,
    loop: true,
    make: (sr, r) => {
      const n = seconds(sr, LOOP);
      const out = buf(n);
      let t = 0.02;
      while (t < LOOP - 0.3) {
        const l = seconds(sr, range(r, 0.12, 0.26));
        const x = buf(l);
        const f = range(r, 90, 190);
        let p = 0;
        for (let i = 0; i < l; i += 1) {
          p += (f * (1 + (0.8 * i) / l)) / sr;
          x[i] = (p % 1) * 2 - 1;
        }
        mix(
          out,
          shape(band(x, sr, range(r, 600, 1300), 4), hump(l, 0.8)),
          t * sr,
          range(r, 0.4, 1),
        );
        t += range(r, 0.1, 0.24);
      }
      return mix(out, low(pink(n, r, true), sr, 500, 0.8, true), 0, 0.12);
    },
  },
  /** Leaves open. */
  leaf: {
    lufs: -25,
    takes: 3,
    make: (sr, r) => rustle(sr, r, range(r, 0.35, 0.5), [1600, 5200], 150),
  },
} satisfies Recipes;
