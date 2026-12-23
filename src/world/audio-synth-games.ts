import type { BallKind, BounceSurface } from '../systems/audio-events';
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
} from './audio-dsp';
import type { Buf, Mode, Rng } from './audio-dsp';
import { bar, rustle } from './audio-synth-places';

// Sports, chess, ludo and the interface: struck objects are modelled by the
// tones they ring with and how long the contact lasts. Own work.

// ---- balls ----

interface BallModel {
  modes: Mode[];
  contact: number;
  /** Leather, felt or plastic slap: centre (Hz), loudness. */
  slap: readonly [number, number];
}
const BALL: Record<BallKind, BallModel> = {
  // Hard leather over cork: a dry knock.
  cricket: {
    modes: [
      [310, 0.7, 0.035],
      [720, 1, 0.026],
      [1480, 0.55, 0.016],
      [2600, 0.25, 0.009],
    ],
    contact: 0.0011,
    slap: [1500, 0.25],
  },
  // Taped tennis ball: light and hollow.
  tape: {
    modes: [
      [205, 1, 0.05],
      [430, 0.6, 0.035],
      [980, 0.3, 0.02],
    ],
    contact: 0.0035,
    slap: [1100, 0.3],
  },
  football: {
    modes: [
      [98, 0.55, 0.09],
      [182, 0.8, 0.065],
      [338, 0.6, 0.045],
      [690, 0.32, 0.026],
      [1240, 0.12, 0.015],
    ],
    contact: 0.0032,
    slap: [950, 0.2],
  },
  futsal: {
    modes: [
      [114, 0.6, 0.055],
      [208, 0.8, 0.045],
      [414, 0.5, 0.03],
      [820, 0.2, 0.018],
    ],
    contact: 0.0036,
    slap: [850, 0.2],
  },
  // Tight rubber: deep thump and the ringing air inside.
  basketball: {
    modes: [
      [86, 0.5, 0.12],
      [162, 0.7, 0.09],
      [372, 0.6, 0.08],
      [612, 0.5, 0.1],
      [905, 0.32, 0.08],
      [1190, 0.18, 0.06],
    ],
    contact: 0.0024,
    slap: [1300, 0.26],
  },
  tabletennis: {
    modes: [
      [1650, 0.4, 0.014],
      [6400, 1, 0.012],
      [8700, 0.6, 0.009],
    ],
    contact: 0.00022,
    slap: [4200, 0.1],
  },
};

const FLOOR: Record<
  BounceSurface,
  {
    modes: Mode[];
    /** How much of the ball's own ring survives; soft ground eats it. */
    ball: number;
    soft: number;
    grit?: readonly [rate: number, gain: number, low: number, high: number];
  }
> = {
  turf: {
    modes: [[118, 0.6, 0.05]],
    ball: 0.6,
    soft: 1.9,
    grit: [420, 0.4, 1800, 7000],
  },
  grass: {
    modes: [
      [92, 0.8, 0.06],
      [170, 0.3, 0.04],
    ],
    ball: 0.45,
    soft: 2.6,
    grit: [330, 0.5, 1400, 6000],
  },
  clay: {
    modes: [
      [150, 0.5, 0.04],
      [330, 0.3, 0.025],
    ],
    ball: 0.75,
    soft: 1.5,
    grit: [260, 0.24, 1300, 5000],
  },
  concrete: {
    modes: [
      [520, 0.25, 0.016],
      [1450, 0.2, 0.01],
    ],
    ball: 1,
    soft: 1,
    grit: [60, 0.1, 2500, 7000],
  },
  tile: {
    modes: [
      [1080, 0.25, 0.028],
      [2350, 0.22, 0.02],
      [3900, 0.1, 0.012],
    ],
    ball: 1,
    soft: 0.85,
  },
  wood: {
    modes: [
      [126, 0.8, 0.12],
      [236, 0.6, 0.08],
      [520, 0.25, 0.04],
    ],
    ball: 0.9,
    soft: 1.15,
  },
  table: {
    modes: [
      [410, 0.5, 0.035],
      [890, 0.8, 0.026],
      [1720, 0.6, 0.017],
      [2900, 0.25, 0.01],
    ],
    ball: 0.9,
    soft: 0.9,
  },
};

