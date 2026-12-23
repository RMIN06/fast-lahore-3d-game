import {
  band,
  biquad,
  blur,
  buf,
  burst,
  db,
  drift,
  grains,
  high,
  hump,
  low,
  mix,
  pick,
  pink,
  range,
  run,
  seconds,
  shape,
  spinner,
  strike,
  sweep,
  TAU,
  vary,
  white,
} from './audio-dsp';
import type { Buf, Mode, Rng } from './audio-dsp';
import type { Surface } from '../systems/audio';

// Indoor places, the cafe, and everything the player's own body does:
// footsteps by surface, cloth, landing. All synthesised (own work).

// ---- people far enough away to be only a murmur ----

/** Two throat resonances of a few open vowels (Hz). */
const VOWELS = [
  [720, 1180],
  [560, 1750],
  [430, 2050],
  [500, 950],
  [360, 820],
  [640, 1400],
] as const;

/**
 * A crowd heard as a crowd: many overlapping talkers, each only a buzz with
 * moving resonances and speech rhythm, blurred by the room until no word and
 * no single voice can be picked out. Loop.
 */
export function murmur(
  sr: number,
  r: Rng,
  length: number,
  talkers: number,
  bright: number,
): Buf {
  const n = seconds(sr, length);
  const out = buf(n);
  for (let k = 0; k < talkers; k += 1) {
    const f0 = r() < 0.6 ? range(r, 98, 148) : range(r, 175, 235);
    const near = Math.pow(r(), 1.6);
    const gain = 0.25 + 0.75 * near;
    let t = r() * length;
    const end = t + length * 0.94;
    while (t < end) {
      // One breath group of syllables, then a pause to listen.
      const syllables = 4 + Math.floor(r() * 11);
      const tune = range(r, 0.9, 1.15);
      for (let s = 0; s < syllables && t < end; s += 1) {
        const len = range(r, 0.09, 0.24);
        const m = seconds(sr, len);
        const [a1, a2] = pick(r, VOWELS),
          [b1, b2] = pick(r, VOWELS);
        const x = buf(m);
        let ph = r();
        const step =
          (f0 * tune * (1.12 - (0.28 * s) / syllables) * range(r, 0.95, 1.06)) /
          sr;
        let lp = 0;
        for (let i = 0; i < m; i += 1) {
          ph += step * (1 + 0.012 * Math.sin((TAU * i * 5.2) / sr));
          if (ph >= 1) ph -= 1;
          // Buzz of the throat, softened, plus some breath.
          const saw = 2 * ph - 1;
          lp += (saw - lp) * 0.32;
          x[i] = lp + (r() * 2 - 1) * 0.05;
        }
        const y = new Float32Array(x);
        sweep(x, sr, 'band', (i) => a1 + ((b1 - a1) * i) / m, 4.5);
        sweep(y, sr, 'band', (i) => a2 + ((b2 - a2) * i) / m, 6);
        mix(x, y, 0, 0.55 * bright * (0.4 + near));
        shape(x, hump(m, 0.8));
        mix(out, x, (t % length) * sr, gain * range(r, 0.45, 1), true);
        // Now and then a soft consonant.
        if (r() < 0.3) {
          const c = band(
            white(seconds(sr, 0.05), r),
            sr,
            range(r, 2600, 4600),
            1.2,
          );
          shape(c, hump(c.length, 1.4));
          mix(out, c, (t % length) * sr, 0.07 * gain * bright, true);
        }
        t += len * range(r, 0.85, 1.2);
      }
      t += range(r, 0.3, 2.4);
    }
  }
  high(out, sr, 160, 0.7, true);
  low(out, sr, 1600 + 2200 * bright, 0.6, true);
  return blur(out, sr, 1.1, 0.62, 0.4, true);
}

// ---- crockery and furniture ----

