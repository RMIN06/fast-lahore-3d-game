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
  strike,
  sweep,
  TAU,
  vary,
  white,
} from '../../world/audio-dsp';
import type { Buf } from '../../world/audio-dsp';
import type { Recipes } from '../recipe';

// Rain by place (cloth, tin, leaves, gutter), water that flies, an umbrella in
// the wind and thunder that is near. All computed, own work.

/** One air bubble closing under water: the "plop" of a drop. */
function bubble(out: Buf, sr: number, at: number, f: number, gain: number) {
  const d = 0.13 * f + 0.0072 * Math.pow(f, 1.5);
  const n = Math.min(out.length - Math.round(at * sr), seconds(sr, 7 / d));
  let phase = 0;
  for (let i = 0; i < n; i += 1) {
    const s = i / sr;
    phase += (TAU * f * (1 + 0.6 * d * s * 0.12)) / sr;
    const j = Math.round(at * sr) + i;
    out[j] =
      out[j]! +
      gain *
        Math.min(1, i / (sr * 0.002)) *
        Math.exp(-d * s) *
        Math.sin(phase) *
        Math.min(1, (n - i) / (n * 0.1));
  }
}

export default {
  /** Drops drum on taut umbrella cloth, right over the head. */
  umbrella: {
    lufs: -27,
    takes: 1,
    loop: true,
    make: (sr, r): Buf => {
      const long = 9.3,
        n = seconds(sr, long);
      const out = band(pink(n, r, true), sr, 900, 0.4, true);
      low(out, sr, 3200, 0.6, true);
      scale(out, 0.16);
      grains(
        out,
        sr,
        r,
        0,
        long,
        () => 150,
        { f: [260, 900], length: [0.006, 0.02], q: 2.4, gain: 1 },
        true,
      );
      grains(
        out,
        sr,
        r,
        0,
        long,
        () => 110,
        { f: [1200, 3600], length: [0.002, 0.006], q: 1.5, gain: 0.4 },
        true,
      );
      return out;
    },
  },
  /** Rain on a sheet of metal: a bus shelter, a bike shed. */
  tin: {
    lufs: -28,
    takes: 1,
    loop: true,
    make: (sr, r): Buf => {
      const long = 8.7,
        n = seconds(sr, long);
      const out = band(white(n, r), sr, 2300, 0.5, true);
      scale(out, 0.1);
      for (let t = 0; t < long; t += -Math.log(1 - r() * 0.999) / 85)
        strike(
          out,
          sr,
          t,
          [
            [range(r, 480, 760), 0.5, range(r, 0.03, 0.08)],
            [range(r, 1300, 2100), 0.8, range(r, 0.02, 0.05)],
            [range(r, 3000, 4600), 0.5, 0.02],
          ],
          0.7 * Math.pow(r(), 2),
          0.0007,
          true,
        );
      return out;
    },
  },
  /** Fat drops patter from leaf to leaf. */
  leaves: {
    lufs: -30,
    takes: 1,
    loop: true,
    make: (sr, r): Buf => {
      const long = 9.9,
        n = seconds(sr, long);
      const out = high(pink(n, r, true), sr, 1500, 0.5, true);
      const sway = drift(n, sr, 0.5, r);
      shape(out, (i) => 0.25 + 0.3 * sway[i]!);
      grains(
        out,
        sr,
        r,
        0,
        long,
        () => 170,
        { f: [700, 3200], length: [0.003, 0.013], q: 1.2, gain: 0.9 },
        true,
      );
      return out;
    },
  },
  /** Water runs off a roof edge onto wet paving. */
  gutter: {
    lufs: -29,
    takes: 1,
    loop: true,
    make: (sr, r): Buf => {
      const long = 7.9,
        n = seconds(sr, long);
      const out = band(white(n, r), sr, 2600, 0.45, true);
      const flow = drift(n, sr, 3, r);
      shape(out, (i) => 0.22 + 0.25 * flow[i]!);
      for (let t = 0; t < long - 0.1; t += -Math.log(1 - r() * 0.999) / 60)
        bubble(out, sr, t, range(r, 520, 2600), 0.7 * Math.pow(r(), 2));
      // The first and last moments carry no bubble: no seam.
      return out;
    },
  },
  /** Wind howls round the corner; follow it with gain and rate. */
  gust: {
    lufs: -29,
    takes: 1,
    loop: true,
    half: true,
    make: (sr, r): Buf => {
      const n = seconds(sr, 11.7),
        way = drift(n, sr, 0.6, r);
      const out = sweep(
        pink(n, r, true),
        sr,
        'band',
        (i) => 260 + 420 * way[i]!,
        2.6,
        true,
      );
      mix(out, band(pink(n, r, true), sr, 190, 0.5, true), 0, 0.6, true);
      return shape(out, (i) => 0.5 + 0.8 * way[i]!);
    },
  },
  /** Tyres on a wet road, for a passing car. */
  tyres: {
    lufs: -26,
    takes: 1,
    loop: true,
    make: (sr, r): Buf => {
      const n = seconds(sr, 6.3);
      const out = high(pink(n, r, true), sr, 900, 0.5, true);
      low(out, sr, 6200, 0.5, true);
      const hum = drift(n, sr, 5, r);
      shape(out, (i) => 0.75 + 0.4 * hum[i]!);
      return mix(out, band(pink(n, r, true), sr, 120, 0.7, true), 0, 0.7, true);
    },
  },
  /** A wheel throws a sheet of water. */
  wash: {
    lufs: -22,
    takes: 4,
    out: 0.2,
    make: (sr, r): Buf => {
      const out = buf(seconds(sr, 1.5));
      burst(out, sr, r, 0.004, 0.24, 'low', range(r, 380, 560), 0.7, 1, 0.012);
      burst(out, sr, r, 0.02, 0.75, 'band', range(r, 1500, 2100), 0.4, 1, 0.07);
      burst(out, sr, r, 0.16, 0.9, 'high', 3000, 0.5, 0.4, 0.12);
      return grains(out, sr, r, 0.3, 1.35, (t) => 420 * Math.exp(-3 * t), {
        f: [700, 4200],
        length: [0.003, 0.014],
        q: 3,
        gain: 0.6,
      });
    },
  },
  /** A bucket of water hits somebody from the side. */
  drench: {
    lufs: -20,
    takes: 3,
    out: 0.2,
    make: (sr, r): Buf => {
      const out = buf(seconds(sr, 1.4));
      burst(out, sr, r, 0.002, 0.2, 'low', range(r, 260, 420), 0.8, 1.3, 0.004);
      burst(out, sr, r, 0.004, 0.4, 'band', range(r, 1100, 1700), 0.5, 1, 0.01);
      grains(out, sr, r, 0.1, 1.2, (t) => 300 * Math.exp(-3.4 * t), {
        f: [500, 3000],
        length: [0.004, 0.018],
        q: 4,
        gain: 0.7,
      });
      return out;
    },
  },
  /** Somebody sits down in a puddle. */
  flop: {
    lufs: -21,
    takes: 3,
    out: 0.15,
    make: (sr, r): Buf => {
      const out = buf(seconds(sr, 1.1));
      strike(
        out,
        sr,
        0.003,
        vary(
          [
            [78, 1.6, 0.16],
            [132, 0.8, 0.1],
          ],
          r,
        ),
        1,
        0.012,
      );
      burst(out, sr, r, 0.006, 0.34, 'low', range(r, 700, 950), 0.6, 1, 0.006);
      burst(out, sr, r, 0.03, 0.4, 'band', 2300, 0.5, 0.5, 0.03);
      for (let k = 0; k < 9; k += 1)
        bubble(out, sr, range(r, 0.2, 0.8), range(r, 420, 1500), 0.35);
      return out;
    },
  },
  /** One fat drop into a puddle. */
  plop: {
    lufs: -31,
    takes: 6,
    make: (sr, r): Buf => {
      const out = buf(seconds(sr, 0.24));
      burst(out, sr, r, 0.001, 0.014, 'band', 3600, 0.8, 0.25);
      bubble(out, sr, range(r, 0.008, 0.02), range(r, 560, 1250), 1);
      if (r() < 0.4) bubble(out, sr, 0.06, range(r, 1200, 2200), 0.4);
      return out;
    },
  },
  /** Umbrella cloth beats in the wind. */
  flap: {
    lufs: -25,
    takes: 5,
    out: 0.05,
    make: (sr, r): Buf => {
      const out = buf(seconds(sr, 0.4));
      const beats = 2 + Math.floor(r() * 3);
      for (let k = 0, t = 0.002; k < beats; k += 1, t += range(r, 0.05, 0.09)) {
        burst(out, sr, r, t, 0.06, 'low', range(r, 260, 480), 0.9, 1, 0.004);
        burst(out, sr, r, t, 0.03, 'band', range(r, 1300, 2400), 0.7, 0.4);
      }
      return out;
    },
  },
  /** The umbrella turns over: cloth cracks, eight ribs spring round. */
  over: {
    lufs: -20,
    takes: 3,
    out: 0.12,
    make: (sr, r): Buf => {
      const out = buf(seconds(sr, 0.95));
      burst(
        out,
        sr,
        r,
        0.002,
        0.12,
        'low',
        range(r, 420, 620),
        0.8,
        1.3,
        0.003,
      );
      burst(out, sr, r, 0.004, 0.08, 'band', 2100, 0.6, 0.8);
      for (let k = 0; k < 8; k += 1)
        strike(
          out,
          sr,
          0.03 + k * range(r, 0.012, 0.022),
          vary(
            [
              [940, 0.6, 0.22],
              [2350, 0.7, 0.14],
              [3900, 0.4, 0.08],
            ],
            r,
            0.16,
          ),
          0.5,
          0.0007,
        );
      return out;
    },
  },
  /** ... and snaps back into shape. */
  back: {
    lufs: -21,
    takes: 3,
    out: 0.08,
    make: (sr, r): Buf => {
      const out = buf(seconds(sr, 0.5));
      burst(out, sr, r, 0.002, 0.1, 'low', range(r, 300, 420), 1, 1.4, 0.003);
      strike(
        out,
        sr,
        0.012,
        vary(
          [
            [620, 0.8, 0.1],
            [1750, 0.7, 0.09],
            [3300, 0.4, 0.05],
          ],
          r,
        ),
        1,
        0.001,
      );
      return out;
    },
  },
  /** A shoe slides away on wet tiles. */
  slip: {
    lufs: -23,
    takes: 3,
    out: 0.06,
    make: (sr, r): Buf => {
      const n = seconds(sr, 0.62),
        out = buf(n),
        x = white(n, r),
        f = range(r, 1150, 1500);
      sweep(x, sr, 'band', (i) => f * (1.25 - (0.5 * i) / n), 9);
      shape(x, hump(n, 0.7));
      mix(out, x, 0, 1);
      const wet = shape(band(white(n, r), sr, 2600, 0.6), hump(n, 0.8));
      return mix(out, wet, 0, 0.35);
    },
  },
  /** A small van honks: two reeds that beat against each other. */
  horn: {
    lufs: -22,
    takes: 2,
    out: 0.12,
    make: (sr, r): Buf => {
      const n = seconds(sr, 0.95),
        out = buf(n),
        f = range(r, 392, 410);
      for (const [k, g] of [
        [1, 1],
        [1.247, 0.85],
      ] as const)
        for (let i = 0; i < n; i += 1) {
          const t = i / sr;
          // Two short pushes on the wheel.
          const push =
            t < 0.24
              ? Math.min(1, t / 0.012) * Math.min(1, (0.24 - t) / 0.03)
              : t > 0.34
                ? Math.min(1, (t - 0.34) / 0.012) *
                  Math.min(1, (0.93 - t) / 0.05)
                : 0;
          const x = Math.sin(TAU * f * k * t);
          out[i] = out[i]! + g * Math.max(0, push) * Math.tanh(3.2 * x + 0.5);
        }
      band(out, sr, 1500, 0.5);
      return low(out, sr, 4200, 0.7);
    },
  },
  /** Drops shaken off, a wet shirt wrung out. */
  shake: {
    lufs: -27,
    takes: 3,
    out: 0.1,
    make: (sr, r): Buf =>
      grains(
        buf(seconds(sr, 0.8)),
        sr,
        r,
        0.01,
        0.7,
        (t) => 380 * Math.exp(-3 * t),
        { f: [900, 5200], length: [0.002, 0.01], q: 2, gain: 0.7 },
      ),
  },
  /** Thunder close by: the air tears, then a blow that rolls away. */
  crack: {
    lufs: -17,
    takes: 3,
    out: 1.4,
    make: (sr, r): Buf => {
      const long = range(r, 5.2, 6.4),
        n = seconds(sr, long);
      const out = buf(n);
      // Tearing: ever denser cracks for a quarter of a second.
      for (let t = 0.004; t < 0.34; t += range(r, 0.006, 0.03) * (1.3 - t))
        burst(
          out,
          sr,
          r,
          t,
          range(r, 0.02, 0.07),
          'band',
          range(r, 900, 3400),
          0.5,
          range(r, 0.3, 0.9) * (0.4 + t * 1.6),
        );
      const blow = low(pink(n, r), sr, 420, 0.6);
      shape(blow, attackDecay(sr, 0.02, long * 0.75));
      mix(out, blow, seconds(sr, 0.3), 2.4);
      const roll = low(pink(n, r), sr, 150, 0.7),
        way = drift(n, sr, 5, r);
      shape(roll, (i) => {
        const t = i / n;
        return Math.min(1, t / 0.12) * Math.pow(1 - t, 1.6) * (0.3 + way[i]!);
      });
      mix(out, roll, seconds(sr, 0.4), 3);
      blur(out, sr, 2.2, 0.35);
      return low(high(out, sr, 32, 0.7), sr, 6500, 0.6);
    },
  },
} satisfies Recipes;