export function bounce(
  sr: number,
  r: Rng,
  ball: BallKind,
  surface: BounceSurface,
): Buf {
  const b = BALL[ball],
    s = FLOOR[surface];
  const out = buf(seconds(sr, 0.4));
  const contact = b.contact * s.soft;
  strike(out, sr, 0.004, vary(b.modes, r, 0.03), s.ball, contact);
  strike(out, sr, 0.004, vary(s.modes, r, 0.05), 0.8, contact);
  burst(
    out,
    sr,
    r,
    0.004,
    0.02 + contact * 3,
    'band',
    b.slap[0] / Math.sqrt(s.soft),
    0.7,
    b.slap[1] / s.soft,
    contact * 0.4,
  );
  if (s.grit) {
    const [rate, gain, a, z] = s.grit;
    const weight = ball === 'tabletennis' ? 0.15 : 1;
    grains(out, sr, r, 0.004, 0.13, (t) => rate * Math.exp(-t / 0.035), {
      f: [a, z],
      length: [0.001, 0.005],
      gain: gain * weight,
    });
  }
  return high(out, sr, 45);
}

export function kick(sr: number, r: Rng): Buf {
  const out = buf(seconds(sr, 0.4));
  // The ball is squeezed: its tone starts high and drops.
  const n = seconds(sr, 0.17);
  let ph = 0;
  const f = range(r, 86, 104);
  const env = attackDecay(sr, 0.003, 0.17);
  for (let i = 0; i < n; i += 1) {
    ph += (TAU * f * (1 + 1.1 * Math.exp(-i / (0.014 * sr)))) / sr;
    out[i] = Math.sin(ph) * env(i);
  }
  burst(out, sr, r, 0.001, 0.035, 'band', range(r, 750, 1100), 0.7, 0.7, 0.001);
  burst(out, sr, r, 0.001, 0.012, 'high', 2400, 0.7, 0.25, 0.0005);
  strike(out, sr, 0.001, vary(BALL.football.modes, r), 0.4, 0.004);
  return out;
}

export function catchBall(sr: number, r: Rng): Buf {
  const out = buf(seconds(sr, 0.3));
  strike(
    out,
    sr,
    0.003,
    vary(
      [
        [150, 0.8, 0.05],
        [390, 0.6, 0.03],
        [820, 0.4, 0.02],
      ],
      r,
      0.1,
    ),
    1,
    0.003,
  );
  burst(
    out,
    sr,
    r,
    0.002,
    0.03,
    'band',
    range(r, 1200, 1700),
    0.6,
    0.9,
    0.0007,
  );
  return mix(out, rustle(sr, r, 0.14, [900, 1800], 60), 0.03 * sr, 0.12);
}

// ---- cricket ----

const WILLOW: Mode[] = [
  [138, 0.5, 0.05],
  [445, 0.75, 0.045],
  [690, 1, 0.038],
  [1240, 0.7, 0.026],
  [1980, 0.45, 0.018],
  [3150, 0.25, 0.01],
];
export function bat(sr: number, r: Rng): Buf {
  const out = buf(seconds(sr, 0.4));
  strike(out, sr, 0.004, vary(WILLOW, r, 0.035), 1, 0.0008);
  strike(out, sr, 0.004, vary(BALL.cricket.modes, r), 0.35, 0.0009);
  return burst(out, sr, r, 0.003, 0.01, 'band', 2900, 0.6, 0.5, 0.0003);
}
export function edge(sr: number, r: Rng): Buf {
  const out = buf(seconds(sr, 0.25));
  strike(
    out,
    sr,
    0.003,
    vary(
      [
        [940, 0.5, 0.02],
        [2150, 1, 0.014],
        [3700, 0.7, 0.009],
      ],
      r,
      0.06,
    ),
    1,
    0.0003,
  );
  return burst(out, sr, r, 0.002, 0.012, 'high', 3000, 0.7, 0.3, 0.0003);
}
export function stumps(sr: number, r: Rng): Buf {
  const out = buf(seconds(sr, 1.1));
  const stump: Mode[] = [
    [520, 0.6, 0.06],
    [1130, 1, 0.055],
    [1940, 0.7, 0.04],
    [3080, 0.4, 0.022],
  ];
  let t = 0.003,
    g = 1;
  for (let i = 0; i < 9; i += 1) {
    const small = i > 3 ? range(r, 1.3, 1.8) : range(r, 0.85, 1.1); // bails
    strike(
      out,
      sr,
      t,
      vary(stump, r).map(([f, a, d]): Mode => [f * small, a, d]),
      g,
      0.0006,
    );
    t += i < 3 ? range(r, 0.012, 0.045) : range(r, 0.05, 0.16);
    g *= range(r, 0.62, 0.85);
  }
  return burst(out, sr, r, 0.35, 0.12, 'low', 700, 0.7, 0.12, 0.01);
}

