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
  seconds,
  shape,
  strike,
  sweep,
  TAU,
  white,
} from '../../world/audio-dsp';
import type { Buf, Rng } from '../../world/audio-dsp';
import { duffRoom, duffStroke } from '../../world/audio-synth-duff';
import type { Recipes } from '../recipe';

// Society week: paper that is folded and flies, a crowd that likes a verse or
// throws paper at it, and paper boats in puddles. All computed (own work).

type Vowel = readonly [number, number];
const OO: Vowel = [350, 800],
  AH: Vowel = [760, 1220],
  EH: Vowel = [540, 1800];

/** One voice that slides from one vowel to another. */
function voice(
  out: Buf,
  sr: number,
  r: Rng,
  v: {
    t: number;
    long: number;
    pitch: readonly [number, number, number];
    from: Vowel;
    to: Vowel;
    gain: number;
    rough?: number;
  },
) {
  const n = seconds(sr, v.long);
  const x = buf(n);
  const wobble = drift(n, sr, 7, r);
  let phase = r(),
    soft = 0;
  for (let i = 0; i < n; i += 1) {
    const k = i / n;
    const [a, b, c] = v.pitch;
    const f =
      k < 0.35 ? a + ((b - a) * k) / 0.35 : b + ((c - b) * (k - 0.35)) / 0.65;
    phase += (f * (0.97 + 0.06 * wobble[i]!)) / sr;
    phase -= Math.floor(phase);
    const open = phase < 0.55 ? Math.sin((Math.PI * phase) / 0.55) : 0;
    x[i] =
      (open - soft) * 5 +
      (r() * 2 - 1) * (v.rough ?? 0.3) * (0.08 + 0.3 * open);
    soft = open;
  }
  const y = new Float32Array(x) as Buf;
  const at = (k: 0 | 1) => (i: number) => {
    const t = Math.min(1, Math.max(0, i / n / 0.45));
    return v.from[k] + (v.to[k] - v.from[k]) * t;
  };
  sweep(x, sr, 'band', at(0), 3.4);
  sweep(y, sr, 'band', at(1), 5);
  mix(x, y, 0, 0.75);
  shape(x, (i) => Math.min(1, i / sr / 0.03) * Math.min(1, (n - i) / sr / 0.1));
  mix(out, x, seconds(sr, v.t), v.gain);
}

/** "Wah wah!": a hall that liked the line. */
function wah(sr: number, r: Rng): Buf {
  const out = buf(seconds(sr, 1.9));
  for (let p = 0; p < 15; p += 1) {
    const woman = r() < 0.4;
    const f = woman ? range(r, 250, 360) : range(r, 130, 215);
    let t = range(r, 0.01, 0.22);
    const g = range(r, 0.35, 1);
    for (let k = 0; k < 2; k += 1) {
      const long = k ? range(r, 0.55, 0.8) : range(r, 0.34, 0.46);
      voice(out, sr, r, {
        t,
        long,
        pitch: [f * 1.05, f * (k ? 1.42 : 1.25), f * (k ? 0.92 : 1.05)],
        from: OO,
        to: AH,
        gain: g,
      });
      t += long + range(r, 0.02, 0.07);
    }
  }
  return blur(high(out, sr, 130), sr, 0.8, 0.25, 0.5);
}

/** They did not like it: a low, long "hmmm" and somebody who coughs. */
function mutter(sr: number, r: Rng): Buf {
  const out = buf(seconds(sr, 1.7));
  for (let p = 0; p < 12; p += 1) {
    const f = range(r, 105, 240);
    voice(out, sr, r, {
      t: range(r, 0.01, 0.35),
      long: range(r, 0.6, 1.15),
      pitch: [f, f * 0.92, f * 0.72],
      from: pick(r, [OO, EH]),
      to: OO,
      gain: range(r, 0.4, 1),
      rough: 0.5,
    });
  }
  low(out, sr, 1900);
  return blur(high(out, sr, 100), sr, 0.8, 0.25, 0.5);
}

/** A breath against paper; the pitch of the wind says how fast. */
function wind(sr: number, r: Rng): Buf {
  const n = seconds(sr, 6.5);
  const x = pink(n, r, true);
  const s = drift(n, sr, 1.3, r);
  sweep(x, sr, 'band', (i) => 620 + 700 * s[i]!, 0.9, true);
  const flap = drift(n, sr, 23, r);
  return shape(x, (i) => 0.55 + 0.45 * s[i]! + 0.55 * flap[i]! ** 3);
}

