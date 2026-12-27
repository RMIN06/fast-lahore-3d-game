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
import type { Buf, Rng } from '../../world/audio-dsp';
import type { Recipe, Recipes } from '../recipe';

// Sounds of the presentation and of the attendance rush. Voices are only the
// rise and fall of speech (vowels without words): the words stand on the screen.

type Vowel = readonly [number, number, number];
const VOWELS: readonly Vowel[] = [
  [470, 860, 2500],
  [420, 2050, 2700],
  [310, 2250, 3000],
  [760, 1250, 2550],
  [700, 1080, 2500],
  [350, 800, 2350],
];
const O = VOWELS[0]!,
  E = VOWELS[1]!,
  I = VOWELS[2]!,
  A = VOWELS[3]!;

/** One syllable: a buzzing throat behind three resonances. */
function syllable(
  sr: number,
  r: Rng,
  long: number,
  pitch: readonly [from: number, to: number],
  from: Vowel,
  to: Vowel,
  size: number,
  air = 0.05,
): Buf {
  const n = seconds(sr, long);
  const x = buf(n);
  let phase = r(),
    before = 0;
  for (let i = 0; i < n; i += 1) {
    const k = i / n;
    phase += (pitch[0] + (pitch[1] - pitch[0]) * k) / sr;
    phase -= Math.floor(phase);
    const open = phase < 0.62 ? Math.sin((Math.PI * phase) / 0.62) : 0;
    x[i] = (open - before) * 5 + open * 0.25 + (r() * 2 - 1) * air;
    before = open;
  }
  const y = buf(n);
  [1, 0.6, 0.28].forEach((gain, f) =>
    mix(
      y,
      sweep(
        new Float32Array(x) as Buf,
        sr,
        'band',
        (i) => (from[f]! + ((to[f]! - from[f]!) * i) / n) * size,
        [6, 9, 9][f]!,
      ),
      0,
      gain,
    ),
  );
  return shape(
    y,
    (i) =>
      Math.min(1, i / sr / 0.025) * Math.min(1, Math.max(0, n - i) / sr / 0.06),
  );
}

interface Voice {
  /** Pitch (Hz) and size of the head. */
  f: number;
  size: number;
}
const MAN: Voice = { f: 118, size: 1 },
  WOMAN: Voice = { f: 208, size: 1.14 };

/** Speech without words: syllables that fall towards the end. */
function mumble(sr: number, r: Rng, v: Voice, long: number): Buf {
  const out = buf(seconds(sr, long + 0.15));
  let t = 0.01;
  while (t < long - 0.16) {
    const n = range(r, 0.09, 0.19);
    const f = v.f * range(r, 0.95, 1.22) * (1.08 - (0.2 * t) / long);
    const x = syllable(
      sr,
      r,
      n,
      [f, f * range(r, 0.86, 1.08)],
      VOWELS[Math.floor(r() * 6)]!,
      VOWELS[Math.floor(r() * 6)]!,
      v.size,
    );
    mix(out, x, t * sr, range(r, 0.55, 1));
    if (r() < 0.45) burst(out, sr, r, t, 0.05, 'band', 3600, 0.8, 0.05, 0.012);
    t += n + range(r, 0, 0.05) + (r() < 0.12 ? 0.12 : 0);
  }
  return high(low(out, sr, 4200, 0.7), sr, 130, 0.7);
}

/** So many syllables that rise and fall. */
function babble(
  sr: number,
  r: Rng,
  v: Voice,
  parts: readonly (readonly [
    at: number,
    long: number,
    from: number,
    to: number,
    a: Vowel,
    b: Vowel,
  ])[],
): Buf {
  const end = Math.max(...parts.map((p) => p[0] + p[1]));
  const out = buf(seconds(sr, end + 0.2));
  const k = range(r, 0.96, 1.05);
  for (const [at, long, from, to, a, b] of parts)
    mix(
      out,
      syllable(sr, r, long, [v.f * from * k, v.f * to * k], a, b, v.size),
      at * sr,
    );
  return high(low(out, sr, 4600, 0.7), sr, 130, 0.7);
}

