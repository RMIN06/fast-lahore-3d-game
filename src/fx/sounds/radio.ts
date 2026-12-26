import {
  band,
  blur,
  buf,
  burst,
  drift,
  high,
  low,
  mix,
  pick,
  pink,
  range,
  scale,
  seconds,
  shape,
  softClip,
  strike,
  sweep,
  TAU,
  white,
} from '../../world/audio-dsp';
import type { Buf, Mode, Rng } from '../../world/audio-dsp';
import type { Recipes } from '../recipe';

// The sound buttons of the campus radio, its telephone and its lamp. All
// computed (own work): no instrument, no recording of anybody.

/** Two throat resonances (Hz). */
type Vowel = readonly [number, number];
const HA: Vowel = [760, 1220],
  HE: Vowel = [560, 1850],
  HO: Vowel = [480, 900],
  HI: Vowel = [340, 2300];

/** One voiced puff of a throat, added into `out`. */
function puff(
  out: Buf,
  sr: number,
  r: Rng,
  p: {
    t: number;
    long: number;
    from: number;
    to: number;
    vowel: Vowel;
    end?: Vowel;
    gain: number;
    rough: number;
    attack?: number;
    wrap?: boolean;
  },
) {
  const n = seconds(sr, p.long);
  const x = buf(n);
  const wobble = drift(n, sr, 11, r);
  let phase = r(),
    soft = 0;
  for (let i = 0; i < n; i += 1) {
    const f = p.from + (p.to - p.from) * (i / n);
    phase += (f * (0.97 + 0.06 * wobble[i]!)) / sr;
    phase -= Math.floor(phase);
    const open = phase < 0.55 ? Math.sin((Math.PI * phase) / 0.55) : 0;
    x[i] = (open - soft) * 5 + (r() * 2 - 1) * p.rough * (0.1 + 0.35 * open);
    soft = open;
  }
  const y = new Float32Array(x) as Buf;
  const end = p.end ?? p.vowel;
  const at = (k: 0 | 1) => (i: number) =>
    p.vowel[k] + ((end[k] - p.vowel[k]) * i) / n;
  sweep(x, sr, 'band', at(0), 3.4);
  sweep(y, sr, 'band', at(1), 5);
  mix(x, y, 0, 0.75);
  const a = p.attack ?? 0.02;
  shape(x, (i) => {
    const t = i / sr,
      left = (n - i) / sr;
    return Math.min(1, t / a) * Math.min(1, left / Math.min(0.12, p.long / 2));
  });
  mix(out, x, seconds(sr, p.t), p.gain, p.wrap);
}

/** Somebody laughs: ha, ha, ha, falling and running out of breath. */
function laugh(
  out: Buf,
  sr: number,
  r: Rng,
  at: number,
  woman: boolean,
  gain: number,
  many = 5 + Math.floor(r() * 5),
) {
  const base = woman ? range(r, 270, 400) : range(r, 135, 215);
  const vowel = pick(r, woman ? [HA, HE, HI] : [HA, HA, HO, HE]);
  let t = at;
  const every = range(r, 0.15, 0.22);
  for (let i = 0; i < many; i += 1) {
    const k = i / many;
    const f = base * (1.35 - 0.45 * k) * range(r, 0.94, 1.06);
    puff(out, sr, r, {
      t,
      long: every * range(r, 0.55, 0.72),
      from: f * 1.08,
      to: f * 0.9,
      vowel,
      gain: gain * (1 - 0.55 * k) * range(r, 0.8, 1),
      rough: 0.55,
    });
    t += every * range(r, 0.92, 1.1) * (1 + k * 0.25);
  }
}

function crowd(sr: number, r: Rng): Buf {
  const out = buf(seconds(sr, 3));
  for (let i = 0; i < 17; i += 1)
    laugh(
      out,
      sr,
      r,
      range(r, 0.02, i < 8 ? 0.35 : 1),
      r() < 0.45,
      range(r, 0.4, 1),
    );
  const air = band(white(out.length, r), sr, 1200, 0.6);
  shape(air, (i) => {
    const t = i / sr;
    return 0.16 * Math.min(1, t / 0.3) * Math.max(0, 1 - t / 2.6) ** 1.5;
  });
  mix(out, air);
  shape(out, (i) => Math.min(1, (3 - i / sr) / 0.8));
  high(out, sr, 160);
  return blur(out, sr, 0.5, 0.2, 0.6);
}