const PORCELAIN: Mode[] = [
  [2150, 0.8, 0.11],
  [3480, 1, 0.09],
  [5230, 0.7, 0.07],
  [7420, 0.45, 0.045],
  [9800, 0.25, 0.03],
];
const GLASS: Mode[] = [
  [2720, 0.7, 0.2],
  [4460, 1, 0.16],
  [6890, 0.6, 0.1],
  [9300, 0.3, 0.06],
];
const STEEL: Mode[] = [
  [610, 0.35, 0.35],
  [1130, 0.6, 0.4],
  [1870, 0.8, 0.32],
  [2690, 1, 0.28],
  [3950, 0.7, 0.2],
  [5700, 0.4, 0.13],
];

/** Cup set on its saucer. */
export function cup(sr: number, r: Rng): Buf {
  const out = buf(seconds(sr, 0.45));
  const size = range(r, 0.88, 1.15);
  const modes = PORCELAIN.map(([f, g, t]): Mode => [f * size, g, t]);
  let t = 0.004,
    g = 1;
  const taps = 2 + Math.floor(r() * 3);
  for (let i = 0; i < taps; i += 1) {
    strike(out, sr, t, vary(modes, r), g, 0.0003);
    t += range(r, 0.018, 0.06) * (1 - i * 0.15);
    g *= range(r, 0.35, 0.65);
  }
  strike(out, sr, 0.005, [[310, 0.25, 0.05]], 1, 0.002);
  return out;
}

/** Tea stirred in a glass: a run of small rings. */
export function spoon(sr: number, r: Rng): Buf {
  const taps = 7 + Math.floor(r() * 6);
  const out = buf(seconds(sr, 0.4 + taps * 0.17));
  const modes = GLASS.map(([f, g, t]): Mode => [
    f * range(r, 0.98, 1.02),
    g,
    t * 0.7,
  ]);
  let t = 0.01;
  for (let i = 0; i < taps; i += 1) {
    strike(out, sr, t, vary(modes, r, 0.012), range(r, 0.3, 1), 0.00025);
    t += range(r, 0.12, 0.19);
  }
  return out;
}

/** Plates stacked. */
export function plates(sr: number, r: Rng): Buf {
  const out = buf(seconds(sr, 0.7));
  let t = 0.004;
  for (let i = 0; i < 4 + Math.floor(r() * 3); i += 1) {
    const k = range(r, 0.45, 0.62);
    const modes = PORCELAIN.map(([f, g, d]): Mode => [f * k, g, d * 1.2]);
    strike(out, sr, t, vary(modes, r), range(r, 0.4, 1), 0.0004);
    strike(out, sr, t, [[240, 0.4, 0.04]], 1, 0.002);
    t += range(r, 0.03, 0.16);
  }
  return out;
}

/** Steel tray or pan put down in the kitchen. */
export function tray(sr: number, r: Rng): Buf {
  const out = buf(seconds(sr, 0.8));
  const k = range(r, 0.8, 1.2);
  const modes = STEEL.map(([f, g, t]): Mode => [f * k, g, t]);
  let t = 0.004,
    g = 1;
  for (let i = 0; i < 4; i += 1) {
    strike(out, sr, t, vary(modes, r), g, 0.0006);
    t += range(r, 0.03, 0.09) * (1 - i * 0.18);
    g *= 0.55;
  }
  return low(out, sr, 6500);
}

/** Plastic or metal chair pushed back over tiles: stick and slip. */
export function chair(sr: number, r: Rng): Buf {
  const length = range(r, 0.35, 0.7);
  const out = buf(seconds(sr, length + 0.25));
  const legs = vary(
    [
      [310, 0.7, 0.03],
      [640, 1, 0.025],
      [1180, 0.8, 0.02],
      [2350, 0.5, 0.012],
    ],
    r,
    0.12,
  );
  let t = 0.01;
  while (t < length) {
    const u = t / length;
    strike(
      out,
      sr,
      t,
      legs,
      range(r, 0.3, 1) * Math.sin(Math.PI * u) ** 0.6,
      0.0007,
    );
    t += 1 / (range(r, 75, 120) * (0.8 + 0.5 * u));
  }
  burst(out, sr, r, 0, length, 'band', 1900, 0.6, 0.25, length * 0.3);
  strike(out, sr, length + 0.03, vary(legs, r), 0.8, 0.0015);
  return out;
}

