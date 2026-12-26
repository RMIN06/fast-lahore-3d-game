import {
  buf,
  burst,
  grains,
  hump,
  low,
  high,
  band,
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
import type { Recipes } from '../recipe';

/** Air that is pushed away: a deep tone that falls, and the noise around it. */
function push(
  sr: number,
  r: Rng,
  long: number,
  from: number,
  to: number,
  tone: number,
): Buf {
  const n = seconds(sr, long),
    x = buf(n);
  let phase = 0;
  for (let i = 0; i < n; i += 1) {
    const t = i / sr,
      f = to + (from - to) * Math.exp(-t * 5);
    phase += f / sr;
    x[i] = Math.sin(TAU * phase) * tone * Math.exp(-t * (3.2 / long));
  }
  const air = pink(n, r);
  sweep(air, sr, 'low', (i) => 60 + 1500 * Math.exp((-i / sr) * 4), 0.8);
  shape(air, (i) => Math.exp((-i / sr) * (4.6 / long)));
  return mix(x, air, 0, 1.6);
}

/** Bricks, slabs and grit coming down, denser at first. */
function fallen(sr: number, r: Rng, long: number, heavy: number): Buf {
  const out = buf(seconds(sr, long));
  grains(out, sr, r, 0, long, (t) => 190 * Math.exp((-t / long) * 3.2), {
    f: [500, 5200],
    length: [0.004, 0.03],
    q: 1.1,
    gain: 0.5,
  });
  const hits = Math.round(long * heavy);
  for (let i = 0; i < hits; i += 1) {
    const at = long * 0.9 * r() ** 1.7,
      big = r();
    strike(
      out,
      sr,
      at,
      vary(
        [
          [90 + 160 * big, 0.8, 0.16],
          [310 + 240 * big, 0.5, 0.09],
          [870, 0.3, 0.05],
          [1900, 0.16, 0.03],
        ],
        r,
        0.25,
      ),
      0.35 + 0.7 * big * big,
      0.0016,
    );
    burst(out, sr, r, at, 0.05 + 0.1 * big, 'band', 700 + 900 * r(), 0.7, 0.2);
  }
  return out;
}

const SIREN = 8,
  ALARM = 6.4;

export default {
  /** The box says that it is awake: a toy, not a machine. */
  beep: {
    lufs: -23,
    takes: 1,
    out: 0.02,
    make: (sr): Buf => {
      const x = buf(seconds(sr, 0.11));
      for (let i = 0; i < x.length; i += 1) {
        const t = (i / sr) * TAU * 1180;
        x[i] = Math.sin(t) + 0.3 * Math.sin(3 * t) + 0.12 * Math.sin(5 * t);
      }
      return shape(x, hump(x.length, 0.35));
    },
  },
  /** The box is put down on stone. */
  set: {
    lufs: -22,
    takes: 3,
    out: 0.05,
    make: (sr, r): Buf => {
      const out = buf(seconds(sr, 0.5));
      strike(
        out,
        sr,
        0.004,
        vary(
          [
            [118, 1, 0.12],
            [262, 0.7, 0.1],
            [640, 0.35, 0.08],
            [1480, 0.16, 0.05],
          ],
          r,
        ),
        1,
        0.003,
      );
      burst(out, sr, r, 0.004, 0.05, 'band', 900, 0.8, 0.25);
      strike(
        out,
        sr,
        range(r, 0.09, 0.13),
        [
          [240, 0.4, 0.07],
          [900, 0.2, 0.04],
        ],
        0.6,
        0.002,
      );
      return out;
    },
  },
  /** A lid snaps, the lamp comes on. */
  click: {
    lufs: -25,
    takes: 2,
    out: 0.03,
    make: (sr, r): Buf => {
      const out = buf(seconds(sr, 0.22));
      for (const at of [0.003, range(r, 0.05, 0.065)])
        strike(
          out,
          sr,
          at,
          vary(
            [
              [1750, 0.8, 0.03],
              [3600, 0.5, 0.02],
              [620, 0.6, 0.04],
            ],
            r,
          ),
          1,
          0.0006,
        );
      return out;
    },
  },
  /** The big red button. */
  press: {
    lufs: -17,
    takes: 1,
    out: 0.06,
    make: (sr, r): Buf => {
      const out = buf(seconds(sr, 0.8));
      strike(
        out,
        sr,
        0.004,
        [
          [96, 1.2, 0.2],
          [205, 0.8, 0.16],
          [520, 0.4, 0.1],
          [1300, 0.25, 0.05],
        ],
        1.2,
        0.004,
      );
      burst(out, sr, r, 0.004, 0.07, 'low', 1600, 0.7, 0.5);
      // The spring brings it back.
      strike(
        out,
        sr,
        0.27,
        [
          [330, 0.4, 0.12],
          [940, 0.3, 0.09],
          [2150, 0.15, 0.06],
        ],
        0.7,
        0.001,
      );
      return out;
    },
  },
  /** One corner of the block. */
  crack: {
    lufs: -11,
    takes: 4,
    out: 0.4,
    make: (sr, r): Buf => {
      const out = buf(seconds(sr, 3.4));
      burst(out, sr, r, 0.002, 0.1, 'high', 900, 0.7, 2.2, 0.0006);
      burst(out, sr, r, 0.002, 0.5, 'low', 2400, 0.7, 1.6, 0.001);
      mix(out, push(sr, r, 2.4, range(r, 95, 120), 34, 1.5), 0, 1.2);
      // It comes back from the other blocks.
      for (const [at, g] of [
        [0.31, 0.32],
        [0.62, 0.2],
        [1.05, 0.12],
      ] as const)
        burst(
          out,
          sr,
          r,
          at * range(r, 0.9, 1.1),
          0.7,
          'band',
          420,
          0.5,
          g,
          0.02,
        );
      mix(out, fallen(sr, r, 2.4, 9), seconds(sr, 0.75), 0.3);
      return softClip(out, 0.85);
    },
  },
  /** All of it at once. */
  boom: {
    lufs: -8,
    takes: 1,
    out: 1.5,
    make: (sr, r): Buf => {
      const out = buf(seconds(sr, 9));
      for (let k = 0; k < 7; k += 1) {
        const at = k ? 0.05 + k * range(r, 0.055, 0.085) : 0.002;
        burst(out, sr, r, at, 0.14, 'high', 700, 0.7, 1.5 - k * 0.12, 0.0007);
        burst(out, sr, r, at, 0.8, 'low', 1900, 0.7, 1.5 - k * 0.1, 0.001);
      }
      mix(out, push(sr, r, 7.5, 88, 24, 2.6), 0, 1.35);
      mix(out, push(sr, r, 5, 60, 30, 1.6), seconds(sr, 0.42), 1);
      for (const [at, g] of [
        [0.7, 0.5],
        [1.3, 0.34],
        [2.1, 0.22],
      ] as const)
        burst(out, sr, r, at, 1.5, 'band', 260, 0.5, g, 0.05);
      return softClip(out, 0.8);
    },
  },
  /** Storeys go down into each other. */
  rumble: {
    lufs: -15,
    takes: 1,
    loop: true,
    make: (sr, r): Buf => {
      const n = seconds(sr, 7),
        deep = pink(n, r, true);
      low(deep, sr, 150, 0.8, true);
      const slow = [3, 7, 11].map((c) => [c, r() * TAU] as const);
      shape(deep, (i) =>
        slow.reduce(
          (v, [c, p]) => v * (0.8 + 0.3 * Math.sin((TAU * c * i) / n + p)),
          3.2,
        ),
      );
      const grit = band(pink(n, r, true), sr, 900, 0.5, true);
      mix(deep, grit, 0, 0.55);
      for (let k = 0; k < 46; k += 1)
        burst(
          deep,
          sr,
          r,
          r() * 7,
          range(r, 0.12, 0.5),
          'low',
          range(r, 180, 900),
          0.8,
          0.5 + r(),
          0.006,
          true,
        );
      return softClip(deep, 0.8);
    },
  },
  stones: {
    lufs: -19,
    takes: 3,
    out: 0.5,
    make: (sr, r): Buf => fallen(sr, r, 3.6, 12),
  },
  /** One heavy slab hits the heap. */
  slab: {
    lufs: -14,
    takes: 4,
    out: 0.3,
    make: (sr, r): Buf => {
      const out = buf(seconds(sr, 1.9));
      mix(out, push(sr, r, 0.9, 78, 38, 1.2), 0, 1);
      strike(
        out,
        sr,
        0.003,
        vary(
          [
            [74, 1, 0.3],
            [152, 0.9, 0.22],
            [391, 0.5, 0.12],
            [820, 0.3, 0.07],
          ],
          r,
          0.15,
        ),
        1.3,
        0.004,
      );
      burst(out, sr, r, 0.003, 0.22, 'band', 760, 0.5, 0.8, 0.002);
      mix(out, fallen(sr, r, 1.4, 9), seconds(sr, 0.1), 0.5);
      return softClip(out, 0.85);
    },
  },
  glass: {
    lufs: -18,
    takes: 3,
    out: 0.3,
    make: (sr, r): Buf => {
      const long = 2.6,
        out = buf(seconds(sr, long));
      burst(out, sr, r, 0.002, 0.12, 'high', 3200, 0.7, 0.8, 0.0008);
      for (let k = 0; k < 95; k += 1) {
        const f = range(r, 2300, 8200);
        strike(
          out,
          sr,
          0.01 + 2 * r() ** 1.9,
          [
            [f, 0.5, range(r, 0.03, 0.2)],
            [f * 1.71, 0.3, range(r, 0.02, 0.1)],
          ],
          0.25 + 0.7 * r() * r(),
          0.0004,
        );
      }
      return out;
    },
  },
  /** Windows of the other blocks shake in their frames. */
  windows: {
    lufs: -22,
    takes: 2,
    out: 0.3,
    make: (sr, r): Buf => {
      const out = buf(seconds(sr, 1.9));
      let t = 0.01;
      while (t < 1.5) {
        strike(
          out,
          sr,
          t,
          vary(
            [
              [410, 0.6, 0.05],
              [980, 0.6, 0.05],
              [2700, 0.35, 0.05],
              [4300, 0.2, 0.04],
            ],
            r,
            0.12,
          ),
          Math.exp(-t * 2.1) * range(r, 0.5, 1),
          0.0008,
        );
        t += range(r, 0.028, 0.05) * (1 + t * 0.6);
      }
      return out;
    },
  },
  /** What is left in the ears. */
  ringing: {
    lufs: -31,
    takes: 1,
    out: 1.2,
    make: (sr): Buf => {
      const n = seconds(sr, 8),
        x = buf(n);
      for (let i = 0; i < n; i += 1) {
        const t = i / sr;
        x[i] =
          Math.sin(TAU * 3920 * t) * 0.7 +
          Math.sin(TAU * 3927 * t) * 0.5 +
          Math.sin(TAU * 6110 * t) * 0.15;
      }
      return shape(x, (i) => {
        const t = i / sr;
        return (
          Math.min(1, t / 0.25) ** 2 * Math.exp(-Math.max(0, t - 1.4) * 0.62)
        );
      });
    },
  },
  /** Everybody out: one long rise and fall. */
  siren: {
    lufs: -18,
    takes: 1,
    loop: true,
    make: (sr): Buf => {
      const n = seconds(sr, SIREN),
        x = buf(n);
      // Whole turns in the loop, so that it joins without a seam.
      const mean = Math.round(565 * SIREN) / SIREN,
        swing = 215,
        way = TAU / SIREN;
      for (let i = 0; i < n; i += 1) {
        const t = i / sr,
          p = TAU * mean * t - (swing / (1 / SIREN)) * Math.sin(way * t);
        x[i] =
          (Math.sin(p) +
            0.42 * Math.sin(2 * p) +
            0.25 * Math.sin(3 * p) +
            0.1 * Math.sin(5 * p)) *
          (0.62 - 0.38 * Math.cos(way * t));
      }
      return x;
    },
  },
  /** The cars in the parking are upset. */
  alarm: {
    lufs: -20,
    takes: 1,
    loop: true,
    make: (sr): Buf => {
      const n = seconds(sr, ALARM),
        x = buf(n),
        beat = ALARM / 8;
      for (let i = 0; i < n; i += 1) {
        const t = i / sr,
          s = (t % beat) / beat;
        if (s > 0.52) continue;
        const e = Math.min(1, s / 0.02, (0.52 - s) / 0.03);
        let v = 0;
        for (const f of [420, 505])
          for (let h = 1; h < 8; h += 1) v += Math.sin(TAU * f * h * t) / h;
        x[i] = v * e;
      }
      return high(low(x, sr, 3600, 0.7, true), sr, 300, 0.7, true);
    },
  },
  /** Many wings at once. */
  wings: {
    lufs: -23,
    takes: 2,
    out: 0.5,
    make: (sr, r): Buf => {
      const long = 3.2,
        out = buf(seconds(sr, long));
      for (let b = 0; b < 15; b += 1) {
        let t = range(r, 0, 0.7);
        const beat = range(r, 0.075, 0.12),
          g = range(r, 0.3, 1);
        while (t < long - 0.2) {
          burst(
            out,
            sr,
            r,
            t,
            0.05,
            'band',
            range(r, 500, 1100),
            0.8,
            g * Math.exp(-t * 0.9),
            0.012,
          );
          t += beat * range(r, 0.92, 1.08);
        }
      }
      return out;
    },
  },
  /** Wind of the blast: dust and grit fly past. */
  wind: {
    lufs: -17,
    takes: 1,
    out: 1,
    make: (sr, r): Buf => {
      const n = seconds(sr, 6),
        x = pink(n, r);
      sweep(
        x,
        sr,
        'band',
        (i) => 260 + 620 * Math.sin((Math.PI * i) / n) ** 2,
        0.7,
      );
      shape(x, hump(n, 1.5));
      const grit = high(white(n, r), sr, 4200);
      shape(grit, hump(n, 3));
      return mix(x, scale(grit, 0.05));
    },
  },
} satisfies Recipes;