/** "Wrong!": two rough low tones. */
function buzzer(sr: number, r: Rng): Buf {
  const n = seconds(sr, 0.95);
  const out = buf(n);
  const f = 148 * range(r, 0.985, 1.015);
  let a = 0,
    b = 0;
  for (let i = 0; i < n; i += 1) {
    a += f / sr;
    b += (f * 1.49) / sr;
    const sq = (p: number) => Math.tanh(4 * Math.sin(TAU * p));
    out[i] = 0.6 * sq(a) + 0.45 * sq(b) + 0.05 * (r() * 2 - 1);
  }
  low(out, sr, 2300);
  return shape(out, (i) => {
    const t = i / sr;
    return Math.min(1, t / 0.008) * Math.min(1, (0.95 - t) / 0.05);
  });
}

/** Hee-haw: in through a narrow throat, out through a wide one. */
function donkey(sr: number, r: Rng): Buf {
  const out = buf(seconds(sr, 3.1));
  let t = 0.03;
  for (let i = 0; i < 3; i += 1) {
    const g = [1, 0.95, 0.6][i]!,
      f = range(r, 0.95, 1.05);
    puff(out, sr, r, {
      t,
      long: 0.42,
      from: 430 * f,
      to: 760 * f,
      vowel: HI,
      end: HE,
      gain: 0.75 * g,
      rough: 1.5,
      attack: 0.09,
    });
    puff(out, sr, r, {
      t: t + 0.44,
      long: 0.52,
      from: 255 * f,
      to: 165 * f,
      vowel: HE,
      end: HO,
      gain: 1.25 * g,
      rough: 1.1,
      attack: 0.03,
    });
    t += 1;
  }
  return high(softClip(out), sr, 120);
}

/** The rubber horn of a rickshaw: pom, pom! */
function horn(sr: number, r: Rng): Buf {
  const out = buf(seconds(sr, 0.95));
  const base = 262 * range(r, 0.97, 1.03);
  for (const [at, long, k] of [
    [0.01, 0.2, 1],
    [0.32, 0.46, 0.985],
  ] as const) {
    const n = seconds(sr, long);
    const x = buf(n);
    let p = 0;
    for (let i = 0; i < n; i += 1) {
      const t = i / n;
      p += (base * k * (0.93 + 0.09 * Math.min(1, t * 6) - 0.05 * t)) / sr;
      const s = p - Math.floor(p);
      x[i] = (s < 0.38 ? 1 : -0.6) * (0.9 + 0.1 * r());
    }
    band(x, sr, 760, 0.8);
    shape(
      x,
      (i) => Math.min(1, i / sr / 0.018) * Math.min(1, (n - i) / sr / 0.05),
    );
    mix(out, x, seconds(sr, at));
  }
  return out;
}

/** Thunder of a bad film: the crack at once, then the roll. */
function thunder(sr: number, r: Rng): Buf {
  const n = seconds(sr, 3.2);
  const out = buf(n);
  for (let i = 0; i < 6; i += 1)
    burst(
      out,
      sr,
      r,
      0.01 + i * range(r, 0.02, 0.05),
      range(r, 0.05, 0.14),
      'band',
      range(r, 700, 2400),
      0.7,
      0.8 - i * 0.1,
      0.0015,
    );
  const roll = pink(n, r);
  low(roll, sr, 420, 0.6);
  high(roll, sr, 38);
  const g = drift(n, sr, 8, r);
  shape(roll, (i) => {
    const t = i / n;
    return Math.min(1, t / 0.012) * (1 - t) ** 1.7 * (0.5 + 1.5 * g[i]!) * 3.2;
  });
  mix(out, roll);
  return softClip(out, 0.6);
}

function clapping(sr: number, r: Rng): Buf {
  const out = buf(seconds(sr, 3.2));
  for (let k = 0; k < 24; k += 1) {
    const f = range(r, 850, 2100),
      every = range(r, 0.16, 0.26),
      g = 0.3 + 0.7 * r(),
      stop = range(r, 2, 3);
    let t = range(r, 0.02, 0.4);
    while (t < stop) {
      const fade = Math.min(1, (stop - t) / 0.8);
      burst(
        out,
        sr,
        r,
        t,
        0.02,
        'band',
        f * range(r, 0.92, 1.08),
        1.5,
        g * fade * range(r, 0.6, 1),
        0.0006,
      );
      t += every * range(r, 0.9, 1.1);
    }
  }
  for (let i = 0; i < 4; i += 1)
    puff(out, sr, r, {
      t: range(r, 0.2, 1.1),
      long: range(r, 0.6, 1),
      from: range(r, 260, 420),
      to: range(r, 300, 460),
      vowel: HO,
      end: HA,
      gain: 0.35,
      rough: 0.7,
      attack: 0.1,
    });
  return high(out, sr, 250);
}