/** Frying at the food counters: hiss and crackle (loop). */
export function sizzle(sr: number, r: Rng): Buf {
  const length = 7;
  const n = seconds(sr, length);
  const heat = drift(n, sr, 1.2, r);
  const out = high(white(n, r), sr, 2600, 0.6, true);
  low(out, sr, 8200, 0.6, true);
  shape(out, (i) => 0.1 * (0.5 + heat[i]!));
  return grains(
    out,
    sr,
    r,
    0,
    length,
    (t) => 60 + 420 * heat[Math.min(n - 1, Math.floor(t * sr))]!,
    { f: [2200, 9500], length: [0.0008, 0.005], gain: 0.8 },
    true,
  );
}

// ---- rooms ----

/** Air of a closed room, with a trace of mains hum (stereo loop, half rate). */
export function roomTone(sr: number, r: Rng, bright: number): Buf[] {
  const n = seconds(sr, 13);
  const hum = Math.round((100 * n) / sr);
  const side = () => {
    const x = low(pink(n, r, true), sr, 300 + 500 * bright, 0.5, true);
    high(x, sr, 85, 0.7, true);
    // Air from the vents.
    const vents = band(pink(n, r, true), sr, 750 + 500 * bright, 0.4, true);
    mix(x, vents, 0, 0.75 + 0.25 * bright, true);
    const slow = drift(n, sr, 0.25, r);
    shape(x, (i) => 0.75 + 0.5 * slow[i]!);
    for (let i = 0; i < n; i += 1)
      x[i] =
        x[i]! +
        0.012 *
          (Math.sin((TAU * hum * i) / n) +
            0.35 * Math.sin((TAU * hum * 2 * i) / n + 1) +
            0.2 * Math.sin((TAU * hum * 3 * i) / n + 2));
    return x;
  };
  return [side(), side()];
}

/** Reading-room hush: the softest air, a little brighter than a bare room. */
export function hushTone(sr: number, r: Rng): Buf[] {
  const n = seconds(sr, 15);
  const side = () => {
    const x = low(pink(n, r, true), sr, 420, 0.5, true);
    high(x, sr, 90, 0.7, true);
    const air = band(pink(n, r, true), sr, 2300, 0.4, true);
    const slow = drift(n, sr, 0.3, r);
    return mix(
      shape(x, (i) => 0.7 + 0.6 * slow[i]!),
      shape(air, (i) => 0.75 * (0.6 + 0.8 * slow[(i + 5000) % n]!)),
    );
  };
  return [side(), side()];
}

/** Three-blade ceiling fan: a soft beat of air and a faint tick (loop). */
export function ceilingFan(sr: number, r: Rng): Buf {
  const turns = 31; // whole turns in the loop
  const length = turns / 3.9;
  const n = seconds(sr, length);
  const out = band(pink(n, r, true), sr, 260, 0.5, true);
  const airy = band(pink(n, r, true), sr, 1250, 0.5, true);
  const wobble = drift(n, sr, 0.4, r);
  for (let i = 0; i < n; i += 1) {
    const turn = (i / n) * turns;
    const blade = 0.5 + 0.5 * Math.cos(TAU * turn * 3);
    const heavy = 1 + 0.16 * Math.cos(TAU * turn);
    const e = (0.55 + 0.75 * blade * blade) * heavy * (0.85 + 0.3 * wobble[i]!);
    out[i] = out[i]! * e + airy[i]! * 0.28 * e * blade;
  }
  for (let k = 0; k < turns; k += 1)
    strike(
      out,
      sr,
      (k / turns) * length + range(r, 0, 0.004),
      [
        [760, 0.02, 0.03],
        [1900, 0.012, 0.02],
      ],
      range(r, 0.3, 1),
      0.001,
      true,
    );
  return out;
}