function frog(sr: number, r: Rng): Buf {
  const n = seconds(sr, 0.62);
  const out = buf(n);
  const base = range(r, 78, 96);
  for (const [t0, long, g] of [
    [0.005, 0.2, 0.8],
    [0.27, 0.31, 1],
  ] as const) {
    const m = seconds(sr, long);
    const x = buf(m);
    let p = 0;
    for (let i = 0; i < m; i += 1) {
      const k = i / m;
      p += (base * (1 + 0.5 * k)) / sr;
      const s = p - Math.floor(p);
      x[i] = Math.exp(-7 * s) * (1 + 0.2 * r());
    }
    const y = new Float32Array(x) as Buf;
    band(x, sr, 620, 3);
    band(y, sr, 1500, 4);
    mix(x, y, 0, 0.8);
    shape(x, hump(m, 0.7));
    mix(out, x, seconds(sr, t0), g);
  }
  return out;
}

const plop = (sr: number, r: Rng, f: number, long: number): Buf => {
  const n = seconds(sr, long);
  const out = buf(n);
  let p = 0;
  for (let i = 0; i < n; i += 1) {
    const t = i / sr;
    p += (f * (1 + 2.4 * Math.min(1, t / 0.09))) / sr;
    out[i] = Math.sin(TAU * p) * Math.exp(-t * 26) * Math.min(1, t / 0.003);
  }
  for (let i = 0; i < 7; i += 1)
    burst(
      out,
      sr,
      r,
      range(r, 0.004, long * 0.5),
      range(r, 0.03, 0.09),
      'band',
      range(r, 900, 4200),
      1.3,
      range(r, 0.1, 0.4),
      0.004,
    );
  return out;
};

/** Air between two lips. */
const breath = (
  sr: number,
  r: Rng,
  wrap: boolean,
  long: number,
  f: number,
): Buf => {
  const n = seconds(sr, long);
  const x = white(n, r);
  band(x, sr, f, 0.8, wrap);
  high(x, sr, 280, 0.7, wrap);
  const s = drift(n, sr, 6, r);
  return shape(x, (i) => 0.75 + 0.5 * s[i]!);
};

