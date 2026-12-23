import {
  attackDecay,
  band,
  biquad,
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
  run,
  seconds,
  shape,
  strike,
  sweep,
  TAU,
  vary,
  white,
} from './audio-dsp';
import type { Buf, Mode, Rng } from './audio-dsp';
import { bar } from './audio-synth-places';

// Carrom, the tea counter and the small motorbike: struck wood and steel,
// liquids made of many small bubbles, and an engine made of single firings.
// Own work.

// ---- carrom ----

const COIN: Mode[] = [
  [1480, 0.7, 0.012],
  [2650, 1, 0.011],
  [4300, 0.6, 0.007],
  [6400, 0.25, 0.004],
];
/** The thin ply over its frame answers every knock with a drum-like note. */
const PLY: Mode[] = [
  [142, 0.7, 0.09],
  [233, 0.6, 0.07],
  [391, 0.35, 0.045],
  [680, 0.2, 0.03],
];
export function carromHit(sr: number, r: Rng): Buf {
  const out = buf(seconds(sr, 0.22));
  strike(out, sr, 0.003, vary(COIN, r, 0.06), 1, 0.00028);
  return strike(out, sr, 0.003, vary(PLY, r, 0.05), 0.16, 0.0016);
}
export function carromCushion(sr: number, r: Rng): Buf {
  const out = buf(seconds(sr, 0.3));
  strike(
    out,
    sr,
    0.003,
    vary(
      [
        [420, 1, 0.03],
        [910, 0.8, 0.022],
        [1850, 0.4, 0.012],
      ],
      r,
      0.05,
    ),
    0.9,
    0.0009,
  );
  return strike(out, sr, 0.003, vary(PLY, r, 0.05), 0.6, 0.002);
}
/** A fingernail and the heavy striker leaving. */
export function carromFlick(sr: number, r: Rng): Buf {
  const out = buf(seconds(sr, 0.42));
  strike(out, sr, 0.004, vary(COIN, r, 0.08), 0.5, 0.0005);
  strike(out, sr, 0.004, vary(PLY, r, 0.05), 0.55, 0.002);
  const n = seconds(sr, 0.34),
    rub = band(pink(n, r), sr, 1500, 0.6);
  shape(rub, attackDecay(sr, 0.01, 0.3));
  return mix(out, rub, 0.006 * sr, 0.09);
}
export function carromPocket(sr: number, r: Rng): Buf {
  const out = buf(seconds(sr, 0.5));
  strike(out, sr, 0.003, vary(COIN, r, 0.08), 0.5, 0.0005);
  let t = range(r, 0.035, 0.05),
    g = 0.9;
  for (let i = 0; i < 4; i += 1) {
    strike(out, sr, t, vary(COIN, r, 0.12), g * 0.45, 0.0006);
    strike(out, sr, t, vary(PLY, r, 0.09), g, 0.003);
    t += range(r, 0.035, 0.06);
    g *= 0.5;
  }
  return low(out, sr, 5200);
}

// ---- the tea counter ----

/** One bubble: a short tone that rises as it shrinks. */
function bubble(
  out: Buf,
  sr: number,
  at: number,
  f: number,
  gain: number,
  ring: number,
) {
  const n = seconds(sr, ring),
    start = Math.round(at * sr);
  let phase = 0;
  for (let i = 0; i < n && start + i < out.length; i += 1) {
    const u = i / n;
    phase += (TAU * f * (1 + 0.7 * u * u)) / sr;
    out[start + i] =
      out[start + i]! +
      gain *
        Math.sin(phase) *
        Math.min(1, u * 14) *
        Math.exp(-4.2 * u) *
        (1 - u);
  }
}
function liquid(
  sr: number,
  r: Rng,
  length: number,
  rate: number,
  f: (u: number) => readonly [number, number],
  hiss: number,
): Buf {
  const n = seconds(sr, length),
    out = buf(n);
  let t = 0.01;
  while (t < length - 0.06) {
    const [a, b] = f(t / length);
    bubble(
      out,
      sr,
      t,
      a * Math.pow(b / a, r()),
      range(r, 0.15, 1),
      range(r, 0.012, 0.05),
    );
    t += -Math.log(1 - r() * 0.999) / rate;
  }
  const spray = high(pink(n, r), sr, 1400, 0.5);
  const wave = drift(n, sr, 14, r);
  shape(spray, (i) => 0.5 + 0.7 * wave[i]!);
  mix(out, spray, 0, hiss);
  return shape(out, (i) => Math.min(1, i / (0.05 * sr), (n - i) / (0.18 * sr)));
}
/** Tea falls in a thin stream; the note climbs as the glass fills. */
export const pour = (sr: number, r: Rng): Buf =>
  liquid(sr, r, 1.35, 210, (u) => [420 + 520 * u, 1250 + 1500 * u], 0.5);