/** A computer lab: many small fans, never quite in step (stereo loop). */
export function labFans(sr: number, r: Rng): Buf[] {
  const n = seconds(sr, 12);
  const l = band(pink(n, r, true), sr, 760, 0.35, true),
    right = band(pink(n, r, true), sr, 760, 0.35, true);
  for (let k = 0; k < 14; k += 1) {
    const f = range(r, 148, 262);
    const pan = r();
    const g = range(r, 0.006, 0.022);
    const c1 = Math.round((f * n) / sr);
    const cs = [c1, c1 * 2 + Math.round(r() * 3), c1 * 3];
    const s1 = spinner(cs[0]!, n, r() * TAU),
      s2 = spinner(cs[1]!, n, r() * TAU),
      s3 = spinner(cs[2]!, n, r() * TAU);
    const life = drift(n, sr, 0.5, r);
    const a = Math.cos((pan * Math.PI) / 2),
      b = Math.sin((pan * Math.PI) / 2);
    for (let i = 0; i < n; i += 1) {
      const y = g * (0.6 + 0.8 * life[i]!) * (s1() + 0.5 * s2() + 0.22 * s3());
      l[i] = l[i]! + y * a;
      right[i] = right[i]! + y * b;
    }
  }
  return [l, right];
}

/** Split AC outdoor unit or a fridge: motor hum and moving air (loop). */
export function acUnit(sr: number, r: Rng): Buf {
  const n = seconds(sr, 9);
  const out = band(pink(n, r, true), sr, 420, 0.4, true);
  const slow = drift(n, sr, 0.6, r);
  const f = Math.round((50 * n) / sr);
  const fan = Math.round((14.6 * n) / sr);
  for (let i = 0; i < n; i += 1) {
    const x = (TAU * i) / n;
    const hum =
      0.1 * Math.sin(2 * f * x) +
      0.05 * Math.sin(4 * f * x + 1) +
      0.03 * Math.sin(6 * f * x + 2) +
      0.02 * Math.sin(3 * f * x + 0.5);
    out[i] = out[i]! * (0.8 + 0.18 * Math.sin(fan * x) + 0.25 * slow[i]!) + hum;
  }
  return out;
}

/** A page turned: paper bends, slides and settles. */
export function page(sr: number, r: Rng): Buf {
  const length = range(r, 0.32, 0.55);
  const out = buf(seconds(sr, length + 0.1));
  const x = pink(seconds(sr, length), r);
  sweep(
    x,
    sr,
    'band',
    (i) => 1500 + 3600 * Math.sin((Math.PI * i) / x.length),
    0.7,
  );
  const flut = drift(x.length, sr, 28, r);
  shape(x, (i) => hump(x.length, 1.3)(i) * (0.25 + 1.3 * flut[i]!));
  mix(out, x);
  return grains(out, sr, r, 0, length, () => 260, {
    f: [2200, 9000],
    length: [0.0008, 0.004],
    gain: 0.5,
  });
}

/** A book laid on a wooden table. */
export function book(sr: number, r: Rng): Buf {
  const out = buf(seconds(sr, 0.4));
  strike(
    out,
    sr,
    0.004,
    vary(
      [
        [96, 1, 0.12],
        [182, 0.7, 0.08],
        [330, 0.4, 0.05],
        [610, 0.2, 0.03],
      ],
      r,
      0.08,
    ),
    1,
    0.004,
  );
  burst(out, sr, r, 0.002, 0.09, 'low', 1500, 0.7, 0.35);
  return burst(out, sr, r, 0.05, 0.16, 'band', 2600, 0.7, 0.05, 0.03);
}

