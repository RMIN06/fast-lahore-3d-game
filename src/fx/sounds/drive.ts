import {
  attackDecay,
  band,
  buf,
  burst,
  drift,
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
  TAU,
  white,
} from '../../world/audio-dsp';
import type { Buf, Mode, Rng } from '../../world/audio-dsp';
import type { Recipe, Recipes } from '../recipe';

// Cars and motorbikes one drives (src/driving/sound.ts). Engines are loops of
// whole firing strokes at a fixed speed; the game plays them faster and slower.

/**
 * One loop of an engine. `fires` strokes a second at rate 1, each a pressure
 * pulse through a pipe that rings at `pipe` Hz; no two strokes are the same.
 */
function engine(
  sr: number,
  r: Rng,
  o: {
    /** Strokes per second and how many of them make the loop. */
    fires: number;
    strokes: number;
    pipe: readonly [f: number, gain: number, t60: number][];
    /** 0 soft … 1 every stroke differs. */
    rough: number;
    rasp: number;
    /** Every n-th stroke is stronger: how many cylinders share a turn. */
    beat: number;
    hiss: number;
  },
): Buf {
  const n = seconds(sr, o.strokes / o.fires);
  const out = buf(n);
  const long = seconds(sr, Math.min(0.22, 2.4 / o.fires + 0.05));
  for (let k = 0; k < o.strokes; k += 1) {
    const at = Math.round(
      (k * n) / o.strokes + range(r, -1, 1) * o.rough * (n / o.strokes) * 0.03,
    );
    const power = (k % o.beat ? 0.78 : 1) * (1 - o.rough * 0.35 * r());
    const pulse = buf(long);
    for (const [f, g, t60] of o.pipe) {
      const w = f * range(r, 1 - 0.02 * o.rough, 1 + 0.02 * o.rough);
      for (let i = 0; i < long; i += 1) {
        const t = i / sr;
        pulse[i] =
          pulse[i]! +
          g *
            Math.sin(TAU * w * t) *
            Math.exp((-6.91 * t) / t60) *
            Math.min(1, t * 900);
      }
    }
    // The crack of the exhaust valve.
    const crack = low(
      shape(white(long, r), attackDecay(sr, 0.0008, 0.02)),
      sr,
      2600,
    );
    mix(pulse, crack, 0, o.rasp);
    mix(out, pulse, (at + n) % n, power, true);
  }
  if (o.hiss) {
    const air = band(pink(n, r, true), sr, 1900, 0.5, true);
    mix(out, air, 0, o.hiss, true);
  }
  return softClip(scale(out, 0.8), 0.6);
}

/** Tyre rubber that slides: a few unsteady tones and noise round them. */
function squeal(sr: number, r: Rng, long: number, f0: number): Buf {
  const n = seconds(sr, long),
    out = buf(n);
  for (const [k, g] of [
    [1, 1],
    [1.52, 0.55],
    [2.03, 0.4],
    [3.1, 0.16],
  ] as const) {
    const wander = drift(n, sr, 5, r);
    let phase = r();
    // Whole turns only, or the loop would click.
    let sum = 0;
    for (let i = 0; i < n; i += 1)
      sum += (f0 * k * (0.965 + 0.07 * wander[i]!)) / sr;
    const fit = Math.round(sum) / sum;
    for (let i = 0; i < n; i += 1) {
      phase += (fit * f0 * k * (0.965 + 0.07 * wander[i]!)) / sr;
      out[i] =
        out[i]! +
        g *
          Math.sin(TAU * phase + 0.7 * Math.sin(TAU * phase * 2)) *
          (0.6 + 0.4 * wander[i]!);
    }
  }
  mix(out, band(pink(n, r, true), sr, f0 * 1.6, 0.8, true), 0, 1.5, true);
  return out;
}