/** One cricket in a very quiet room. */
function cricket(sr: number, r: Rng): Buf {
  const n = seconds(sr, 2.3);
  const out = buf(n);
  const f = 4300 * range(r, 0.96, 1.04);
  for (let c = 0; c < 4; c += 1)
    for (let p = 0; p < 4; p += 1) {
      const from = seconds(sr, 0.05 + c * 0.56 + p * 0.047),
        m = seconds(sr, 0.034);
      for (let i = 0; i < m && from + i < n; i += 1) {
        const e = Math.sin((Math.PI * i) / m) ** 2;
        const t = i / sr;
        out[from + i] =
          e *
          (0.4 + 0.2 * p) *
          (Math.sin(TAU * f * t) + 0.25 * Math.sin(TAU * f * 1.98 * t));
      }
    }
  return out;
}

/** The old telephone of the studio. */
function ring(sr: number, r: Rng): Buf {
  const out = buf(seconds(sr, 1.6));
  const bell: Mode[] = [
    [1180, 1, 0.35],
    [1490, 0.8, 0.3],
    [2710, 0.35, 0.16],
    [3930, 0.2, 0.1],
  ];
  for (let t = 0.01; t < 0.9; t += 0.047)
    strike(out, sr, t * range(r, 0.995, 1.005), bell, 0.4, 0.0005);
  return out;
}

const click = (sr: number, r: Rng, f: number, long = 0.05): Buf => {
  const out = buf(seconds(sr, long + 0.05));
  strike(
    out,
    sr,
    0.002,
    [
      [f, 1, long],
      [f * 2.4, 0.5, long * 0.5],
      [f * 4.7, 0.3, long * 0.3],
    ],
    1,
    0.0006,
  );
  burst(out, sr, r, 0.002, 0.012, 'band', f * 3, 0.8, 0.5, 0.0005);
  return out;
};

/** The loudspeakers scream because of the forbidden button. */
function howl(sr: number, r: Rng): Buf {
  const n = seconds(sr, 3);
  const out = buf(n);
  const wob = drift(n, sr, 3, r);
  let a = 0,
    b = 0;
  for (let i = 0; i < n; i += 1) {
    const t = i / sr;
    const f = 620 + 900 * Math.min(1, t / 1.1) ** 0.6 + 60 * wob[i]!;
    a += f / sr;
    b += (f * 2.01) / sr;
    const up = Math.min(1, t / 0.5) ** 2 * Math.min(1, (3 - t) / 0.5);
    out[i] =
      up * (Math.tanh(1.6 * Math.sin(TAU * a)) + 0.3 * Math.sin(TAU * b)) * 0.7;
  }
  return blur(low(out, sr, 3600), sr, 0.7, 0.3, 0.5);
}

/** Somebody talks on a telephone and one hears only how, not what. */
function babble(sr: number, r: Rng, base: number): Buf {
  const long = 7;
  const out = buf(seconds(sr, long));
  let t = 0.05;
  while (t < long - 0.3) {
    const words = 3 + Math.floor(r() * 5);
    const start = range(r, 1.05, 1.35);
    for (let i = 0; i < words && t < long - 0.3; i += 1) {
      const d = range(r, 0.1, 0.2);
      const f = base * (start - 0.3 * (i / words)) * range(r, 0.94, 1.08);
      puff(out, sr, r, {
        t,
        long: d,
        from: f,
        to: f * range(r, 0.88, 1.06),
        vowel: pick(r, [HA, HE, HO, HI]),
        end: pick(r, [HA, HE, HO]),
        gain: range(r, 0.6, 1),
        rough: 0.35,
      });
      if (r() < 0.4)
        burst(
          out,
          sr,
          r,
          t + d,
          0.05,
          'band',
          range(r, 1800, 2900),
          1,
          0.25,
          0.008,
        );
      t += d + range(r, 0.015, 0.05);
    }
    t += range(r, 0.12, 0.3);
  }
  high(out, sr, 420);
  low(out, sr, 2900);
  return out;
}