// ---- rackets ----

export function racket(sr: number, r: Rng): Buf {
  const out = buf(seconds(sr, 0.35));
  // String bed, then the cork.
  strike(
    out,
    sr,
    0.003,
    vary(
      [
        [980, 1, 0.055],
        [1460, 0.5, 0.045],
        [2320, 0.4, 0.03],
        [3650, 0.22, 0.02],
      ],
      r,
      0.025,
    ),
    0.8,
    0.0009,
  );
  strike(
    out,
    sr,
    0.003,
    [
      [1750, 0.6, 0.012],
      [3300, 0.35, 0.008],
    ],
    1,
    0.0004,
  );
  return burst(out, sr, r, 0.002, 0.016, 'band', 3200, 0.5, 0.4, 0.0004);
}
export function shuttleLand(sr: number, r: Rng): Buf {
  const out = buf(seconds(sr, 0.4));
  strike(
    out,
    sr,
    0.003,
    vary(
      [
        [840, 0.8, 0.018],
        [1900, 0.5, 0.012],
      ],
      r,
    ),
    1,
    0.001,
  );
  strike(
    out,
    sr,
    range(r, 0.08, 0.13),
    vary([[1000, 0.6, 0.014]], r),
    0.35,
    0.001,
  );
  return mix(out, rustle(sr, r, 0.16, [2500, 5200], 160), 0.01 * sr, 0.14);
}
export function paddle(sr: number, r: Rng): Buf {
  const out = buf(seconds(sr, 0.22));
  strike(
    out,
    sr,
    0.003,
    vary(
      [
        [560, 0.7, 0.02],
        [1020, 1, 0.018],
        [2050, 0.45, 0.011],
      ],
      r,
      0.05,
    ),
    1,
    0.0008,
  );
  return strike(out, sr, 0.003, vary(BALL.tabletennis.modes, r), 0.3, 0.0003);
}
export function swing(sr: number, r: Rng): Buf {
  const length = range(r, 0.24, 0.32);
  const n = seconds(sr, length);
  const make = (centre: number, q: number) => {
    const x = pink(n, r);
    sweep(
      x,
      sr,
      'band',
      (i) => centre * (0.55 + 0.9 * Math.pow(Math.sin((Math.PI * i) / n), 1.6)),
      q,
    );
    return shape(x, hump(n, 2.4));
  };
  return mix(make(820, 1.6), make(1900, 1.1), 0, 0.5);
}

// ---- goals and baskets ----