/** An electric horn: two reeds that do not quite agree. */
function horn(
  sr: number,
  r: Rng,
  tones: readonly number[],
  long: number,
  bright: number,
): Buf {
  const n = seconds(sr, long),
    out = buf(n);
  for (const f of tones) {
    const turns = Math.round(f * long);
    let phase = r();
    for (let i = 0; i < n; i += 1) {
      phase += turns / n;
      const s = Math.sin(TAU * phase);
      out[i] =
        out[i]! +
        Math.tanh(s * 3.2) * 0.6 +
        0.25 * Math.sin(TAU * phase * 3) +
        0.14 * Math.sin(TAU * phase * 5);
    }
  }
  band(out, sr, bright, 0.55, true);
  softClip(out, 0.6);
  // It warns, but it does not hurt.
  return low(low(out, sr, 2500, 0.7, true), sr, 2500, 0.7, true);
}

const SHEET: readonly Mode[] = [
  [92, 1, 0.22],
  [171, 0.7, 0.2],
  [288, 0.5, 0.16],
  [455, 0.34, 0.12],
  [830, 0.2, 0.09],
  [1480, 0.1, 0.06],
];
const FRAME: readonly Mode[] = [
  [320, 0.8, 0.12],
  [760, 1, 0.16],
  [1340, 0.7, 0.2],
  [2280, 0.5, 0.16],
  [3650, 0.3, 0.1],
];

/** Somebody calls out: a throat, and a mouth that changes its shape. */
function call(
  sr: number,
  r: Rng,
  o: {
    long: number;
    pitch: readonly number[];
    mouth: readonly (readonly [number, number, number])[];
    breath: number;
  },
): Buf {
  const n = seconds(sr, o.long);
  const throat = buf(n);
  let phase = 0;
  const along = (list: readonly number[], k: number) => {
    const at = Math.min(0.9999, k) * (list.length - 1),
      i = Math.floor(at);
    return list[i]! + (list[i + 1]! - list[i]!) * (at - i);
  };
  let shake = 0;
  for (let i = 0; i < n; i += 1) {
    const k = i / n;
    shake += (r() - 0.5 - shake * 0.02) * 0.02;
    phase += (along(o.pitch, k) * (1 + 0.02 * shake)) / sr;
    const t = phase % 1;
    // The vocal folds open slowly and clap shut.
    throat[i] =
      t < 0.6
        ? Math.sin((Math.PI * t) / 0.6) ** 2 * (t / 0.6)
        : -0.35 * Math.exp(-(t - 0.6) * 22);
    throat[i] = throat[i]! - 0.2 + (r() - 0.5) * o.breath;
  }
  high(throat, sr, 120);
  const out = buf(n);
  // Three moving resonances.
  for (const [which, gain, q] of [
    [0, 1, 9],
    [1, 0.75, 11],
    [2, 0.35, 12],
  ] as const) {
    let z1 = 0,
      z2 = 0,
      f = 0,
      g = 0;
    for (let i = 0; i < n; i += 1) {
      if (i % 16 === 0) {
        f = along(
          o.mouth.map((m) => m[which]),
          i / n,
        );
        g = 2 * Math.sin((Math.PI * Math.min(f, sr / 7)) / sr);
      }
      z2 += g * z1;
      const top = throat[i]! - z2 - z1 / q;
      z1 += g * top;
      out[i] = out[i]! + (z1 * gain) / Math.sqrt(q);
    }
  }
  shape(out, (i) => {
    const k = i / n;
    return (
      Math.min(1, k * 14) *
      Math.min(1, (1 - k) * 5) *
      (0.8 + 0.2 * Math.sin(Math.PI * k))
    );
  });
  return softClip(out, 0.6);
}
const OH = [520, 900, 2450] as const,
  EE = [360, 2150, 2850] as const,
  EH = [600, 1750, 2550] as const,
  AH = [780, 1250, 2550] as const;
const higher = (m: readonly [number, number, number], k: number) =>
  [m[0] * k, m[1] * k, m[2] * k] as const;