export default {
  buzzer: { lufs: -20, takes: 2, out: 0.02, make: buzzer },
  crowd: { lufs: -19, takes: 4, out: 0.1, make: crowd },
  donkey: { lufs: -18, takes: 3, out: 0.05, make: donkey },
  horn: { lufs: -18, takes: 3, out: 0.02, make: horn },
  thunder: { lufs: -18, takes: 3, half: true, out: 0.3, make: thunder },
  applause: { lufs: -21, takes: 3, out: 0.2, make: clapping },
  cricket: { lufs: -24, takes: 3, out: 0.02, make: cricket },
  /** Somebody behind the glass, or on the lawn. */
  giggle: {
    lufs: -25,
    takes: 5,
    out: 0.05,
    make: (sr, r, take) => {
      const out = buf(seconds(sr, 1.5));
      laugh(out, sr, r, 0.01, take % 5 < 3, 1, 5);
      return out;
    },
  },
  gasp: {
    lufs: -26,
    takes: 3,
    out: 0.05,
    make: (sr, r) => {
      const out = buf(seconds(sr, 0.75));
      for (let i = 0; i < 5; i += 1)
        puff(out, sr, r, {
          t: 0.01 + r() * 0.12,
          long: range(r, 0.3, 0.5),
          from: range(r, 220, 420),
          to: range(r, 260, 480),
          vowel: HO,
          gain: range(r, 0.5, 1),
          rough: 2,
          attack: 0.05,
        });
      return out;
    },
  },
  ring: { lufs: -24, takes: 2, out: 0.1, make: ring },
  pickup: {
    lufs: -27,
    takes: 2,
    out: 0.02,
    make: (sr, r) => {
      const out = buf(seconds(sr, 0.45));
      mix(out, click(sr, r, 420, 0.06));
      mix(out, click(sr, r, 610, 0.05), seconds(sr, 0.09), 0.7);
      const line = band(white(seconds(sr, 0.3), r), sr, 1500, 0.8);
      shape(line, (i) => 0.12 * Math.min(1, i / sr / 0.05));
      return mix(out, line, seconds(sr, 0.12));
    },
  },
  /** Toot, toot, toot. */
  hangup: {
    lufs: -26,
    takes: 1,
    out: 0.02,
    make: (sr, r) => {
      const out = buf(seconds(sr, 1.5));
      mix(out, click(sr, r, 380, 0.07));
      for (let k = 0; k < 3; k += 1)
        for (let i = 0; i < seconds(sr, 0.22); i += 1) {
          const t = i / sr;
          const e = Math.min(1, t / 0.01) * Math.min(1, (0.22 - t) / 0.01);
          const at = seconds(sr, 0.25 + k * 0.42) + i;
          out[at] = 0.5 * e * Math.sin(TAU * 425 * t);
        }
      return out;
    },
  },
  lamp: {
    lufs: -26,
    takes: 2,
    out: 0.05,
    make: (sr, r) => {
      const out = buf(seconds(sr, 0.6));
      mix(out, click(sr, r, 210, 0.12));
      const n = seconds(sr, 0.45),
        hum = buf(n);
      for (let i = 0; i < n; i += 1)
        hum[i] =
          0.12 * Math.sin(TAU * 100 * (i / sr)) * Math.sin((Math.PI * i) / n);
      return mix(out, hum, seconds(sr, 0.05));
    },
  },
  flip: {
    lufs: -28,
    takes: 2,
    out: 0.01,
    make: (sr, r) => click(sr, r, 900, 0.07),
  },
  button: {
    lufs: -30,
    takes: 4,
    out: 0.01,
    make: (sr, r) => {
      const out = buf(seconds(sr, 0.16));
      mix(out, click(sr, r, 320, 0.04));
      return mix(out, scale(click(sr, r, 700, 0.03), 0.5), seconds(sr, 0.05));
    },
  },
  howl: { lufs: -17, takes: 1, out: 0.1, make: howl },
  /** A tear of tape over a cover that somebody could not leave alone. */
  tape: {
    lufs: -27,
    takes: 1,
    out: 0.03,
    make: (sr, r) => {
      const n = seconds(sr, 0.8),
        x = white(n, r);
      sweep(x, sr, 'band', (i) => 1400 + (2600 * i) / n, 1.2);
      const g = drift(n, sr, 60, r);
      return shape(
        x,
        (i) =>
          Math.min(1, i / sr / 0.03) *
          Math.min(1, (n - i) / sr / 0.1) *
          g[i]! ** 2,
      );
    },
  },
  low: {
    lufs: -24,
    takes: 1,
    loop: true,
    half: true,
    make: (sr, r) => babble(sr, r, 128),
  },
  high: {
    lufs: -24,
    takes: 1,
    loop: true,
    half: true,
    make: (sr, r) => babble(sr, r, 235),
  },
  /** The line itself, under every call. */
  line: {
    lufs: -44,
    takes: 1,
    loop: true,
    half: true,
    make: (sr, r) => {
      const n = seconds(sr, 6);
      const x = band(pink(n, r, true), sr, 1300, 0.7, true);
      const ticks = buf(n);
      for (let i = 0; i < 14; i += 1)
        ticks[Math.floor(range(r, 0.05, 0.95) * n)] = range(r, -0.6, 0.6);
      mix(x, band(ticks, sr, 1800, 1.5, true), 0, 1.5);
      return x;
    },
  },
} satisfies Recipes;
