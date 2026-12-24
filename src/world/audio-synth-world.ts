import {
  attackDecay,
  band,
  biquad,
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

// Sounds of the games around the campus: rain and paper, a camera, friends who
// call in the fog, kites and their line, switches and the noises of the night.
// All synthesised (own work); the voices are only vowels, no recorded words.

// ---- rain dash ----

/** A shoe comes down in a puddle: slap, spray, a few drops. */
export function splash(sr: number, r: Rng): Buf {
  const out = buf(seconds(sr, 0.6));
  burst(out, sr, r, 0.002, 0.09, 'low', range(r, 500, 760), 0.8, 1, 0.003);
  burst(out, sr, r, 0.01, 0.26, 'band', range(r, 1900, 2700), 0.6, 0.6, 0.02);
  grains(out, sr, r, 0.05, 0.5, (t) => 120 * Math.exp(-6 * t), {
    f: [900, 4200],
    length: [0.004, 0.018],
    q: 6,
    gain: 0.5,
  });
  return out;
}

/** A sheet of paper gets soaked: a limp flap and two drops. */
export function paperWet(sr: number, r: Rng): Buf {
  const out = buf(seconds(sr, 0.75));
  grains(out, sr, r, 0.01, 0.3, (t) => 320 * Math.exp(-5 * t), {
    f: [700, 2600],
    length: [0.003, 0.012],
    q: 1.4,
    gain: 0.6,
  });
  for (const t of [0.34, 0.5])
    strike(
      out,
      sr,
      t + range(r, 0, 0.04),
      [
        [range(r, 760, 900), 0.5, 0.06],
        [range(r, 1500, 1750), 0.3, 0.04],
      ],
      1,
      0.002,
    );
  return out;
}

// ---- photo hunt ----

/** Mirror up, curtain, mirror down. */
export function shutter(sr: number, r: Rng): Buf {
  const out = buf(seconds(sr, 0.28));
  const click: Mode[] = [
    [1450, 0.7, 0.02],
    [2900, 1, 0.016],
    [5200, 0.6, 0.01],
  ];
  strike(out, sr, 0.003, vary(click, r), 1, 0.0004);
  burst(out, sr, r, 0.012, 0.05, 'band', 3100, 0.8, 0.35);
  strike(out, sr, 0.085, vary(click, r), 0.8, 0.0005);
  burst(out, sr, r, 0.09, 0.03, 'band', 2300, 0.8, 0.3);
  return out;
}

// ---- voices in the fog ----

/** Throat resonances of one vowel (Hz). */
type Vowel = readonly [number, number, number];
const V = {
  o: [470, 860, 2500],
  e: [420, 2050, 2700],
  i: [310, 2250, 3000],
  a: [760, 1250, 2550],
  aa: [700, 1080, 2500],
  u: [350, 800, 2350],
} as const satisfies Record<string, Vowel>;
interface Syllable {
  from: Vowel;
  to: Vowel;
  /** Start and length (s). */
  t: number;
  long: number;
  /** Pitch at the start, middle and end, times the voice. */
  tune: readonly [number, number, number];
  /** Loudness, and how much hiss it starts with. */
  loud?: number;
  hiss?: number;
}
/** Somebody calls out over the campus. `voice` is the pitch (Hz), `size` the head. */
function call(
  sr: number,
  r: Rng,
  voice: number,
  size: number,
  syllables: readonly Syllable[],
): Buf {
  const end = Math.max(...syllables.map((s) => s.t + s.long));
  const out = buf(seconds(sr, end + 0.45));
  const wobble = drift(out.length, sr, 5, r);
  for (const s of syllables) {
    const n = seconds(sr, s.long);
    const x = buf(n);
    let phase = r(),
      soft = 0;
    for (let i = 0; i < n; i += 1) {
      const k = i / n;
      const [p0, p1, p2] = s.tune;
      const pitch =
        k < 0.4
          ? p0 + ((p1 - p0) * k) / 0.4
          : p1 + ((p2 - p1) * (k - 0.4)) / 0.6;
      phase +=
        (voice *
          pitch *
          (1 +
            0.008 * Math.sin((TAU * 5.4 * i) / sr) +
            0.006 * wobble[Math.min(i, wobble.length - 1)]!)) /
        sr;
      phase -= Math.floor(phase);
      // The throat opens slowly and shuts fast.
      const open = phase < 0.62 ? Math.sin((Math.PI * phase) / 0.62) : 0;
      const pulse = open - soft;
      soft = open;
      x[i] = pulse * 5 + open * 0.25 + (r() * 2 - 1) * 0.02 * (0.3 + open);
    }
    const y = buf(n);
    [1, 0.62, 0.3].forEach((gain, f) => {
      const part = new Float32Array(x) as Buf;
      sweep(
        part,
        sr,
        'band',
        (i) => {
          const k = Math.min(1, Math.max(0, (i / n - 0.15) / 0.6));
          return (s.from[f]! + (s.to[f]! - s.from[f]!) * k) * size;
        },
        [6, 9, 9][f]!,
      );
      mix(y, part, 0, gain);
    });
    shape(y, (i) => {
      const t = i / sr,
        left = (n - i) / sr;
      return Math.min(1, t / 0.035) * Math.min(1, left / 0.09);
    });
    mix(out, y, s.t * sr, s.loud ?? 1);
    if (s.hiss)
      burst(
        out,
        sr,
        r,
        Math.max(0, s.t - 0.05),
        0.07,
        'band',
        3300,
        0.9,
        0.12 * s.hiss,
        0.02,
      );
  }
  low(out, sr, 4600, 0.7);
  high(out, sr, 180, 0.7);
  // Out in the open a call comes back softly from the walls.
  return blur(out, sr, 0.9, 0.2, 0.55);
}

/** The friend: "O-ye! I-dhar!", rising at the end. */
export const callFriend = (sr: number, r: Rng): Buf =>
  call(sr, r, range(r, 172, 180), 1.04, [
    { from: V.o, to: V.o, t: 0.01, long: 0.2, tune: [1, 1.12, 1.18] },
    { from: V.i, to: V.e, t: 0.2, long: 0.42, tune: [1.3, 1.5, 1.34] },
    {
      from: V.i,
      to: V.i,
      t: 0.86,
      long: 0.14,
      tune: [1.15, 1.2, 1.2],
      loud: 0.85,
    },
    {
      from: V.a,
      to: V.aa,
      t: 1.02,
      long: 0.4,
      tune: [1.3, 1.58, 1.7],
      hiss: 1,
    },
  ]);
/** Others: a deeper "Haan? Kaun?", a sing-song seller, somebody who calls a cat. */
export const callDeep = (sr: number, r: Rng): Buf =>
  call(sr, r, range(r, 104, 112), 0.94, [
    { from: V.a, to: V.aa, t: 0.02, long: 0.38, tune: [1.1, 1.3, 1], hiss: 1 },
    {
      from: V.a,
      to: V.u,
      t: 0.72,
      long: 0.44,
      tune: [1.15, 1.25, 1.02],
      hiss: 0.6,
    },
  ]);
export const callSeller = (sr: number, r: Rng): Buf =>
  call(sr, r, range(r, 142, 150), 1, [
    {
      from: V.a,
      to: V.a,
      t: 0.02,
      long: 0.22,
      tune: [1.2, 1.22, 1.2],
      hiss: 1.4,
    },
    { from: V.a, to: V.i, t: 0.24, long: 0.3, tune: [1.5, 1.5, 1.48] },
    {
      from: V.a,
      to: V.a,
      t: 0.62,
      long: 0.22,
      tune: [1.2, 1.2, 1.2],
      hiss: 1.4,
    },
    { from: V.a, to: V.i, t: 0.84, long: 0.6, tune: [1.12, 1.02, 0.98] },
  ]);
export const callHigh = (sr: number, r: Rng): Buf =>
  call(sr, r, range(r, 232, 244), 1.14, [
    { from: V.u, to: V.u, t: 0.02, long: 0.16, tune: [1, 1.02, 1] },
    { from: V.u, to: V.i, t: 0.24, long: 0.16, tune: [1.02, 1.04, 1] },
    { from: V.a, to: V.o, t: 0.5, long: 0.5, tune: [1.26, 1.2, 0.92] },
  ]);
/** Reply of the player, close by. */
export const callYou = (sr: number, r: Rng): Buf =>
  call(sr, r, range(r, 150, 158), 1, [
    {
      from: V.o,
      to: V.o,
      t: 0.01,
      long: 0.2,
      tune: [1.05, 1.15, 1.2],
      hiss: 0.5,
    },
    { from: V.o, to: V.e, t: 0.2, long: 0.44, tune: [1.3, 1.42, 1.2] },
  ]);

/** Whistled with the lips: notes as [Hz, start, length]. */
function lips(
  sr: number,
  r: Rng,
  notes: readonly (readonly [number, number, number])[],
): Buf {
  const last = notes.at(-1)!;
  const n = seconds(sr, last[1] + last[2] + 0.35);
  const out = buf(n);
  const tremble = drift(n, sr, 7, r);
  let phase = 0,
    f = notes[0]![0],
    gain = 0;
  for (let i = 0; i < n; i += 1) {
    const t = i / sr;
    const note = notes.find(([, at, long]) => t >= at && t < at + long);
    if (note) f += (note[0] - f) * (1 - Math.exp(-1 / (sr * 0.012)));
    gain += ((note ? 1 : 0) - gain) * (1 - Math.exp(-1 / (sr * 0.016)));
    phase += (TAU * f * (1 + 0.004 * tremble[i]!)) / sr;
    out[i] = gain * (Math.sin(phase) + 0.06 * Math.sin(2 * phase));
  }
  const air = band(white(n, r), sr, 2300, 0.9);
  for (let i = 0; i < n; i += 1)
    out[i] = out[i]! + air[i]! * 0.05 * Math.abs(out[i]!);
  return blur(out, sr, 0.8, 0.16, 0.5);
}
/** The friend's own whistle: low, high, middle. */
export const tuneFriend = (sr: number, r: Rng): Buf =>
  lips(sr, r, [
    [1175, 0.02, 0.17],
    [1760, 0.22, 0.17],
    [1480, 0.42, 0.42],
  ]);
/** Nearly the same, but it falls: high, middle, low. */
export const tuneOther = (sr: number, r: Rng): Buf =>
  lips(sr, r, [
    [1760, 0.02, 0.17],
    [1480, 0.22, 0.17],
    [1175, 0.42, 0.42],
  ]);

// ---- start, checkpoints ----

export const goTick = (sr: number, r: Rng): Buf => {
  const out = buf(seconds(sr, 0.22));
  strike(
    out,
    sr,
    0.003,
    vary(
      [
        [880, 1, 0.1],
        [1760, 0.3, 0.06],
      ],
      r,
      0.002,
    ),
    1,
    0.001,
  );
  return out;
};

// ---- kites ----

/** Paper and bamboo tremble in the wind. */
export function kiteFlutter(sr: number, r: Rng): Buf {
  const n = seconds(sr, 6);
  const paper = band(white(n, r), sr, 1500, 0.7, true);
  const air = low(pink(n, r, true), sr, 700, 0.7, true);
  // Whole numbers of beats and swells, so that the loop has no seam.
  const beats = 6 * 17;
  for (let i = 0; i < n; i += 1) {
    const k = i / n;
    const swell =
      0.6 + 0.25 * Math.sin(TAU * 2 * k) + 0.15 * Math.sin(TAU * 5 * k + 1);
    const beat = Math.pow(
      0.5 + 0.5 * Math.sin(TAU * beats * k + 2.2 * Math.sin(TAU * 7 * k)),
      3,
    );
    paper[i] = paper[i]! * beat * swell + air[i]! * 0.9 * swell;
  }
  return paper;
}
/** Line runs off the reel. */
export function reel(sr: number, r: Rng): Buf {
  const out = buf(seconds(sr, 0.5));
  const tick: Mode[] = [
    [1300, 0.8, 0.012],
    [2700, 1, 0.01],
    [610, 0.6, 0.02],
  ];
  let t = 0.004;
  while (t < 0.42) {
    strike(out, sr, t, vary(tick, r), range(r, 0.5, 1) * (1 - t * 1.2), 0.0005);
    t += range(r, 0.018, 0.026) * (1 + t);
  }
  return out;
}
/** Two lines saw at each other. */
export function lineRub(sr: number, r: Rng): Buf {
  const n = seconds(sr, 0.4);
  const x = white(n, r);
  sweep(x, sr, 'band', (i) => 2600 + 1500 * Math.sin((Math.PI * i) / n), 5);
  return shape(
    x,
    (i) => hump(n, 0.7)(i) * (0.6 + 0.4 * Math.sin((TAU * 62 * i) / sr)),
  );
}
/** The line parts. */
export function lineCut(sr: number, r: Rng): Buf {
  const out = buf(seconds(sr, 0.55));
  strike(
    out,
    sr,
    0.003,
    vary(
      [
        [1900, 1, 0.05],
        [3300, 0.7, 0.03],
        [420, 0.8, 0.12],
      ],
      r,
    ),
    1,
    0.0004,
  );
  burst(out, sr, r, 0.01, 0.4, 'band', 1200, 0.7, 0.35, 0.03);
  return out;
}
/** A few beats on a dhol for a win. */
export function dhol(sr: number, r: Rng): Buf {
  const out = buf(seconds(sr, 2.1));
  const bass: Mode[] = [
    [92, 1, 0.34],
    [148, 0.6, 0.22],
    [236, 0.25, 0.12],
  ];
  const edge: Mode[] = [
    [410, 0.7, 0.09],
    [780, 1, 0.07],
    [1260, 0.6, 0.05],
  ];
  // dha . ti dha ti dha . dha
  for (const [at, kind, g] of [
    [0, 0, 1],
    [0.3, 1, 0.7],
    [0.45, 0, 0.8],
    [0.6, 1, 0.7],
    [0.75, 0, 1],
    [1.05, 1, 0.8],
    [1.2, 0, 1],
    [1.2, 1, 0.8],
  ] as const)
    strike(
      out,
      sr,
      0.004 + at + range(r, 0, 0.006),
      vary(kind ? edge : bass, r, 0.015),
      g,
      kind ? 0.0008 : 0.004,
    );
  return blur(out, sr, 0.5, 0.12, 0.5);
}

// ---- the night ----

/** The power goes: hum and fans run down, a relay drops. */
export function powerDown(sr: number, r: Rng): Buf {
  const n = seconds(sr, 1.7);
  const out = buf(n);
  strike(
    out,
    sr,
    0.004,
    vary(
      [
        [180, 1, 0.12],
        [640, 0.7, 0.05],
        [1450, 0.4, 0.03],
      ],
      r,
    ),
    1.2,
    0.001,
  );
  let p = 0;
  for (let i = 0; i < n; i += 1) {
    const k = i / n,
      f = 100 * Math.pow(1 - k, 1.4) + 14;
    p += (TAU * f) / sr;
    out[i] =
      out[i]! +
      0.35 *
        (1 - k) ** 2 *
        (Math.sin(p) + 0.5 * Math.sin(2 * p) + 0.3 * Math.sin(3 * p)) *
        Math.min(1, i / (0.03 * sr));
  }
  return out;
}
/** The lights come back: relay, a hum that settles, tubes that ping. */
export function powerUp(sr: number, r: Rng): Buf {
  const n = seconds(sr, 1.9);
  const out = buf(n);
  strike(
    out,
    sr,
    0.004,
    vary(
      [
        [230, 1, 0.14],
        [820, 0.8, 0.06],
        [1900, 0.5, 0.03],
      ],
      r,
    ),
    1.3,
    0.0008,
  );
  let p = 0;
  for (let i = 0; i < n; i += 1) {
    const k = i / n;
    p += (TAU * 100) / sr;
    out[i] =
      out[i]! +
      0.26 *
        Math.min(1, k * 5) *
        (1 - k) ** 1.2 *
        (Math.sin(p) + 0.6 * Math.sin(2 * p) + 0.25 * Math.sin(5 * p));
  }
  for (const t of [0.22, 0.37, 0.46, 0.72])
    strike(
      out,
      sr,
      t + range(r, 0, 0.05),
      vary(
        [
          [3100, 0.5, 0.08],
          [4700, 0.4, 0.05],
        ],
        r,
        0.08,
      ),
      0.35,
      0.0004,
    );
  return out;
}
/** A heavy switch. */
export function breaker(sr: number, r: Rng): Buf {
  const out = buf(seconds(sr, 0.3));
  const plate: Mode[] = [
    [340, 0.9, 0.05],
    [910, 1, 0.045],
    [2100, 0.7, 0.025],
    [3900, 0.35, 0.014],
  ];
  strike(out, sr, 0.003, vary(plate, r), 0.5, 0.0006);
  strike(out, sr, 0.05, vary(plate, r), 1, 0.0008);
  return out;
}
/** Wrong: a dull buzz and a click. */
export function sparks(sr: number, r: Rng): Buf {
  const n = seconds(sr, 0.45);
  const out = buf(n);
  for (let i = 0; i < n; i += 1) {
    const t = i / sr;
    out[i] = 0.5 * Math.sign(Math.sin(TAU * 100 * t)) * Math.exp(-7 * t);
  }
  run(out, biquad('low', sr, 900));
  grains(out, sr, r, 0, 0.3, (t) => 260 * Math.exp(-7 * t), {
    f: [1500, 6000],
    length: [0.001, 0.004],
    q: 1,
    gain: 0.8,
  });
  return out;
}
/** A cat asks where everybody is. */
export function meow(sr: number, r: Rng): Buf {
  const n = seconds(sr, range(r, 0.6, 0.85));
  const x = buf(n);
  const f0 = range(r, 520, 620);
  let p = 0;
  for (let i = 0; i < n; i += 1) {
    const k = i / n;
    const f =
      f0 * (1 + 0.42 * Math.sin(Math.PI * Math.min(1, k * 1.15)) - 0.12 * k);
    p += f / sr;
    p -= Math.floor(p);
    x[i] = 2 * p - 1 + (r() * 2 - 1) * 0.08;
  }
  const y = new Float32Array(x) as Buf;
  sweep(x, sr, 'band', (i) => 900 + 900 * Math.sin((Math.PI * i) / n), 3);
  sweep(y, sr, 'band', (i) => 2700 - (900 * i) / n, 5);
  mix(x, y, 0, 0.6);
  shape(x, hump(n, 0.6));
  const out = buf(n + seconds(sr, 0.4));
  mix(out, x);
  return blur(out, sr, 0.7, 0.18, 0.5);
}
/** A loose sheet of metal in the wind: a shop shutter, a sign. */
export function rattle(sr: number, r: Rng): Buf {
  const out = buf(seconds(sr, 1.5));
  const sheet: Mode[] = [
    [145, 0.9, 0.3],
    [310, 1, 0.24],
    [560, 0.7, 0.2],
    [1040, 0.5, 0.12],
    [2200, 0.3, 0.07],
  ];
  let t = 0.01;
  for (let i = 0; i < 9 && t < 1.1; i += 1) {
    strike(
      out,
      sr,
      t,
      vary(sheet, r, 0.07),
      range(r, 0.25, 1) * (1 - t * 0.6),
      0.0012,
    );
    t += range(r, 0.05, 0.2);
  }
  return blur(out, sr, 0.8, 0.22, 0.5);
}
/** A small owl on a wire. */
export function owl(sr: number, r: Rng): Buf {
  const out = buf(seconds(sr, 1.5));
  const f0 = range(r, 640, 700);
  for (const [at, long, up] of [
    [0.02, 0.18, 1],
    [0.34, 0.5, 1.06],
  ] as const) {
    const n = seconds(sr, long);
    const x = buf(n);
    let p = 0;
    for (let i = 0; i < n; i += 1) {
      p += (TAU * f0 * up * (1 + 0.03 * Math.sin((Math.PI * i) / n))) / sr;
      x[i] = Math.sin(p) + 0.12 * Math.sin(2 * p);
    }
    shape(x, hump(n, 0.7));
    mix(out, x, at * sr);
  }
  return blur(out, sr, 1.1, 0.25, 0.5);
}
/** A bunch of keys on a belt, one step. */
export function keyring(sr: number, r: Rng): Buf {
  const out = buf(seconds(sr, 0.45));
  for (let i = 0; i < 6; i += 1)
    strike(
      out,
      sr,
      0.005 + range(r, 0, 0.2),
      vary(
        [
          [3400, 1, 0.09],
          [5100, 0.8, 0.07],
          [7900, 0.5, 0.04],
        ],
        r,
        0.1,
      ),
      range(r, 0.2, 0.9),
      0.0003,
    );
  return out;
}
/** A tin bin falls over: explained by the cat. */
export function bin(sr: number, r: Rng): Buf {
  const out = buf(seconds(sr, 1.3));
  const tin: Mode[] = [
    [260, 1, 0.22],
    [590, 0.9, 0.2],
    [1180, 0.8, 0.14],
    [2450, 0.5, 0.09],
    [4100, 0.3, 0.05],
  ];
  let t = 0.004,
    g = 1;
  for (let i = 0; i < 7; i += 1) {
    strike(out, sr, t, vary(tin, r, 0.05), g, 0.0008);
    t += range(r, 0.09, 0.2) * (1 - i * 0.07);
    g *= range(r, 0.55, 0.8);
  }
  return shape(blur(out, sr, 0.8, 0.2, 0.5), attackDecay(sr, 0.0005, 3));
}