/** A pan of milk tea coming to the boil. */
export const boil = (sr: number, r: Rng): Buf =>
  liquid(sr, r, 2.3, 120, () => [170, 620], 0.18);
/** Pushed bottle top, then the fizz. */
export function bottle(sr: number, r: Rng): Buf {
  const out = buf(seconds(sr, 1.1));
  strike(
    out,
    sr,
    0.004,
    [
      [2900, 0.5, 0.03],
      [4700, 0.4, 0.02],
    ],
    0.8,
    0.0003,
  );
  burst(out, sr, r, 0.012, 0.09, 'band', 1300, 0.7, 0.8, 0.003);
  const n = seconds(sr, 0.95),
    fizz = high(white(n, r), sr, 4200, 0.6);
  shape(fizz, attackDecay(sr, 0.03, 0.85));
  mix(out, fizz, 0.05 * sr, 0.05);
  return grains(out, sr, r, 0.06, 0.95, (t) => 900 * (1 - t), {
    f: [3500, 9500],
    length: [0.0008, 0.003],
    gain: 0.22,
  });
}
/** Gas tap, clicks of the lighter, and the ring of flames. */
export function flame(sr: number, r: Rng): Buf {
  const out = buf(seconds(sr, 1));
  for (const t of [0.01, 0.12, 0.23])
    strike(
      out,
      sr,
      t,
      vary(
        [
          [2100, 0.7, 0.012],
          [3900, 1, 0.009],
        ],
        r,
      ),
      0.8,
      0.0003,
    );
  const n = seconds(sr, 0.7),
    x = sweep(
      pink(n, r),
      sr,
      'low',
      (i) => 260 + 900 * Math.exp((-7 * i) / n),
      0.8,
    );
  shape(x, attackDecay(sr, 0.03, 0.65));
  return mix(out, x, 0.24 * sr, 1.4);
}
/** Dough goes into hot oil. */
export function fry(sr: number, r: Rng): Buf {
  const length = 1.7,
    n = seconds(sr, length);
  const out = high(white(n, r), sr, 2300, 0.6);
  low(out, sr, 8500);
  shape(out, (i) => 0.13 * attackDecay(sr, 0.06, length)(i));
  return grains(
    out,
    sr,
    r,
    0.02,
    length * 0.92,
    (t) => 620 * Math.exp(-1.3 * t),
    {
      f: [1700, 8500],
      length: [0.001, 0.006],
      gain: 0.9,
    },
  );
}
const BRASS: Mode[] = [
  [2350, 0.5, 0.12],
  [4120, 1, 0.16],
  [6530, 0.7, 0.1],
  [8900, 0.35, 0.06],
];
/** Coins on a steel tray. */
export function coins(sr: number, r: Rng): Buf {
  const out = buf(seconds(sr, 0.55));
  let t = 0.004;
  for (let i = 0; i < 4; i += 1) {
    const k = range(r, 0.8, 1.25);
    strike(
      out,
      sr,
      t,
      vary(
        BRASS.map(([f, g, d]): Mode => [f * k, g, d]),
        r,
      ),
      range(r, 0.35, 1),
      0.0002,
    );
    t += range(r, 0.03, 0.09);
  }
  return out;
}
/** Wooden money drawer: slides, stops, a small bell. */
export function till(sr: number, r: Rng): Buf {
  const out = buf(seconds(sr, 0.95));
  const n = seconds(sr, 0.17),
    slide = band(pink(n, r), sr, 520, 0.7);
  shape(slide, hump(n, 0.8));
  mix(out, slide, 0.004 * sr, 0.35);
  strike(out, sr, 0.17, vary(PLY, r, 0.05), 0.9, 0.003);
  mix(out, coins(sr, r), 0.17 * sr, 0.22);
  bar(out, sr, 0.19, 1568, 0.4, 0.55);
  return out;
}