/** Four small cylinders. */
const hatch: Recipe = {
  lufs: -22,
  takes: 1,
  loop: true,
  half: true,
  make: (sr, r): Buf =>
    engine(sr, r, {
      fires: 30,
      strokes: 168,
      pipe: [
        [88, 1, 0.09],
        [176, 0.55, 0.07],
        [342, 0.3, 0.05],
        [610, 0.14, 0.03],
      ],
      rough: 0.4,
      rasp: 0.5,
      beat: 4,
      hiss: 0.09,
    }),
};
const sedan: Recipe = {
  lufs: -23,
  takes: 1,
  loop: true,
  half: true,
  make: (sr, r): Buf =>
    engine(sr, r, {
      fires: 28,
      strokes: 152,
      pipe: [
        [70, 1, 0.11],
        [141, 0.6, 0.08],
        [262, 0.3, 0.06],
        [480, 0.1, 0.03],
      ],
      rough: 0.24,
      rasp: 0.28,
      beat: 4,
      hiss: 0.07,
    }),
};
/** Three cylinders under the seat: it chugs. */
const van: Recipe = {
  lufs: -21,
  takes: 1,
  loop: true,
  half: true,
  make: (sr, r): Buf =>
    engine(sr, r, {
      fires: 24,
      strokes: 129,
      pipe: [
        [104, 1, 0.08],
        [226, 0.7, 0.07],
        [415, 0.45, 0.05],
        [890, 0.22, 0.03],
      ],
      rough: 0.75,
      rasp: 0.75,
      beat: 3,
      hiss: 0.12,
    }),
};
const suv: Recipe = {
  lufs: -21,
  takes: 1,
  loop: true,
  half: true,
  make: (sr, r): Buf =>
    engine(sr, r, {
      fires: 26,
      strokes: 144,
      pipe: [
        [56, 1, 0.13],
        [113, 0.8, 0.1],
        [198, 0.4, 0.07],
        [390, 0.16, 0.04],
      ],
      rough: 0.5,
      rasp: 0.55,
      beat: 4,
      hiss: 0.08,
    }),
};