/** "Ha-ha-ha" of one person, added into `out`. */
function laugh(
  out: Buf,
  sr: number,
  r: Rng,
  from: number,
  until: number,
  v: Voice,
  gain: number,
) {
  let t = from,
    n = 0;
  const every = range(r, 0.15, 0.21);
  const vowel = r() < 0.6 ? A : r() < 0.5 ? E : I;
  while (t < until) {
    const f = v.f * (1.75 - n * 0.045) * range(r, 0.95, 1.06);
    mix(
      out,
      syllable(
        sr,
        r,
        every * 0.62,
        [f * 1.08, f * 0.86],
        vowel,
        vowel,
        v.size,
        0.35,
      ),
      t * sr,
      gain * Math.max(0.15, 1 - n * 0.075),
    );
    t += every * range(r, 0.92, 1.1);
    n += 1;
    // Out of breath: in again.
    if (n > 9) {
      n = 2;
      t += 0.25;
    }
  }
}
const someone = (r: Rng): Voice =>
  r() < 0.5
    ? { f: range(r, 105, 150), size: range(r, 0.95, 1.03) }
    : { f: range(r, 185, 240), size: range(r, 1.1, 1.2) };

/** One pair of hands. */
const palms = (
  out: Buf,
  sr: number,
  r: Rng,
  at: number,
  f: number,
  gain: number,
  wrap = false,
) =>
  burst(
    out,
    sr,
    r,
    at,
    range(r, 0.016, 0.03),
    'band',
    f * range(r, 0.93, 1.07),
    1.6,
    gain,
    0.0006,
    wrap,
  );

const breath = (
  sr: number,
  r: Rng,
  long: number,
  from: number,
  to: number,
): Buf => {
  const n = seconds(sr, long);
  const x = sweep(
    white(n, r),
    sr,
    'band',
    (i) => from + ((to - from) * i) / n,
    0.9,
  );
  return high(shape(x, hump(n, 1.4)), sr, 260);
};

const once = (
  lufs: number,
  takes: number,
  make: Recipe['make'],
  out = 0.03,
): Recipe => ({ lufs, takes, make, out });