// ---- the small motorbike ----

interface Engine {
  /** Firings per second at a time. */
  rate: (t: number) => number;
  /** Strength of a firing (0 = it only turns over). */
  fire: (t: number) => number;
  length: number;
  /** Chain, valves and fins (loudness). */
  rattle?: number;
}
/** A 70 cc four-stroke, heard from beside it: firings through a small exhaust. */
function engine(sr: number, r: Rng, e: Engine): Buf {
  const n = seconds(sr, e.length),
    pulses = buf(n),
    out = buf(n);
  let t = 0.012;
  while (t < e.length - 0.03) {
    const g = e.fire(t) * range(r, 0.75, 1.1),
      i0 = Math.floor(t * sr),
      w = seconds(sr, 0.0052);
    for (let k = 0; k < w && i0 + k < n; k += 1)
      pulses[i0 + k] =
        pulses[i0 + k]! + g * Math.sin((TAU * k) / w) * (1 - k / w);
    // Valves tick with every turn.
    strike(
      out,
      sr,
      t + 0.004,
      vary(
        [
          [1750, 0.5, 0.01],
          [3300, 0.7, 0.007],
        ],
        r,
        0.08,
      ),
      (e.rattle ?? 0.1) * (0.3 + g),
      0.0004,
    );
    t += range(r, 0.965, 1.035) / e.rate(t);
  }
  for (const [f, q, g] of [
    [118, 2.2, 1],
    [255, 2.6, 0.85],
    [610, 2.2, 0.45],
    [1350, 1.6, 0.2],
  ] as const)
    mix(out, run(new Float32Array(pulses), biquad('band', sr, f, q)), 0, g * 2);
  return low(out, sr, 5200);
}
const fade = (t: number, length: number, a = 0.03, b = 0.2) =>
  Math.min(1, t / a, (length - t) / b);

/** The lever goes down: gears whirr, the piston puffs, nothing catches. */
export function kick(sr: number, r: Rng): Buf {
  const length = 0.85,
    n = seconds(sr, length),
    out = buf(n);
  const whirr = sweep(
    pink(n, r),
    sr,
    'band',
    (i) => 380 + 520 * Math.sin(Math.PI * Math.min(1, i / (n * 0.55))),
    1.6,
  );
  shape(whirr, (i) => Math.min(1, i / (0.03 * sr)) * Math.exp((-6 * i) / n));
  mix(out, whirr, 0, 0.7);
  // Teeth of the ratchet.
  for (let t = 0.02; t < 0.3; t += range(r, 0.016, 0.022))
    strike(
      out,
      sr,
      t,
      vary(
        [
          [1250, 0.6, 0.012],
          [2700, 0.5, 0.008],
        ],
        r,
        0.08,
      ),
      0.22,
      0.0004,
    );
  for (const [t, g] of [
    [0.09, 0.6],
    [0.2, 0.9],
    [0.34, 0.6],
  ] as const)
    burst(out, sr, r, t, 0.08, 'low', 330, 0.8, g, 0.01);
  strike(
    out,
    sr,
    0.42,
    vary(
      [
        [210, 0.8, 0.05],
        [640, 0.7, 0.05],
        [1480, 0.4, 0.03],
      ],
      r,
    ),
    0.45,
    0.0015,
  );
  return out;
}
/** It nearly runs: a few firings, then gives up. */
export function cough(sr: number, r: Rng): Buf {
  const out = mix(buf(seconds(sr, 1.5)), kick(sr, r));
  const e = engine(sr, r, {
    length: 1.1,
    rate: (t) => 17 - 9 * t,
    fire: (t) => (r() < 0.45 ? 0.1 : 1) * Math.max(0, 1 - t * 0.85),
    rattle: 0.16,
  });
  return mix(out, e, 0.24 * sr, 0.9);
}
/** It catches, revs once and settles. */
export function start(sr: number, r: Rng): Buf {
  const length = 3.4;
  const out = mix(buf(seconds(sr, length + 0.25)), kick(sr, r));
  const e = engine(sr, r, {
    length,
    rate: (t) =>
      t < 0.5
        ? 14 + 20 * t
        : 24 +
          48 * Math.exp(-((t - 1.15) ** 2) / 0.16) -
          Math.max(0, t - 1.9) * 3,
    fire: (t) => (t < 0.35 && r() < 0.3 ? 0.2 : 1) * fade(t, length, 0.05, 0.5),
  });
  return mix(out, e, 0.24 * sr);
}
/** Runs on the spot; played one after the other with an overlap. */
export const idle = (sr: number, r: Rng): Buf =>
  engine(sr, r, {
    length: 2.6,
    rate: () => 21,
    fire: (t) => fade(t, 2.6, 0.3, 0.3),
  });