export default {
  /** The starter turns the engine over, three or four times, and it catches. */
  starter: {
    lufs: -20,
    takes: 3,
    out: 0.12,
    make: (sr, r): Buf => {
      const long = range(r, 0.72, 0.85),
        n = seconds(sr, long);
      const out = buf(n);
      let phase = 0;
      for (let i = 0; i < n; i += 1) {
        const t = i / sr;
        // It slows at every compression.
        const push = 1 - 0.28 * Math.max(0, Math.sin(TAU * t * 7.4)) ** 2;
        phase += (410 * push) / sr;
        const s = phase % 1;
        out[i] =
          (s < 0.5 ? s * 2 - 0.5 : 1.5 - s * 2) * 0.7 * (0.55 + 0.45 * push);
      }
      mix(out, band(pink(n, r), sr, 1300, 0.7), 0, 0.9);
      band(out, sr, 1050, 0.45);
      strike(out, sr, 0, FRAME, 0.35, 0.0009);
      return shape(
        out,
        (i) =>
          Math.min(1, i / (sr * 0.012)) * Math.min(1, (n - i) / (sr * 0.1)),
      );
    },
  },
  /** A foot on the lever of a small motorbike. */
  kick: {
    lufs: -21,
    takes: 3,
    out: 0.08,
    make: (sr, r): Buf => {
      const out = buf(seconds(sr, 0.5));
      strike(out, sr, 0.01, FRAME, 0.5, 0.0012);
      const n = seconds(sr, 0.28);
      const ratchet = shape(band(white(n, r), sr, 900, 0.8), hump(n, 0.7));
      for (let i = 0; i < n; i += 1)
        ratchet[i] =
          ratchet[i]! *
          (0.35 + 0.65 * Math.max(0, Math.sin(TAU * (i / sr) * 34)));
      mix(out, ratchet, seconds(sr, 0.04), 0.9);
      strike(
        out,
        sr,
        0.33,
        [
          [84, 1, 0.12],
          [160, 0.6, 0.1],
        ],
        1.1,
        0.004,
      );
      return out;
    },
  },
  hatch,
  sedan,
  van,
  suv,
  // The same four when they stand and the engine turns over by itself: heard below
  // the others at low revs. Recordings take their place (world/audio-recorded.ts).
  'idle-hatch': hatch,
  'idle-sedan': sedan,
  'idle-van': van,
  'idle-suv': suv,
  /** One cylinder: tuk tuk tuk. */
  bike: {
    lufs: -20,
    takes: 1,
    loop: true,
    make: (sr, r): Buf =>
      engine(sr, r, {
        fires: 13,
        strokes: 72,
        pipe: [
          [118, 1, 0.075],
          [241, 0.8, 0.06],
          [530, 0.5, 0.045],
          [1130, 0.3, 0.03],
          [2300, 0.1, 0.02],
        ],
        rough: 0.85,
        rasp: 1.1,
        beat: 2,
        hiss: 0.05,
      }),
  },
  /** Air and road under a vehicle that goes fast. */
  road: {
    lufs: -26,
    takes: 1,
    loop: true,
    half: true,
    make: (sr, r): Buf => {
      const n = seconds(sr, 5.6);
      const out = low(pink(n, r, true), sr, 620, 0.7, true);
      const slow = drift(n, sr, 1.4, r);
      return shape(out, (i) => 0.75 + 0.5 * slow[i]!);
    },
  },
  /** Grass, soil and gravel under the wheels. */
  grass: {
    lufs: -25,
    takes: 1,
    loop: true,
    make: (sr, r): Buf => {
      const n = seconds(sr, 5.4);
      const out = band(pink(n, r, true), sr, 1500, 0.4, true);
      const rough = drift(n, sr, 22, r);
      return shape(out, (i) => 0.25 + 1.2 * rough[i]! ** 2);
    },
  },
  squeal: {
    lufs: -22,
    takes: 1,
    loop: true,
    make: (sr, r): Buf => squeal(sr, r, 5.2, 830),
  },
  /** A tyre that is held and dragged over the road: a rough roar with a hoarse tone in it. */
  skid: {
    lufs: -23,
    takes: 1,
    loop: true,
    half: true,
    make: (sr, r): Buf => {
      const n = seconds(sr, 5.1);
      const out = band(pink(n, r, true), sr, 720, 0.6, true);
      mix(out, band(white(n, r), sr, 1350, 2.2, true), 0, 0.5, true);
      mix(out, squeal(sr, r, 5.1, 410), 0, 0.22, true);
      // It grabs and lets go, some forty times a second and never evenly.
      const grabs = drift(n, sr, 38, r),
        slow = drift(n, sr, 2.2, r);
      return softClip(
        shape(out, (i) => (0.35 + 1.1 * grabs[i]!) * (0.75 + 0.4 * slow[i]!)),
        0.6,
      );
    },
  },
  /** Stones and soil that fly from under a sliding wheel. */
  gravel: {
    lufs: -26,
    takes: 1,
    loop: true,
    make: (sr, r): Buf => {
      const n = seconds(sr, 5.3);
      const out = band(pink(n, r, true), sr, 1150, 0.5, true);
      mix(out, low(pink(n, r, true), sr, 420, 0.7, true), 0, 0.8, true);
      const stones = drift(n, sr, 60, r),
        heaps = drift(n, sr, 5, r);
      return low(
        shape(
          out,
          (i) => (0.1 + 1.9 * stones[i]! ** 4) * (0.5 + 0.8 * heaps[i]!),
        ),
        sr,
        3200,
        0.7,
        true,
      );
    },
  },
  /** Air along the windows. */
  wind: {
    lufs: -30,
    takes: 1,
    loop: true,
    half: true,
    make: (sr, r): Buf => {
      const n = seconds(sr, 6.1);
      const out = band(pink(n, r, true), sr, 520, 0.45, true);
      const gusts = drift(n, sr, 0.9, r);
      return shape(out, (i) => 0.6 + 0.7 * gusts[i]!);
    },
  },
  /** A wheel goes over a kerb: tyre, spring and what lies loose in the car. */
  kerb: {
    lufs: -23,
    takes: 4,
    half: true,
    out: 0.05,
    make: (sr, r): Buf => {
      const out = buf(seconds(sr, 0.32));
      strike(
        out,
        sr,
        0,
        [
          [66 * range(r, 0.9, 1.12), 1, 0.11],
          [142 * range(r, 0.95, 1.05), 0.6, 0.08],
          [330, 0.22, 0.05],
          [900 * range(r, 0.8, 1.2), 0.06, 0.05],
        ],
        1,
        0.004,
      );
      mix(
        out,
        low(
          shape(white(seconds(sr, 0.12), r), attackDecay(sr, 0.002, 0.05)),
          sr,
          700,
        ),
        0,
        0.35,
      );
      return softClip(out, 0.6);
    },
  },
  /** The handbrake is pulled: a few teeth, quickly. */
  ratchet: {
    lufs: -31,
    takes: 3,
    out: 0.03,
    make: (sr, r): Buf => {
      const out = buf(seconds(sr, 0.3));
      const n = 5;
      for (let i = 0; i < n; i += 1)
        strike(
          out,
          sr,
          0.02 + i * range(r, 0.028, 0.036),
          [
            [1450 * range(r, 0.95, 1.05), 1, 0.012],
            [2900, 0.5, 0.008],
            [520, 0.5, 0.02],
          ],
          0.6 + 0.1 * i,
          0.0008,
        );
      return out;
    },
  },
  /** The sensor in the bumper: one short dry tone, always the same. */
  park: {
    lufs: -30,
    takes: 1,
    out: 0.01,
    make: (sr): Buf => {
      const n = seconds(sr, 0.075);
      const out = buf(n);
      for (let i = 0; i < n; i += 1)
        out[i] =
          Math.sin((TAU * 1180 * i) / sr) *
          Math.min(1, i / (0.004 * sr)) *
          Math.min(1, (n - i) / (0.012 * sr));
      return out;
    },
  },
  /** Brake pads at the end of a stop. */
  brakes: {
    lufs: -29,
    takes: 3,
    out: 0.08,
    make: (sr, r): Buf => {
      const n = seconds(sr, range(r, 0.35, 0.55));
      const f = range(r, 1900, 2500);
      const out = buf(n);
      let p = 0;
      for (let i = 0; i < n; i += 1) {
        p += (f * (1 - 0.05 * (i / n))) / sr;
        out[i] = Math.sin(TAU * p) + 0.3 * Math.sin(TAU * 2.01 * p);
      }
      mix(out, band(white(n, r), sr, f, 2), 0, 0.8);
      return shape(out, hump(n, 0.8));
    },
  },
  'horn-car': {
    lufs: -21,
    takes: 1,
    loop: true,
    make: (sr, r): Buf => horn(sr, r, [415, 522], 5.2, 1500),
  },
  'horn-van': {
    lufs: -21,
    takes: 1,
    loop: true,
    make: (sr, r): Buf => horn(sr, r, [350, 440], 5.2, 1250),
  },
  'horn-bike': {
    lufs: -24,
    takes: 1,
    loop: true,
    make: (sr, r): Buf => horn(sr, r, [545], 5.2, 2300),
  },
  /** A gear goes in. */
  gear: {
    lufs: -30,
    takes: 3,
    out: 0.03,
    make: (sr, r): Buf => {
      const out = buf(seconds(sr, 0.13));
      strike(
        out,
        sr,
        0,
        [
          [210, 1, 0.05],
          [540, 0.5, 0.04],
          [1250, range(r, 0.2, 0.4), 0.03],
        ],
        1,
        0.0016,
      );
      return out;
    },
  },
  'door-open': {
    lufs: -24,
    takes: 2,
    out: 0.05,
    make: (sr, r): Buf => {
      const out = buf(seconds(sr, 0.34));
      strike(out, sr, 0, FRAME, 0.6, 0.0007);
      strike(
        out,
        sr,
        0.05,
        [
          [190, 1, 0.07],
          [420, 0.4, 0.05],
        ],
        0.7,
        0.003,
      );
      const n = seconds(sr, 0.2);
      mix(
        out,
        shape(band(white(n, r), sr, 760, 3), hump(n)),
        seconds(sr, 0.09),
        0.18,
      );
      return out;
    },
  },
  'door-shut': {
    lufs: -19,
    takes: 3,
    out: 0.06,
    make: (sr, r): Buf => {
      const out = buf(seconds(sr, 0.42));
      strike(out, sr, 0, SHEET, 1, 0.005);
      strike(out, sr, range(r, 0.012, 0.02), FRAME, 0.25, 0.001);
      return low(out, sr, 3200);
    },
  },
  /** The side stand snaps up or down. */
  stand: {
    lufs: -24,
    takes: 2,
    out: 0.04,
    make: (sr): Buf => {
      const out = buf(seconds(sr, 0.3));
      strike(out, sr, 0, FRAME, 1, 0.0008);
      strike(out, sr, 0.07, FRAME, 0.35, 0.0012);
      return out;
    },
  },
  /** Bodywork meets something hard. */
  bump: {
    lufs: -15,
    takes: 5,
    out: 0.08,
    make: (sr, r): Buf => {
      const out = buf(seconds(sr, 0.6));
      strike(
        out,
        sr,
        0,
        SHEET.map(
          ([f, g, t]) => [f * range(r, 0.86, 1.14), g, t * 1.5] as const,
        ),
        1.2,
        0.006,
      );
      burst(out, sr, r, 0, 0.18, 'band', 700, 0.7, 0.4);
      const n = seconds(sr, 0.3);
      mix(
        out,
        shape(band(white(n, r), sr, 2600, 0.6), attackDecay(sr, 0.002, 0.16)),
        seconds(sr, 0.01),
        0.14,
      );
      return out;
    },
  },
  /** The same for a motorbike: tin and spokes. */
  clank: {
    lufs: -18,
    takes: 4,
    out: 0.08,
    make: (sr, r): Buf => {
      const out = buf(seconds(sr, 0.55));
      for (const [at, g] of [
        [0, 1],
        [range(r, 0.05, 0.08), 0.5],
        [range(r, 0.13, 0.19), 0.3],
      ] as const)
        strike(
          out,
          sr,
          at,
          FRAME.map(([f, a, t]) => [f * range(r, 0.85, 1.15), a, t] as const),
          g,
          0.0009,
        );
      return out;
    },
  },
  /** Springs and tyres come down after a kerb. */
  thud: {
    lufs: -21,
    takes: 3,
    half: true,
    out: 0.06,
    make: (sr, r): Buf => {
      const out = buf(seconds(sr, 0.35));
      strike(
        out,
        sr,
        0,
        [
          [58 * range(r, 0.9, 1.1), 1, 0.16],
          [118, 0.6, 0.12],
          [260, 0.25, 0.06],
        ],
        1,
        0.009,
      );
      return low(out, sr, 700);
    },
  },
  /** The alarm of a parked car: its horn, on and off. */
  alarm: {
    lufs: -24,
    takes: 1,
    loop: true,
    make: (sr, r): Buf => {
      const on = seconds(sr, 0.43);
      const tone = horn(sr, r, [470, 590], 0.43, 1900);
      shape(
        tone,
        (i) =>
          Math.min(1, i / (sr * 0.012)) * Math.min(1, (on - i) / (sr * 0.02)),
      );
      const out = buf(seconds(sr, 0.86 * 6));
      for (let k = 0; k < 6; k += 1) mix(out, tone, seconds(sr, 0.86 * k));
      return out;
    },
  },
  /** Loose tin that shakes with the engine. */
  rattle: {
    lufs: -30,
    takes: 1,
    loop: true,
    make: (sr, r): Buf => {
      const n = seconds(sr, 5.6),
        out = buf(n),
        taps = 99;
      for (let k = 0; k < taps; k += 1) {
        const tap = buf(seconds(sr, 0.09));
        strike(
          tap,
          sr,
          0,
          [
            [range(r, 230, 290), 1, 0.05],
            [range(r, 520, 640), 0.6, 0.035],
            [range(r, 1050, 1300), 0.25, 0.02],
          ],
          range(r, 0.3, 1),
          0.0022,
        );
        const at = Math.round(((k + range(r, -0.3, 0.3)) * n) / taps);
        mix(out, tap, (at + n) % n, 1, true);
      }
      return low(out, sr, 1800, 0.7, true);
    },
  },
  /** A fire that has taken hold: a low roar, and it crackles. */
  fire: {
    lufs: -25,
    takes: 1,
    loop: true,
    make: (sr, r): Buf => {
      const n = seconds(sr, 6.8);
      const out = low(pink(n, r, true), sr, 420, 0.7, true);
      const gusts = drift(n, sr, 2.6, r);
      shape(out, (i) => 0.55 + 0.9 * gusts[i]!);
      for (let k = 0; k < 90; k += 1) {
        const long = seconds(sr, range(r, 0.012, 0.05));
        const snap = shape(
          band(white(long, r), sr, range(r, 500, 1500), 0.9),
          attackDecay(sr, 0.0015, range(r, 0.006, 0.02)),
        );
        mix(out, snap, Math.floor(r() * n), range(r, 0.3, 1.6), true);
      }
      return low(out, sr, 2400, 0.7, true);
    },
  },
  /** Get out! Short and clear, not shrill. */
  beep: {
    lufs: -23,
    takes: 1,
    out: 0.03,
    make: (sr): Buf => {
      const n = seconds(sr, 0.13),
        out = buf(n);
      for (let i = 0; i < n; i += 1) {
        const t = i / sr;
        out[i] =
          (Math.sin(TAU * 880 * t) + 0.22 * Math.sin(TAU * 1760 * t)) *
          Math.min(1, t * 160) *
          Math.min(1, (n - i) / (sr * 0.03));
      }
      return out;
    },
  },
  /** The tank goes: a deep push, a roll after it, and pieces that come down. */
  blast: {
    lufs: -13,
    takes: 2,
    out: 0.4,
    make: (sr, r): Buf => {
      const n = seconds(sr, 2.6),
        out = buf(n);
      let phase = 0;
      for (let i = 0; i < n; i += 1) {
        const t = i / sr;
        phase += (34 + 62 * Math.exp(-t * 9)) / sr;
        out[i] =
          Math.sin(TAU * phase) *
          Math.min(1, t * 240) *
          Math.exp(-t * 4.2) *
          1.3;
      }
      const roll = shape(
        low(pink(n, r), sr, 620, 0.7),
        attackDecay(sr, 0.006, 1.5),
      );
      mix(out, roll, 0, 1.5);
      const push = seconds(sr, 0.3);
      mix(
        out,
        shape(band(white(push, r), sr, 900, 0.5), attackDecay(sr, 0.002, 0.13)),
        0,
        0.7,
      );
      for (let k = 0; k < 7; k += 1)
        strike(
          out,
          sr,
          range(r, 0.6, 1.8),
          SHEET.map(([f, g, t]) => [f * range(r, 1.2, 2), g, t * 0.6] as const),
          range(r, 0.05, 0.16),
          0.003,
        );
      return softClip(low(out, sr, 3000), 0.7);
    },
  },
  /** Bodywork that folds, under the bump of a hard hit. */
  crunch: {
    lufs: -18,
    takes: 4,
    out: 0.08,
    make: (sr, r): Buf => {
      const out = buf(seconds(sr, 0.7));
      // Many small folds, close together at first.
      for (let k = 0; k < 16; k += 1)
        strike(
          out,
          sr,
          0.42 * (k / 16) ** 1.7 + range(r, 0, 0.015),
          SHEET.map(
            ([f, g, t]) => [f * range(r, 0.9, 2.1), g, t * 0.35] as const,
          ),
          (1 - k / 18) * range(r, 0.4, 1),
          0.003,
        );
      const n = seconds(sr, 0.4);
      mix(
        out,
        shape(band(pink(n, r), sr, 620, 0.6), attackDecay(sr, 0.004, 0.16)),
        0,
        0.8,
      );
      return low(out, sr, 2300);
    },
  },
  /** Safety glass: it breaks into crumbs, a soft rush and not a high ring. */
  window: {
    lufs: -23,
    takes: 3,
    out: 0.1,
    make: (sr, r): Buf => {
      const out = buf(seconds(sr, 0.8));
      const n = seconds(sr, 0.3);
      mix(
        out,
        shape(band(white(n, r), sr, 1500, 0.6), attackDecay(sr, 0.002, 0.07)),
        0,
        1,
      );
      for (let k = 0; k < 42; k += 1) {
        const f = range(r, 1300, 2300);
        strike(
          out,
          sr,
          0.02 + 0.6 * r() ** 2,
          [
            [f, 1, 0.02],
            [f * 1.47, 0.3, 0.012],
          ],
          range(r, 0.04, 0.2),
          0.001,
        );
      }
      return low(out, sr, 2800);
    },
  },
  /** "Oye!" of a man and of a woman, and other short calls. */
  'oye-m': {
    lufs: -18,
    takes: 4,
    out: 0.05,
    make: (sr, r): Buf => {
      const p = range(r, 0.9, 1.12);
      return call(sr, r, {
        long: range(r, 0.42, 0.6),
        pitch: [165 * p, 235 * p, 225 * p, 150 * p],
        mouth: [OH, OH, EE, EH, EH],
        breath: 0.12,
      });
    },
  },
  'oye-f': {
    lufs: -19,
    takes: 4,
    out: 0.05,
    make: (sr, r): Buf => {
      const p = range(r, 0.92, 1.1);
      const m = [OH, OH, EE, EH, EH].map((v) => higher(v, 1.15));
      return call(sr, r, {
        long: range(r, 0.4, 0.55),
        pitch: [270 * p, 390 * p, 370 * p, 255 * p],
        mouth: m,
        breath: 0.18,
      });
    },
  },
  'aah-m': {
    lufs: -18,
    takes: 3,
    out: 0.05,
    make: (sr, r): Buf => {
      const p = range(r, 0.92, 1.15);
      return call(sr, r, {
        long: range(r, 0.3, 0.42),
        pitch: [200 * p, 285 * p, 210 * p],
        mouth: [EH, AH, AH],
        breath: 0.2,
      });
    },
  },
  'aah-f': {
    lufs: -19,
    takes: 3,
    out: 0.05,
    make: (sr, r): Buf => {
      const p = range(r, 0.92, 1.12);
      return call(sr, r, {
        long: range(r, 0.32, 0.45),
        pitch: [340 * p, 520 * p, 420 * p],
        mouth: [EH, AH, AH].map((v) => higher(v, 1.16)),
        breath: 0.2,
      });
    },
  },
} satisfies Recipes;