/** A short run on a computer keyboard. */
export function keys(sr: number, r: Rng): Buf {
  const count = 5 + Math.floor(r() * 13);
  const out = buf(seconds(sr, 0.3 + count * 0.2));
  let t = 0.01;
  for (let i = 0; i < count; i += 1) {
    const wide = r() < 0.14; // space bar
    const g = range(r, 0.5, 1);
    for (const [at, k] of [
      [0, 1],
      [range(r, 0.055, 0.085), 0.45],
    ] as const) {
      strike(
        out,
        sr,
        t + at,
        vary(
          [
            [wide ? 240 : 380, 0.12, 0.016],
            [wide ? 820 : 1350, 0.5, 0.012],
            [2900, 0.8, 0.008],
            [4700, 0.6, 0.005],
          ],
          r,
          0.12,
        ),
        g * k,
        0.0006,
      );
      burst(out, sr, r, t + at, 0.008, 'high', 2800, 0.7, 0.12 * g * k, 0.0003);
    }
    t += r() < 0.12 ? range(r, 0.3, 0.5) : range(r, 0.085, 0.19);
  }
  return out;
}

/** Wooden seat or desk gives a little. */
export function creak(sr: number, r: Rng): Buf {
  const length = range(r, 0.25, 0.6);
  const out = buf(seconds(sr, length + 0.15));
  const wood = vary(
    [
      [420, 0.6, 0.025],
      [870, 1, 0.02],
      [1540, 0.7, 0.014],
      [2600, 0.35, 0.008],
    ],
    r,
    0.15,
  );
  const f0 = range(r, 26, 48),
    bend = range(r, 0.7, 1.8);
  let t = 0.01;
  while (t < length) {
    const u = t / length;
    strike(out, sr, t, wood, Math.sin(Math.PI * u) * range(r, 0.5, 1), 0.0008);
    t += (1 + 0.25 * (r() - 0.5)) / (f0 * (1 + (bend - 1) * u));
  }
  return out;
}

// ---- footsteps ----

interface Ground {
  /** Ring of the ground itself under a heel. */
  modes: Mode[];
  /** Weight of the body coming down. */
  body: number;
  /** Contact time: long on soft ground. */
  contact: number;
  /** Broad click of the sole: filter centre (Hz) and loudness. */
  click: readonly [number, number];
  /** Loose grit or blades: grains per second at the peak, range, loudness, length. */
  grit?: {
    rate: number;
    f: readonly [number, number];
    gain: number;
    spread: number;
  };
  /** Sole rolling over the ground: centre (Hz) and loudness. */
  roll: readonly [number, number];
}

const GROUND: Record<Surface, Ground> = {
  grass: {
    modes: [
      [88, 0.8, 0.07],
      [150, 0.4, 0.05],
    ],
    body: 0.6,
    contact: 0.012,
    click: [900, 0.05],
    grit: { rate: 620, f: [850, 5200], gain: 0.5, spread: 0.2 },
    roll: [2300, 0.16],
  },
  paving: {
    modes: [
      [410, 0.32, 0.03],
      [790, 0.36, 0.024],
      [1420, 0.32, 0.018],
      [2380, 0.2, 0.012],
    ],
    body: 0.7,
    contact: 0.0016,
    click: [2100, 0.3],
    grit: { rate: 330, f: [2000, 7000], gain: 0.22, spread: 0.11 },
    roll: [1500, 0.08],
  },
  tile: {
    modes: [
      [520, 0.2, 0.03],
      [1080, 0.42, 0.034],
      [2240, 0.42, 0.026],
      [3820, 0.26, 0.017],
      [5900, 0.12, 0.01],
    ],
    body: 0.55,
    contact: 0.0009,
    click: [3000, 0.34],
    roll: [2600, 0.04],
  },
  stairs: {
    modes: [
      [172, 0.55, 0.07],
      [330, 0.42, 0.05],
      [860, 0.36, 0.03],
      [1720, 0.3, 0.02],
      [3100, 0.16, 0.012],
    ],
    body: 0.9,
    contact: 0.0012,
    click: [2400, 0.3],
    grit: { rate: 90, f: [2600, 7500], gain: 0.2, spread: 0.07 },
    roll: [2000, 0.05],
  },
  carpet: {
    modes: [
      [98, 0.5, 0.07],
      [176, 0.5, 0.05],
      [320, 0.2, 0.03],
    ],
    body: 0.8,
    contact: 0.011,
    click: [480, 0.34],
    grit: { rate: 120, f: [900, 3000], gain: 0.12, spread: 0.12 },
    roll: [1100, 0.07],
  },
  asphalt: {
    modes: [
      [300, 0.3, 0.022],
      [640, 0.34, 0.018],
      [1250, 0.24, 0.012],
    ],
    body: 0.75,
    contact: 0.002,
    click: [1600, 0.28],
    grit: { rate: 480, f: [1600, 6200], gain: 0.2, spread: 0.13 },
    roll: [1300, 0.11],
  },
  clay: {
    modes: [
      [120, 0.7, 0.05],
      [260, 0.36, 0.03],
    ],
    body: 0.7,
    contact: 0.006,
    click: [800, 0.14],
    grit: { rate: 380, f: [1200, 5200], gain: 0.3, spread: 0.15 },
    roll: [1200, 0.12],
  },
};