export default {
  // ---- voices ----
  'mumble-low': once(-26, 5, (sr, r) => mumble(sr, r, MAN, 1.35)),
  'mumble-high': once(-26, 5, (sr, r) => mumble(sr, r, WOMAN, 1.35)),
  /** A name is read out: it rises, like a question. */
  'name-low': once(-25, 6, (sr, r) =>
    babble(sr, r, MAN, [
      [0.01, 0.17, 1.12, 1.2, VOWELS[Math.floor(r() * 6)]!, A],
      [0.2, range(r, 0.2, 0.3), 1.1, 1.5, VOWELS[Math.floor(r() * 6)]!, E],
    ]),
  ),
  'name-high': once(-25, 6, (sr, r) =>
    babble(sr, r, WOMAN, [
      [0.01, 0.17, 1.05, 1.12, VOWELS[Math.floor(r() * 6)]!, A],
      [0.2, range(r, 0.2, 0.3), 1.05, 1.4, VOWELS[Math.floor(r() * 6)]!, E],
    ]),
  ),
  /** "Present!" of somebody in the class. */
  'here-low': once(-30, 5, (sr, r) =>
    babble(sr, r, { f: range(r, 110, 150), size: 1 }, [
      [0.01, 0.1, 1.2, 1.25, E, E],
      [0.12, 0.2, 1.2, 0.95, E, I],
    ]),
  ),
  'here-high': once(-30, 5, (sr, r) =>
    babble(sr, r, { f: range(r, 195, 235), size: 1.14 }, [
      [0.01, 0.1, 1.15, 1.2, E, E],
      [0.12, 0.2, 1.15, 0.92, E, I],
    ]),
  ),
  /** "Present, sir!", out of breath and far too loud. */
  'present-low': once(-19, 3, (sr, r) =>
    babble(sr, r, MAN, [
      [0.01, 0.12, 1.5, 1.6, E, E],
      [0.14, 0.26, 1.75, 1.55, E, I],
      [0.52, 0.34, 1.6, 1.15, A, O],
    ]),
  ),
  'present-high': once(-19, 3, (sr, r) =>
    babble(sr, r, WOMAN, [
      [0.01, 0.12, 1.4, 1.5, E, E],
      [0.14, 0.26, 1.6, 1.45, E, I],
      [0.52, 0.34, 1.5, 1.1, A, A],
    ]),
  ),
  /** "O-ye!" */
  'oye-low': once(-22, 4, (sr, r) =>
    babble(sr, r, { f: range(r, 125, 150), size: 1 }, [
      [0.01, 0.13, 1.2, 1.35, O, O],
      [0.15, 0.24, 1.6, 1.2, O, E],
    ]),
  ),
  'oye-high': once(-22, 4, (sr, r) =>
    babble(sr, r, { f: range(r, 200, 230), size: 1.14 }, [
      [0.01, 0.13, 1.15, 1.3, O, O],
      [0.15, 0.24, 1.5, 1.15, O, E],
    ]),
  ),
  /** "Side, side!" */
  'side-low': once(-20, 3, (sr, r) =>
    babble(sr, r, MAN, [
      [0.01, 0.2, 1.5, 1.7, A, I],
      [0.26, 0.26, 1.75, 1.45, A, I],
    ]),
  ),
  'side-high': once(-20, 3, (sr, r) =>
    babble(sr, r, WOMAN, [
      [0.01, 0.2, 1.4, 1.55, A, I],
      [0.26, 0.26, 1.6, 1.35, A, I],
    ]),
  ),
  /** Three or four behind their hands. */
  giggle: once(-27, 4, (sr, r) => {
    const out = buf(seconds(sr, 1.7));
    for (let k = 0; k < 4; k += 1)
      laugh(out, sr, r, range(r, 0.02, 0.4), range(r, 0.9, 1.3), someone(r), 1);
    return low(out, sr, 2600, 0.7);
  }),
  /** The whole class. */
  laughter: once(
    -20,
    3,
    (sr, r) => {
      const out = buf(seconds(sr, 3.5));
      for (let k = 0; k < 15; k += 1)
        laugh(
          out,
          sr,
          r,
          0.02 + range(r, 0, 0.5) ** 1.5,
          range(r, 1.5, 2.9),
          someone(r),
          range(r, 0.35, 1),
        );
      return blur(out, sr, 0.55, 0.22);
    },
    0.3,
  ),
  snore: once(
    -23,
    4,
    (sr, r) => {
      const out = buf(seconds(sr, 2.1));
      const n = seconds(sr, 0.95);
      const x = white(n, r);
      const beat = range(r, 24, 30);
      // The soft palate flaps: noise that opens and shuts.
      for (let i = 0; i < n; i += 1) {
        const flap = Math.sin((TAU * beat * (1 + (0.25 * i) / n) * i) / sr);
        x[i] = x[i]! * Math.max(0, flap) ** 2;
      }
      mix(out, shape(band(x, sr, 420, 0.8), hump(n, 0.8)), 0, 2.4);
      mix(out, breath(sr, r, 0.7, 1500, 700), seconds(sr, 1.2), 0.5);
      return low(out, sr, 1900, 0.7);
    },
    0.1,
  ),
  'breath-in': once(-30, 3, (sr, r) => breath(sr, r, 1.1, 700, 1700), 0.1),
  'breath-out': once(-29, 3, (sr, r) => breath(sr, r, 1.5, 1300, 480), 0.15),
  /** Running: short and rough. */
  pant: once(-29, 6, (sr, r) => {
    const out = breath(sr, r, range(r, 0.26, 0.34), 900, 1500);
    return low(out, sr, 3200, 0.7);
  }),

  // ---- the room ----
  /** The room far away: a low pressure on the ears. */
  tense: {
    lufs: -30,
    takes: 1,
    loop: true,
    half: true,
    make: (sr, r): Buf => {
      const n = seconds(sr, 8);
      const x = low(pink(n, r, true), sr, 130, 0.9, true);
      const swell = drift(n, sr, 0.7, r);
      return shape(x, (i) => 0.45 + 0.75 * swell[i]!);
    },
  },
  tick: once(-34, 3, (sr, r) => {
    const out = buf(seconds(sr, 0.42));
    strike(
      out,
      sr,
      0.003,
      vary(
        [
          [2300, 1, 0.03],
          [3900, 0.6, 0.02],
          [980, 0.4, 0.05],
        ],
        r,
        0.02,
      ),
      1,
      0.0005,
    );
    return blur(out, sr, 0.3, 0.25);
  }),
  /** The small button in the hand: next slide. */
  remote: once(-28, 3, (sr, r) => {
    const out = buf(seconds(sr, 0.42));
    for (const at of [0.003, 0.085])
      strike(
        out,
        sr,
        at,
        vary(
          [
            [1500, 1, 0.014],
            [3400, 0.6, 0.008],
          ],
          r,
        ),
        at > 0.05 ? 0.6 : 1,
        0.0006,
      );
    return out;
  }),
  creak: once(-31, 5, (sr, r) => {
    const out = buf(seconds(sr, 0.6));
    const f = range(r, 380, 640);
    let t = 0.01;
    while (t < 0.4) {
      strike(
        out,
        sr,
        t,
        vary(
          [
            [f, 1, 0.03],
            [f * 2.3, 0.5, 0.02],
          ],
          r,
          0.02,
        ),
        range(r, 0.4, 1),
        0.001,
      );
      t += range(r, 0.012, 0.03) * (1 + t);
    }
    return out;
  }),
  /** One sharp clap in a silent room. */
  clap: once(
    -19,
    3,
    (sr, r) => {
      const out = buf(seconds(sr, 0.9));
      palms(out, sr, r, 0.002, 1250, 1);
      burst(out, sr, r, 0.002, 0.05, 'band', 620, 0.9, 0.5, 0.0008);
      return blur(out, sr, 0.5, 0.3);
    },
    0.1,
  ),
  /** A piece of chalk meets a head, falls and rolls. */
  chalk: once(-23, 4, (sr, r) => {
    const out = buf(seconds(sr, 0.75));
    const stick = [
      [1850, 1, 0.022],
      [3300, 0.8, 0.014],
      [5600, 0.4, 0.008],
    ] as const;
    burst(out, sr, r, 0.002, 0.05, 'low', 420, 0.8, 0.9, 0.001);
    strike(out, sr, 0.002, vary(stick, r), 1, 0.0005);
    let t = range(r, 0.3, 0.36);
    let g = 0.55;
    while (t < 0.66) {
      strike(out, sr, t, vary(stick, r), g, 0.0004);
      t += 0.12 * g + 0.02;
      g *= 0.66;
    }
    return out;
  }),
  'chalk-throw': once(-33, 3, (sr, r) => breath(sr, r, 0.28, 700, 1900)),
  /** Thirty chairs are pushed back. */
  stand: once(
    -20,
    2,
    (sr, r) => {
      const out = buf(seconds(sr, 2.1));
      for (let k = 0; k < 16; k += 1) {
        const at = range(r, 0.02, 1.2);
        const n = seconds(sr, range(r, 0.14, 0.34));
        const f = range(r, 340, 900);
        const rub = band(white(n, r), sr, f, 5);
        const rough = range(r, 55, 95);
        shape(
          rub,
          (i) =>
            (0.55 + 0.45 * Math.sin((TAU * rough * i) / sr)) *
            Math.sin((Math.PI * i) / n),
        );
        mix(out, rub, at * sr, range(r, 0.8, 2));
        burst(out, sr, r, at + 0.2, 0.09, 'low', 240, 0.8, 0.35, 0.003);
      }
      return blur(out, sr, 0.5, 0.25);
    },
    0.2,
  ),
  /** All of them clap, and they mean it. */
  ovation: {
    lufs: -19,
    takes: 1,
    loop: true,
    make: (sr, r): Buf => {
      const long = 6;
      const out = buf(seconds(sr, long));
      for (let k = 0; k < 34; k += 1) {
        const f = range(r, 800, 2200),
          g = 0.25 + 0.75 * r();
        // Whole numbers of claps, so that the loop has no seam.
        const claps = Math.round(long / range(r, 0.19, 0.29));
        const first = range(r, 0, 0.3);
        for (let i = 0; i < claps; i += 1)
          palms(
            out,
            sr,
            r,
            (first + ((i + range(r, -0.09, 0.09)) * long) / claps + long) %
              long,
            f,
            g * range(r, 0.6, 1),
            true,
          );
      }
      return blur(
        high(out, sr, 320, undefined, true),
        sr,
        0.6,
        0.25,
        0.4,
        true,
      );
    },
  },

  // ---- the run ----
  /** Rubber sole on wet tiles: it shrieks and lets go. */
  slip: once(-19, 4, (sr, r) => {
    const out = buf(seconds(sr, 0.6));
    const n = seconds(sr, 0.34);
    const from = range(r, 1250, 1500);
    let p = 0;
    const x = buf(n);
    for (let i = 0; i < n; i += 1) {
      const k = i / n;
      p += (from * (1 + 0.55 * k) * (1 + 0.02 * (r() - 0.5))) / sr;
      x[i] = (2 * (p - Math.floor(p)) - 1) * 0.35 + (r() * 2 - 1) * 0.3;
    }
    mix(out, shape(band(x, sr, 2100, 1.2), hump(n, 0.7)));
    burst(out, sr, r, 0.1, 0.34, 'band', 3200, 0.7, 0.3, 0.08);
    return out;
  }),
  /** A whole student lands on the floor. */
  fall: once(-17, 3, (sr, r) => {
    const out = buf(seconds(sr, 0.9));
    burst(out, sr, r, 0.002, 0.24, 'low', 150, 0.9, 1.4, 0.004);
    strike(
      out,
      sr,
      0.002,
      vary(
        [
          [68, 1.4, 0.25],
          [112, 0.8, 0.16],
          [240, 0.3, 0.08],
        ],
        r,
      ),
      1,
      0.008,
    );
    burst(out, sr, r, 0.13, 0.14, 'low', 260, 0.8, 0.7, 0.004);
    burst(out, sr, r, 0.05, 0.3, 'band', 2600, 0.6, 0.1, 0.03);
    return blur(out, sr, 0.35, 0.16);
  }),
  /** Forty sheets in the air and on the floor. */
  papers: once(-24, 4, (sr, r) => {
    const out = buf(seconds(sr, 1.7));
    grains(out, sr, r, 0.01, 1.45, (t) => 260 * Math.exp(-t * 1.5) + 12, {
      f: [900, 5200],
      length: [0.004, 0.02],
      q: 1,
      gain: 0.7,
    });
    for (let k = 0; k < 7; k += 1)
      burst(
        out,
        sr,
        r,
        range(r, 0.02, 1.2),
        range(r, 0.06, 0.12),
        'band',
        range(r, 1200, 2600),
        0.7,
        range(r, 0.1, 0.3),
        0.02,
      );
    return out;
  }),
  bump: once(-19, 5, (sr, r) => {
    const out = buf(seconds(sr, 0.45));
    burst(out, sr, r, 0.002, 0.13, 'low', range(r, 190, 280), 0.9, 1.2, 0.004);
    burst(out, sr, r, 0.01, 0.16, 'band', 1500, 0.6, 0.2, 0.02);
    return out;
  }),
  /** Trousers over tiles. */
  skid: once(
    -21,
    3,
    (sr, r) => {
      const n = seconds(sr, 1.25);
      const x = sweep(
        white(n, r),
        sr,
        'band',
        (i) => 1900 - (1200 * i) / n,
        0.8,
      );
      return shape(
        x,
        (i) => Math.min(1, i / sr / 0.03) * Math.max(0, 1 - i / n) ** 1.3,
      );
    },
    0.1,
  ),
  /** A slow door that wants oil. */
  closing: once(
    -26,
    3,
    (sr, r) => {
      const out = buf(seconds(sr, 2.6));
      const f = range(r, 300, 380);
      let t = 0.02;
      while (t < 2.35) {
        const k = t / 2.4;
        const g = f * (1 + 0.8 * Math.sin(k * 4.2) ** 2);
        strike(
          out,
          sr,
          t,
          [
            [g, 1, 0.035],
            [g * 2.02, 0.7, 0.03],
            [g * 3.4, 0.35, 0.02],
          ],
          0.35 + 0.65 * Math.sin(Math.PI * k),
          0.0012,
        );
        t += range(r, 0.009, 0.013) * (1 + 0.6 * Math.sin(k * 9) ** 2);
      }
      return out;
    },
    0.1,
  ),
  /** Pushed open with the whole body: it hits the wall. */
  bang: once(-15, 3, (sr, r) => {
    const out = buf(seconds(sr, 1.1));
    burst(out, sr, r, 0.002, 0.2, 'low', 210, 0.9, 1.2, 0.002);
    strike(
      out,
      sr,
      0.003,
      vary(
        [
          [92, 1.2, 0.3],
          [178, 1, 0.2],
          [410, 0.6, 0.12],
          [930, 0.35, 0.07],
        ],
        r,
      ),
      1,
      0.002,
    );
    for (let k = 1; k < 5; k += 1)
      strike(
        out,
        sr,
        0.07 * k + range(r, 0, 0.02),
        vary(
          [
            [640, 0.5, 0.05],
            [2100, 0.5, 0.03],
          ],
          r,
        ),
        0.5 / k,
        0.0008,
      );
    return blur(out, sr, 0.6, 0.25);
  }),
  /** The pen of the teacher on the sheet: one tick. */
  tickoff: once(-29, 3, (sr, r) => {
    const out = buf(seconds(sr, 0.42));
    grains(out, sr, r, 0.005, 0.07, () => 500, {
      f: [1600, 4200],
      length: [0.002, 0.006],
      gain: 0.7,
    });
    grains(out, sr, r, 0.11, 0.25, () => 620, {
      f: [1900, 5200],
      length: [0.002, 0.006],
      gain: 1,
    });
    return scale(out, 1);
  }),
  /** Ears after a shock. Noise, no note. */
  gasp: once(-25, 3, (sr, r) => {
    const out = buf(seconds(sr, 0.7));
    for (let k = 0; k < 12; k += 1) {
      const x = breath(
        sr,
        r,
        range(r, 0.24, 0.4),
        range(r, 700, 1000),
        range(r, 1700, 2600),
      );
      mix(out, x, range(r, 0.005, 0.12) * sr, range(r, 0.4, 1));
    }
    return shape(out, attackDecay(sr, 0.02, 1.1));
  }),
} satisfies Recipes;