export function goalPost(sr: number, r: Rng): Buf {
  const out = buf(seconds(sr, 1.3));
  strike(
    out,
    sr,
    0.003,
    vary(
      [
        [232, 0.6, 0.5],
        [638, 1, 0.75],
        [1246, 0.7, 0.55],
        [2050, 0.45, 0.35],
        [3060, 0.25, 0.2],
      ],
      r,
      0.02,
    ),
    1,
    0.0022,
  );
  return strike(out, sr, 0.003, vary(BALL.football.modes, r), 0.7, 0.004);
}
export function goalNet(sr: number, r: Rng): Buf {
  const out = buf(seconds(sr, 0.9));
  mix(out, rustle(sr, r, 0.55, [700, 2100], 420), 0, 1);
  strike(out, sr, 0.01, [[74, 0.5, 0.12]], 1, 0.012);
  return mix(out, rustle(sr, r, 0.35, [900, 1700], 120), 0.4 * sr, 0.3);
}
export function rim(sr: number, r: Rng): Buf {
  const out = buf(seconds(sr, 1.2));
  const steel: Mode[] = [
    [288, 0.7, 0.5],
    [514, 1, 0.6],
    [866, 0.7, 0.42],
    [1390, 0.55, 0.3],
    [2240, 0.35, 0.18],
    [3480, 0.18, 0.1],
  ];
  strike(out, sr, 0.003, vary(steel, r, 0.02), 1, 0.0018);
  // The bracket rattles after the hit.
  let t = range(r, 0.04, 0.06),
    g = 0.22;
  while (g > 0.03) {
    strike(out, sr, t, vary(steel, r, 0.03), g, 0.0008);
    t += range(r, 0.028, 0.05);
    g *= 0.68;
  }
  return strike(out, sr, 0.003, vary(BALL.basketball.modes, r), 0.6, 0.003);
}
export function backboard(sr: number, r: Rng): Buf {
  const out = buf(seconds(sr, 0.6));
  strike(
    out,
    sr,
    0.003,
    vary(
      [
        [104, 0.55, 0.15],
        [186, 0.8, 0.12],
        [327, 0.75, 0.09],
        [612, 0.5, 0.06],
        [1180, 0.3, 0.035],
      ],
      r,
      0.03,
    ),
    1,
    0.0014,
  );
  strike(out, sr, 0.003, vary(BALL.basketball.modes, r), 0.6, 0.002);
  return burst(out, sr, r, 0.002, 0.02, 'band', 1500, 0.6, 0.25, 0.0008);
}
export function basketNet(sr: number, r: Rng): Buf {
  const out = buf(seconds(sr, 0.6));
  mix(out, rustle(sr, r, 0.32, [1300, 3400], 380), 0, 1);
  burst(out, sr, r, 0.03, 0.05, 'band', 2300, 0.8, 0.5, 0.008);
  return mix(out, rustle(sr, r, 0.2, [1500, 2600], 160), 0.22 * sr, 0.35);
}

/** Pea whistle: two close tones chopped by the rolling pea, plus breath. */
export function whistle(sr: number, r: Rng, length: number): Buf {
  const n = seconds(sr, length);
  const out = buf(n + seconds(sr, 0.05));
  const f = range(r, 2820, 2980);
  const pea = drift(n, sr, 6, r);
  let a = 0,
    b = 0,
    p = 0,
    air = 0;
  for (let i = 0; i < n; i += 1) {
    const t = i / sr;
    const blow = Math.min(1, t / 0.025, (length - t) / 0.05);
    const k = 1 + 0.02 * (blow - 1);
    a += (TAU * f * k) / sr;
    b += (TAU * (f * 1.069) * k) / sr;
    p += (TAU * (34 + 8 * pea[i]!)) / sr;
    air = air * 0.3 + (r() * 2 - 1) * 0.7;
    const chop = 0.62 + 0.38 * Math.sin(p);
    out[i] =
      blow *
      ((Math.sin(a) + 0.7 * Math.sin(b)) * chop +
        0.1 * Math.sin(2 * a) +
        0.05 * air);
  }
  return run(out, biquad('peak', sr, f, 1.5, 3));
}

/** A dozen people clap for a moment; each pair of hands has its own tone. */
export function applause(sr: number, r: Rng): Buf {
  const length = 2.9;
  const out = buf(seconds(sr, length));
  for (let k = 0; k < 13; k += 1) {
    const f = range(r, 850, 2100),
      q = range(r, 1, 2.4);
    const every = range(r, 0.2, 0.3);
    const g = 0.3 + 0.7 * r();
    let t = range(r, 0, 0.45);
    const stop = range(r, 1.6, 2.7);
    while (t < stop) {
      const fade = Math.min(1, (stop - t) / 0.7);
      burst(
        out,
        sr,
        r,
        t,
        range(r, 0.014, 0.026),
        'band',
        f * range(r, 0.92, 1.08),
        q,
        g * fade * range(r, 0.6, 1),
        0.0006,
      );
      t += every * range(r, 0.9, 1.1);
    }
  }
  return high(out, sr, 350);
}