export default {
  /** A thumb along a crease. */
  crease: {
    lufs: -26,
    takes: 5,
    out: 0.02,
    make: (sr, r) => {
      const n = seconds(sr, range(r, 0.3, 0.42));
      const x = white(n, r);
      sweep(x, sr, 'band', (i) => 1500 + (2900 * i) / n, 1.1);
      const g = drift(n, sr, 70, r);
      shape(
        x,
        (i) =>
          Math.min(1, i / sr / 0.03) *
          Math.min(1, (n - i) / sr / 0.05) *
          (0.3 + g[i]!),
      );
      burst(x, sr, r, n / sr - 0.06, 0.03, 'band', 2300, 1, 1.2, 0.001);
      return x;
    },
  },
  /** The sheet is taken hold of, or springs back. */
  sheet: {
    lufs: -30,
    takes: 4,
    out: 0.02,
    make: (sr, r) => {
      const n = seconds(sr, 0.36);
      const x = high(white(n, r), sr, 1400);
      const g = drift(n, sr, 38, r);
      return shape(x, (i) => Math.sin((Math.PI * i) / n) * g[i]! ** 3);
    },
  },
  throw: {
    lufs: -26,
    takes: 4,
    out: 0.03,
    make: (sr, r) => {
      const n = seconds(sr, 0.5);
      const x = pink(n, r);
      sweep(
        x,
        sr,
        'band',
        (i) => 500 + 1900 * Math.sin((Math.PI * i) / n),
        1.2,
      );
      return shape(x, hump(n, 1.6));
    },
  },
  wind: { lufs: -30, takes: 1, loop: true, make: wind },
  /** Paper slides on grass. */
  land: {
    lufs: -26,
    takes: 4,
    out: 0.03,
    make: (sr, r) => {
      const out = buf(seconds(sr, 0.65));
      strike(
        out,
        sr,
        0.004,
        [
          [410, 0.5, 0.05],
          [930, 0.6, 0.04],
          [1900, 0.4, 0.03],
        ],
        0.8,
        0.0012,
      );
      const n = seconds(sr, 0.5);
      const x = high(white(n, r), sr, 1700);
      const g = drift(n, sr, 45, r);
      shape(x, (i) => (1 - i / n) ** 1.6 * g[i]! ** 2);
      return mix(out, x, seconds(sr, 0.03), 0.9);
    },
  },
  /** The measuring tape runs out of its box. */
  tape: {
    lufs: -27,
    takes: 2,
    out: 0.02,
    make: (sr, r) => {
      const out = buf(seconds(sr, 1.3));
      for (let t = 0.01; t < 1.12; t += 0.021 * range(r, 0.92, 1.08))
        strike(
          out,
          sr,
          t,
          [
            [2300, 0.5, 0.012],
            [3900, 0.4, 0.009],
          ],
          range(r, 0.4, 0.8),
          0.0005,
        );
      burst(out, sr, r, 1.14, 0.05, 'band', 1500, 1, 1.4, 0.001);
      return out;
    },
  },
  /** Something fries. */
  fry: {
    lufs: -31,
    takes: 1,
    loop: true,
    make: (sr, r) => {
      const n = seconds(sr, 6);
      const x = band(white(n, r), sr, 4200, 0.6, true);
      const g = drift(n, sr, 30, r);
      return shape(x, (i) => 0.3 + 1.2 * g[i]! ** 3);
    },
  },
  /** The plain duff that gives the time: open, and at the rim. */
  dum: {
    lufs: -22,
    takes: 3,
    out: 0.1,
    make: (sr, r) =>
      duffRoom(duffStroke(buf(seconds(sr, 0.8)), sr, r, 0.004, 'deep', 1), sr),
  },
  tak: {
    lufs: -26,
    takes: 3,
    out: 0.05,
    make: (sr, r) =>
      duffRoom(duffStroke(buf(seconds(sr, 0.5)), sr, r, 0.004, 'rim', 0.8), sr),
  },
  wah: { lufs: -18, takes: 4, out: 0.1, make: wah },
  mutter: { lufs: -23, takes: 3, out: 0.1, make: mutter },
  /** One big word of a poem: only the tone of a voice, no language. */
  word: {
    lufs: -23,
    takes: 6,
    out: 0.03,
    make: (sr, r, take) => {
      const out = buf(seconds(sr, 0.36));
      const f = [150, 168, 141, 178, 158, 188][take % 6]!;
      voice(out, sr, r, {
        t: 0.004,
        long: 0.33,
        pitch: [f * 0.95, f * 1.2, f * 0.88],
        from: pick(r, [OO, EH, AH]),
        to: pick(r, [AH, AH, EH]),
        gain: 1,
        rough: 0.2,
      });
      return out;
    },
  },
  /** A paper ball on its way, and on a head. */
  ball: {
    lufs: -29,
    takes: 4,
    out: 0.03,
    make: (sr, r) => {
      const n = seconds(sr, 0.42);
      const x = pink(n, r);
      sweep(x, sr, 'band', (i) => 700 + 1300 * (1 - i / n), 1.6);
      return shape(x, hump(n, 1.4));
    },
  },
  bonk: {
    lufs: -23,
    takes: 4,
    out: 0.02,
    make: (sr, r) => {
      const out = buf(seconds(sr, 0.3));
      strike(
        out,
        sr,
        0.003,
        [
          [230 * range(r, 0.9, 1.1), 1, 0.09],
          [540, 0.5, 0.05],
          [1300, 0.3, 0.03],
        ],
        1,
        0.003,
      );
      const n = seconds(sr, 0.2);
      const x = high(white(n, r), sr, 1200);
      const g = drift(n, sr, 60, r);
      shape(x, (i) => (1 - i / n) ** 2 * g[i]! ** 2);
      return mix(out, x, seconds(sr, 0.004), 0.5);
    },
  },
  /** One shoe, on a wooden stage. */
  shoe: {
    lufs: -20,
    takes: 1,
    out: 0.03,
    make: (sr, r) => {
      const out = buf(seconds(sr, 0.7));
      for (const [t, g] of [
        [0.004, 1],
        [0.26, 0.5],
        [0.39, 0.3],
      ] as const)
        strike(
          out,
          sr,
          t,
          [
            [118, 1, 0.12],
            [207, 0.7, 0.08],
            [430, 0.4, 0.05],
            [890, 0.2, 0.03],
          ],
          g * range(r, 0.9, 1),
          0.002,
        );
      return out;
    },
  },
  blow: {
    lufs: -30,
    takes: 1,
    loop: true,
    make: (sr, r) => breath(sr, r, true, 5.5, 1250),
  },
  inhale: {
    lufs: -30,
    takes: 3,
    out: 0.05,
    make: (sr, r) => {
      const x = breath(sr, r, false, 0.75, 1900);
      return shape(x, hump(x.length, 1.2));
    },
  },
  /** Small waves against paper and stone. */
  water: {
    lufs: -34,
    takes: 1,
    loop: true,
    make: (sr, r) => {
      const n = seconds(sr, 7);
      const out = buf(n);
      grains(
        out,
        sr,
        r,
        0,
        7,
        () => 11,
        { f: [380, 1500], length: [0.03, 0.1], q: 6, gain: 1 },
        true,
      );
      const bed = band(pink(n, r, true), sr, 420, 0.6, true);
      return mix(out, bed, 0, 0.35);
    },
  },
  frog: { lufs: -21, takes: 3, out: 0.02, make: frog },
  plop: {
    lufs: -24,
    takes: 5,
    out: 0.03,
    make: (sr, r) => plop(sr, r, range(r, 210, 330), 0.4),
  },
  splash: {
    lufs: -22,
    takes: 3,
    out: 0.05,
    make: (sr, r) => {
      const out = buf(seconds(sr, 0.9));
      mix(out, plop(sr, r, 130, 0.5));
      for (let i = 0; i < 26; i += 1)
        burst(
          out,
          sr,
          r,
          range(r, 0.01, 0.5),
          range(r, 0.02, 0.09),
          'band',
          range(r, 700, 5200),
          1.2,
          range(r, 0.1, 0.55),
          0.004,
        );
      return out;
    },
  },
  /** A paper boat against a stone. */
  bump: {
    lufs: -27,
    takes: 4,
    out: 0.02,
    make: (sr, r) => {
      const out = buf(seconds(sr, 0.2));
      strike(
        out,
        sr,
        0.003,
        [
          [310 * range(r, 0.9, 1.1), 1, 0.06],
          [760, 0.5, 0.04],
          [1700, 0.3, 0.02],
        ],
        1,
        0.002,
      );
      return out;
    },
  },
  /** The drain drinks. */
  gurgle: {
    lufs: -26,
    takes: 1,
    loop: true,
    make: (sr, r) => {
      const n = seconds(sr, 6);
      const out = buf(n);
      const s = drift(n, sr, 9, r);
      let p = 0;
      for (let i = 0; i < n; i += 1) {
        p += (150 + 260 * s[i]!) / sr;
        out[i] = Math.sin(TAU * p) * s[i]! ** 2;
      }
      // The ends meet in silence.
      const m = seconds(sr, 0.08);
      shape(out, (i) => Math.min(1, i / m, (n - 1 - i) / m));
      return mix(out, band(pink(n, r, true), sr, 700, 0.8, true), 0, 0.5);
    },
  },
  /** Two fingers in the mouth: go! */
  whistle: {
    lufs: -25,
    takes: 1,
    out: 0.03,
    make: (sr, r) => {
      const n = seconds(sr, 0.75);
      const out = buf(n);
      let p = 0,
        air = 0;
      for (let i = 0; i < n; i += 1) {
        const k = i / n;
        const f =
          k < 0.3
            ? 1500 + 1100 * (k / 0.3)
            : k < 0.55
              ? 2600 - 1100 * ((k - 0.3) / 0.25)
              : 1500 + 1250 * ((k - 0.55) / 0.45);
        p += f / sr;
        // Two lips and some breath: the edge is off.
        air = air * 0.55 + (r() * 2 - 1) * 0.45;
        out[i] =
          Math.sin(TAU * p) + 0.35 * Math.sin(TAU * p * 0.982) + 0.3 * air;
      }
      return shape(out, attackDecay(sr, 0.045, 2.4));
    },
  },
} satisfies Recipes;