/**
 * One footfall: the heel comes down, the sole rolls, the toe follows. Running
 * lands flatter and harder with heel and toe almost together.
 */
export function step(sr: number, r: Rng, surface: Surface, runs: boolean): Buf {
  const g = GROUND[surface];
  const out = buf(seconds(sr, runs ? 0.34 : 0.46));
  const heel = 0.006;
  const toe = heel + (runs ? range(r, 0.028, 0.048) : range(r, 0.1, 0.145));
  const hard = runs ? 1.25 : 1;
  const foot = (at: number, gain: number) => {
    // Body weight through the leg: felt more than heard.
    strike(
      out,
      sr,
      at,
      vary(
        [
          [68, 0.7, 0.07],
          [118, 0.6, 0.05],
          [205, 0.3, 0.035],
        ],
        r,
        0.12,
      ),
      0.34 * g.body * gain * hard,
      0.007,
    );
    strike(out, sr, at, vary(g.modes, r, 0.07), gain, g.contact / hard);
    burst(
      out,
      sr,
      r,
      at,
      0.014 + g.contact * 3,
      'band',
      g.click[0] * range(r, 0.85, 1.15),
      0.6,
      g.click[1] * gain,
      0.0004 + g.contact * 0.4,
    );
    if (g.grit) {
      const { rate, f, spread } = g.grit;
      const from = Math.max(0, at - 0.004);
      grains(
        out,
        sr,
        r,
        from,
        from + spread,
        (t) =>
          rate *
          Math.exp((-3 * (t - from)) / spread) *
          Math.min(1, (t - from) / 0.006 + 0.1),
        {
          f,
          length: [0.001, surface === 'grass' ? 0.011 : 0.004],
          gain: g.grit.gain * gain * hard,
        },
      );
    }
  };
  foot(heel, range(r, 0.85, 1));
  // The sole rolls from heel to toe.
  const rollN = seconds(sr, toe - heel + 0.06);
  const roll = band(pink(rollN, r), sr, g.roll[0] * range(r, 0.8, 1.2), 0.6);
  shape(roll, hump(rollN, 1.5));
  mix(out, roll, heel * sr, g.roll[1] * 4);
  foot(toe, range(r, 0.38, 0.6) * (surface === 'stairs' ? 1.4 : 1));
  if (runs && g.grit)
    // Push-off throws grit backwards.
    burst(
      out,
      sr,
      r,
      toe + 0.03,
      0.09,
      'band',
      g.roll[0] * 1.4,
      0.6,
      g.roll[1] * 1.3,
      0.02,
    );
  return high(out, sr, 38);
}

/** Cloth moving with a step (or a whole-body movement when `long`). */
export function cloth(sr: number, r: Rng, long: boolean): Buf {
  const length = long ? range(r, 0.35, 0.5) : range(r, 0.16, 0.26);
  const n = seconds(sr, length);
  const x = pink(n, r);
  const c = range(r, 900, 1700);
  sweep(
    x,
    sr,
    'band',
    (i) => c * (0.8 + 0.7 * Math.sin((Math.PI * i) / n)),
    0.6,
  );
  const rub = drift(n, sr, 22, r);
  shape(x, (i) => hump(n, 1.4)(i) * (0.35 + rub[i]!));
  return grains(x, sr, r, 0.02, length * 0.8, () => 90, {
    f: [2000, 6000],
    length: [0.001, 0.004],
    gain: 0.12,
  });
}