// ---- chess and ludo ----

const PIECE: Mode[] = [
  [610, 0.6, 0.032],
  [1290, 1, 0.03],
  [2280, 0.6, 0.02],
  [3650, 0.3, 0.012],
];
const BOARD: Mode[] = [
  [176, 0.6, 0.07],
  [318, 0.5, 0.05],
  [540, 0.3, 0.035],
];
export function piecePlace(sr: number, r: Rng): Buf {
  const out = buf(seconds(sr, 0.3));
  // Felt under the piece: a soft contact, then it rocks once.
  strike(out, sr, 0.003, vary(PIECE, r, 0.05), 0.6, 0.0018);
  strike(out, sr, 0.003, vary(BOARD, r, 0.05), 0.8, 0.0028);
  strike(out, sr, range(r, 0.03, 0.05), vary(PIECE, r, 0.05), 0.13, 0.0012);
  return burst(out, sr, r, 0.002, 0.025, 'low', 1600, 0.7, 0.1, 0.002);
}
export function pieceLift(sr: number, r: Rng): Buf {
  const out = buf(seconds(sr, 0.22));
  mix(out, rustle(sr, r, 0.09, [900, 2000], 60), 0, 0.3);
  return strike(out, sr, 0.03, vary(PIECE, r, 0.08), 0.22, 0.001);
}
export function pieceSlide(sr: number, r: Rng): Buf {
  const length = range(r, 0.26, 0.36);
  const n = seconds(sr, length);
  const x = band(pink(n, r), sr, 620, 0.6);
  mix(x, band(pink(n, r), sr, 1900, 0.8), 0, 0.35);
  const rub = drift(n, sr, 34, r);
  shape(x, (i) => hump(n, 0.8)(i) * (0.4 + 0.9 * rub[i]!));
  return mix(buf(n + seconds(sr, 0.05)), x);
}
export function pieceCapture(sr: number, r: Rng): Buf {
  const out = buf(seconds(sr, 0.45));
  strike(out, sr, 0.003, vary(PIECE, r, 0.05), 0.8, 0.0004);
  strike(out, sr, 0.018, vary(PIECE, r, 0.12), 0.4, 0.0005);
  return mix(out, piecePlace(sr, r), range(r, 0.1, 0.13) * sr, 0.9);
}
export function pieceTopple(sr: number, r: Rng): Buf {
  const out = buf(seconds(sr, 1));
  let t = 0.004,
    g = 1,
    gap = range(r, 0.1, 0.13);
  for (let i = 0; i < 7; i += 1) {
    strike(out, sr, t, vary(PIECE, r, 0.09), g * 0.7, 0.0006);
    strike(out, sr, t, vary(BOARD, r), g * 0.7, 0.002);
    t += gap;
    gap *= 0.78;
    g *= 0.6;
  }
  return mix(out, pieceSlide(sr, r), 0.15 * sr, 0.12);
}
export function tokenStep(sr: number, r: Rng): Buf {
  const out = buf(seconds(sr, 0.18));
  strike(
    out,
    sr,
    0.003,
    vary(
      [
        [940, 0.7, 0.022],
        [1880, 1, 0.018],
        [3300, 0.5, 0.01],
      ],
      r,
      0.04,
    ),
    0.8,
    0.0007,
  );
  return strike(out, sr, 0.003, vary(BOARD, r), 0.5, 0.002);
}
export function tokenHome(sr: number, r: Rng): Buf {
  const out = buf(seconds(sr, 1));
  mix(out, tokenStep(sr, r));
  bar(out, sr, 0.06, 659.3, 0.4);
  bar(out, sr, 0.17, 987.8, 0.45);
  return out;
}