/** Fuel running through a thin pipe. */
export const fuel = (sr: number, r: Rng): Buf =>
  low(
    liquid(sr, r, 1.1, 46, () => [240, 640], 0.1),
    sr,
    2200,
  );
/** Small lever or tap: two clicks. */
export function lever(sr: number, r: Rng): Buf {
  const out = buf(seconds(sr, 0.2));
  const modes: Mode[] = [
    [1150, 0.8, 0.018],
    [2450, 1, 0.014],
    [4200, 0.4, 0.008],
  ];
  strike(out, sr, 0.003, vary(modes, r), 0.6, 0.0005);
  return strike(out, sr, range(r, 0.04, 0.06), vary(modes, r), 1, 0.0005);
}
/** Ratchet spanner, a few turns. */
export function spanner(sr: number, r: Rng): Buf {
  const out = buf(seconds(sr, 0.75));
  for (let turn = 0; turn < 2; turn += 1)
    for (let i = 0; i < 8; i += 1)
      strike(
        out,
        sr,
        0.01 + turn * 0.34 + i * range(r, 0.024, 0.028),
        vary(
          [
            [1900, 0.8, 0.02],
            [3650, 1, 0.016],
            [5600, 0.5, 0.01],
          ],
          r,
          0.05,
        ),
        0.4 + 0.07 * i,
        0.0003,
      );
  return out;
}
/** The spark: a dry snap. */
export function spark(sr: number, r: Rng): Buf {
  const out = buf(seconds(sr, 0.12));
  burst(out, sr, r, 0.002, 0.012, 'high', 3800, 0.7, 1.4, 0.0002);
  return strike(
    out,
    sr,
    0.002,
    vary(
      [
        [5200, 1, 0.006],
        [7600, 0.8, 0.004],
      ],
      r,
    ),
    1,
    0.0002,
  );
}
/** Slack chain slapping its guard. */
export function chainRattle(sr: number, r: Rng): Buf {
  const out = buf(seconds(sr, 0.85));
  for (let t = 0.004; t < 0.68; t += range(r, 0.02, 0.07))
    strike(
      out,
      sr,
      t,
      vary(
        [
          [980, 0.6, 0.03],
          [2250, 1, 0.024],
          [3900, 0.7, 0.014],
        ],
        r,
        0.12,
      ),
      range(r, 0.25, 1) * (1 - t * 0.8),
      0.0005,
    );
  return out;
}
/** A bike pushed over concrete: soft tyres and the freewheel's ticks. */
export function roll(sr: number, r: Rng): Buf {
  const length = 0.75,
    n = seconds(sr, length);
  const out = low(pink(n, r), sr, 520, 0.6);
  shape(out, (i) => 0.9 * hump(n, 0.9)(i));
  for (let t = 0.05; t < length - 0.1; t += range(r, 0.05, 0.062))
    strike(
      out,
      sr,
      t,
      vary(
        [
          [2600, 0.8, 0.008],
          [4400, 0.6, 0.006],
        ],
        r,
      ),
      0.1,
      0.0003,
    );
  return out;
}
/** Handlebar against handlebar. */
export function clunk(sr: number, r: Rng): Buf {
  const out = buf(seconds(sr, 0.4));
  strike(
    out,
    sr,
    0.003,
    vary(
      [
        [340, 0.8, 0.07],
        [870, 1, 0.09],
        [1730, 0.7, 0.06],
        [2900, 0.3, 0.03],
      ],
      r,
    ),
    0.9,
    0.001,
  );
  return strike(
    out,
    sr,
    range(r, 0.05, 0.08),
    vary(
      [
        [520, 0.7, 0.05],
        [1380, 0.8, 0.05],
      ],
      r,
    ),
    0.3,
    0.001,
  );
}