/** Both feet down after a jump. The surface step is played on top of it. */
export function landing(sr: number, r: Rng): Buf {
  const out = buf(seconds(sr, 0.5));
  for (const [at, g] of [
    [0.004, 1],
    [range(r, 0.02, 0.045), 0.75],
  ] as const)
    strike(
      out,
      sr,
      at,
      vary(
        [
          [54, 1, 0.16],
          [88, 0.8, 0.11],
          [160, 0.4, 0.06],
        ],
        r,
      ),
      g,
      0.009,
    );
  burst(out, sr, r, 0.003, 0.08, 'low', 600, 0.7, 0.35, 0.002);
  mix(out, cloth(sr, r, true), 0.03 * sr, 0.3);
  return out;
}

/** Weight settles on a chair or bench. */
export function sit(sr: number, r: Rng): Buf {
  const out = buf(seconds(sr, 0.8));
  mix(out, cloth(sr, r, true), 0, 0.5);
  strike(
    out,
    sr,
    0.2,
    vary(
      [
        [110, 1, 0.09],
        [210, 0.5, 0.06],
        [430, 0.25, 0.035],
      ],
      r,
    ),
    0.8,
    0.01,
  );
  return mix(out, creak(sr, r), 0.24 * sr, 0.12);
}

// ---- doors ----

const PANEL: Mode[] = [
  [82, 0.42, 0.17],
  [138, 0.8, 0.15],
  [221, 0.9, 0.12],
  [352, 0.7, 0.08],
  [604, 0.5, 0.05],
  [990, 0.3, 0.03],
  [1720, 0.15, 0.018],
];
const LATCH: Mode[] = [
  [1240, 0.6, 0.03],
  [2130, 1, 0.026],
  [3380, 0.8, 0.02],
  [5200, 0.5, 0.012],
];

const latch = (out: Buf, sr: number, r: Rng, at: number, g: number) => {
  strike(out, sr, at, vary(LATCH, r), g, 0.0003);
  strike(
    out,
    sr,
    at + range(r, 0.012, 0.03),
    vary(LATCH, r, 0.1),
    g * 0.6,
    0.0003,
  );
  strike(out, sr, at, vary(PANEL, r), g * 0.25, 0.002);
};

/** Dry hinge: slow stick-slip through the wooden leaf. */
const hinge = (
  out: Buf,
  sr: number,
  r: Rng,
  from: number,
  to: number,
  g: number,
) => {
  const wood = vary(
    [
      [380, 0.5, 0.03],
      [710, 1, 0.026],
      [1260, 0.8, 0.018],
      [2150, 0.4, 0.01],
    ],
    r,
    0.1,
  );
  const f0 = range(r, 38, 62);
  let t = from;
  while (t < to) {
    const u = (t - from) / (to - from);
    strike(
      out,
      sr,
      t,
      wood,
      g * Math.pow(Math.sin(Math.PI * u), 1.3) * range(r, 0.6, 1),
      0.0009,
    );
    t += (1 + 0.12 * (r() - 0.5)) / (f0 * (0.75 + 0.7 * u));
  }
};

/** Handle, latch, hinge and the air the leaf moves. */
export function doorOpen(sr: number, r: Rng): Buf {
  const out = buf(seconds(sr, 0.95));
  latch(out, sr, r, 0.008, 1);
  hinge(out, sr, r, 0.12, range(r, 0.42, 0.62), 0.09);
  const air = low(pink(seconds(sr, 0.6), r), sr, 420);
  mix(out, shape(air, hump(air.length, 1.5)), 0.08 * sr, 0.5);
  strike(out, sr, range(r, 0.6, 0.66), vary(PANEL, r), 0.12, 0.004);
  return out;
}