const DIE: Mode[] = [
  [1720, 0.8, 0.014],
  [3150, 1, 0.012],
  [5400, 0.6, 0.008],
];
export function diceShake(sr: number, r: Rng): Buf {
  const out = buf(seconds(sr, 0.62));
  let t = 0.01;
  while (t < 0.5) {
    const g = range(r, 0.4, 1);
    strike(out, sr, t, vary(DIE, r, 0.08), g, 0.0003);
    // The cup answers with a low, woody note.
    strike(
      out,
      sr,
      t,
      vary(
        [
          [540, 0.7, 0.03],
          [1090, 0.5, 0.02],
        ],
        r,
        0.06,
      ),
      g,
      0.0009,
    );
    t += range(r, 0.028, 0.07);
  }
  return out;
}
export function diceRoll(sr: number, r: Rng): Buf {
  const out = buf(seconds(sr, 1.2));
  let t = 0.004,
    g = 1,
    gap = range(r, 0.12, 0.16);
  while (g > 0.06 && t < 1) {
    strike(out, sr, t, vary(DIE, r, 0.1), g, 0.0003);
    strike(out, sr, t, vary(BOARD, r, 0.08), g * 1.1, 0.0012);
    // Between the hops it tumbles over an edge.
    if (g > 0.15)
      strike(out, sr, t + gap * 0.45, vary(DIE, r, 0.12), g * 0.25, 0.0003);
    t += gap;
    gap *= range(r, 0.72, 0.86);
    g *= range(r, 0.6, 0.78);
  }
  return out;
}

// ---- interface ----

/** Short soft tones on a wooden bar: [time, Hz, loudness, ring]. */
export function tones(
  sr: number,
  length: number,
  list: readonly (readonly [number, number, number, number?])[],
): Buf {
  const out = buf(seconds(sr, length));
  for (const [t, f, g, ring] of list) bar(out, sr, t, f, g, ring);
  return out;
}
/** Button: a fingertip on glass, not a beep. */
export function tap(sr: number, r: Rng, f: number, soft = 0.0012): Buf {
  const out = buf(seconds(sr, 0.12));
  strike(
    out,
    sr,
    0.002,
    vary(
      [
        [f, 1, 0.022],
        [f * 2.3, 0.4, 0.012],
        [f * 4.1, 0.15, 0.006],
      ],
      r,
      0.015,
    ),
    1,
    soft,
  );
  strike(out, sr, 0.002, [[190, 0.35, 0.02]], 1, 0.003);
  return out;
}
export function phone(sr: number, r: Rng, opens: boolean): Buf {
  const out = buf(seconds(sr, 0.75));
  mix(out, rustle(sr, r, 0.2, [900, 2200], 90), 0, 0.35);
  const [a, b] = opens ? [523.3, 784] : [784, 523.3];
  bar(out, sr, 0.12, a, 0.35, 0.3);
  bar(out, sr, 0.2, b, 0.4, 0.4);
  return out;
}
export function message(sr: number): Buf {
  return tones(sr, 1.3, [
    [0.004, 880, 0.8, 0.6],
    [0.13, 1174.7, 1, 0.7],
    [0.42, 880, 0.35, 0.5],
    [0.55, 1174.7, 0.45, 0.6],
  ]);
}
export function paper(sr: number, r: Rng, opens: boolean): Buf {
  const out = buf(seconds(sr, 0.9));
  const folds = opens ? 3 : 2;
  for (let i = 0; i < folds; i += 1) {
    mix(
      out,
      rustle(sr, r, range(r, 0.2, 0.32), [900, 3600], 260),
      (0.01 + i * range(r, 0.15, 0.19)) * sr,
      opens ? 0.6 + 0.2 * i : 0.9 - 0.3 * i,
    );
    burst(
      out,
      sr,
      r,
      0.14 + i * 0.17,
      0.03,
      'band',
      range(r, 500, 900),
      0.7,
      0.25,
      0.002,
    );
  }
  return out;
}