/** The leaf swings (0.6 s, as drawn), thuds into its frame and latches. */
export function doorClose(sr: number, r: Rng): Buf {
  const out = buf(seconds(sr, 1.35));
  hinge(out, sr, r, 0.03, range(r, 0.3, 0.42), 0.05);
  const air = low(pink(seconds(sr, 0.6), r), sr, 380);
  mix(
    out,
    shape(air, (i) => Math.pow(i / air.length, 2)),
    0,
    0.45,
  );
  const at = 0.575;
  strike(out, sr, at, vary(PANEL, r), 1, 0.0015);
  strike(out, sr, at + 0.011, vary(PANEL, r, 0.1), 0.4, 0.003);
  burst(out, sr, r, at, 0.05, 'band', 1100, 0.6, 0.28, 0.0008);
  latch(out, sr, r, at + 0.014, 0.4);
  return out;
}

// ---- bell and chime ----

/** Electric school bell: a small hammer on a steel gong, 13 times a second. */
export function classBell(sr: number, r: Rng): Buf {
  const out = buf(seconds(sr, 4.4));
  const gong: Mode[] = [
    [712, 0.5, 1.5],
    [1127, 0.8, 1.25],
    [1693, 1, 1.0],
    [2391, 0.75, 0.75],
    [3214, 0.5, 0.5],
    [4480, 0.25, 0.3],
  ];
  let t = 0.01;
  while (t < 2.5) {
    strike(out, sr, t, gong, range(r, 0.8, 1), 0.0005);
    burst(out, sr, r, t, 0.012, 'band', 2600, 0.8, 0.12, 0.0005);
    t += 1 / range(r, 12.6, 13.6);
  }
  run(out, biquad('shelf', sr, 5000, 0.7, -8));
  return out;
}

/** The Jummah chime: three calm tones of a long metal tube. Not a voice. */
export function jummahChime(sr: number, r: Rng): Buf {
  const out = buf(seconds(sr, 8.5));
  [392, 330, 294].forEach((f, i) => {
    const at = 0.01 + i * 1.35;
    const g = db(-1.5 * i);
    // Pairs a fraction of a hertz apart give a tube its slow shimmer.
    for (const [k, level, t60] of [
      [0.5, 0.18, 5],
      [1, 1, 5.2],
      [2.01, 0.42, 3.4],
      [2.76, 0.2, 2],
      [3.76, 0.13, 1.3],
      [5.4, 0.06, 0.7],
    ] as const)
      strike(
        out,
        sr,
        at,
        [
          [f * k - 0.22, level * 0.55, t60],
          [f * k + 0.24, level * 0.45, t60 * 0.94],
        ],
        g,
        0.0045,
      );
    burst(out, sr, r, at, 0.03, 'band', 900, 0.7, 0.04, 0.003);
  });
  return out;
}

/** Any soft handling noise on its own envelope (used by the phone and map). */
export function rustle(
  sr: number,
  r: Rng,
  length: number,
  f: readonly [number, number],
  crackle: number,
): Buf {
  const n = seconds(sr, length);
  const x = sweep(
    pink(n, r),
    sr,
    'band',
    (i) => f[0] + (f[1] - f[0]) * Math.sin((Math.PI * i) / n),
    0.6,
  );
  const rub = drift(n, sr, 18, r);
  shape(x, (i) => hump(n, 1.2)(i) * (0.2 + 1.2 * rub[i]!));
  return grains(x, sr, r, 0, length * 0.9, () => crackle, {
    f: [1500, 8000],
    length: [0.001, 0.006],
    gain: 0.5,
  });
}

/** Wooden bar (marimba): the friendly tone of the interface. */
export const bar = (
  out: Buf,
  sr: number,
  at: number,
  f: number,
  g: number,
  ring = 0.45,
) =>
  strike(
    out,
    sr,
    at,
    [
      [f, 1, ring],
      [f * 3.93, 0.22, ring * 0.3],
      [f * 9.2, 0.06, ring * 0.1],
    ],
    g,
    0.0016,
  );
