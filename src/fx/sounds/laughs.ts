import {
  blur,
  buf,
  drift,
  high,
  low,
  mix,
  range,
  seconds,
  shape,
  sweep,
} from '../../world/audio-dsp';
import type { Buf, Rng } from '../../world/audio-dsp';
import type { Recipes } from '../recipe';

// People who laugh, gasp and cheer: breath and throat, nobody real (own work).

type Vowel = readonly [number, number, number];
const HA: Vowel = [760, 1220, 2550],
  HE: Vowel = [540, 1780, 2600],
  HO: Vowel = [480, 860, 2400],
  AH: Vowel = [700, 1120, 2500],
  EE: Vowel = [330, 2150, 2900],
  OH: Vowel = [450, 820, 2450];

interface Syllable {
  t: number;
  long: number;
  pitch: readonly [number, number];
  vowel: Vowel;
  to?: Vowel;
  gain: number;
  /** Share of breath 0..1, and breath before the tone (s). */
  air: number;
  puff?: number;
}
/** One syllable of one throat. */
function voice(out: Buf, sr: number, r: Rng, s: Syllable): void {
  const n = seconds(sr, s.long);
  const x = buf(n);
  const shake = drift(n, sr, 9, r);
  const puff = s.puff ?? 0.03;
  let phase = r(),
    soft = 0;
  for (let i = 0; i < n; i += 1) {
    const k = i / n,
      t = i / sr;
    const f =
      (s.pitch[0] + (s.pitch[1] - s.pitch[0]) * k) * (0.97 + 0.06 * shake[i]!);
    phase += f / sr;
    phase -= Math.floor(phase);
    const open = phase < 0.58 ? Math.sin((Math.PI * phase) / 0.58) ** 1.4 : 0;
    const tone = Math.min(1, Math.max(0, (t - puff) / 0.02));
    const breath =
      (r() * 2 - 1) * (t < puff + 0.02 ? 0.5 : s.air * (0.15 + 0.4 * open));
    x[i] = (open - soft) * 6 * tone + breath * 0.55;
    soft = open;
  }
  const y = new Float32Array(x) as Buf,
    z = new Float32Array(x) as Buf;
  const to = s.to ?? s.vowel;
  const way = (j: 0 | 1 | 2) => (i: number) =>
    s.vowel[j] + ((to[j] - s.vowel[j]) * i) / n;
  sweep(x, sr, 'band', way(0), 4);
  sweep(y, sr, 'band', way(1), 7);
  sweep(z, sr, 'band', way(2), 8);
  mix(x, y, 0, 0.7);
  mix(x, z, 0, 0.32);
  shape(x, (i) => {
    const t = i / sr,
      left = (n - i) / sr;
    return Math.min(1, t / 0.014) * Math.min(1, left / (s.long * 0.45)) ** 1.3;
  });
  mix(out, x, s.t * sr, s.gain);
}

/** "Hahaha…": every ha falls, the last ones are only breath. */
function laugh(
  out: Buf,
  sr: number,
  r: Rng,
  from: number,
  base: number,
  gain: number,
  most = 9,
) {
  const kind = r();
  const vowel = kind < 0.6 ? HA : kind < 0.8 ? HE : HO;
  const times = Math.round(range(r, most * 0.55, most));
  let t = from;
  const high_ = range(r, 1.25, 1.6);
  if (r() < 0.45) {
    // Breath drawn in first.
    voice(out, sr, r, {
      t,
      long: 0.2,
      pitch: [base, base],
      vowel: HE,
      gain: gain * 0.35,
      air: 1,
      puff: 0.2,
    });
    t += 0.2;
  }
  for (let i = 0; i < times; i += 1) {
    const k = i / times;
    const p = base * (high_ - k * 0.42) * range(r, 0.95, 1.05);
    const long = range(r, 0.105, 0.145) * (1 + (i === times - 1 ? 0.9 : 0));
    voice(out, sr, r, {
      t,
      long,
      pitch: [p * 1.08, p * 0.8],
      vowel,
      gain: gain * (1 - k * 0.6) * range(r, 0.85, 1),
      air: 0.35 + k * 0.5,
      puff: 0.026,
    });
    t += long + range(r, 0.035, 0.065) + k * 0.03;
  }
}
const outdoors = (x: Buf, sr: number) => {
  high(x, sr, 150, 0.7);
  low(x, sr, 6500, 0.7);
  return x;
};

export default {
  /** One man, one woman. */
  man: {
    lufs: -21,
    takes: 6,
    out: 0.08,
    make: (sr, r) => {
      const out = buf(seconds(sr, 2.1));
      laugh(out, sr, r, 0.01, range(r, 118, 165), 1);
      return outdoors(out, sr);
    },
  },
  woman: {
    lufs: -21,
    takes: 6,
    out: 0.08,
    make: (sr, r) => {
      const out = buf(seconds(sr, 2.1));
      laugh(out, sr, r, 0.01, range(r, 215, 285), 1, 10);
      return outdoors(out, sr);
    },
  },
  /** Everybody bursts out laughing. */
  crowd: {
    lufs: -17,
    takes: 3,
    out: 0.4,
    make: (sr, r) => {
      const out = buf(seconds(sr, 4.6));
      for (let i = 0; i < 26; i += 1)
        laugh(
          out,
          sr,
          r,
          range(r, 0, i < 14 ? 0.4 : 2.3),
          r() < 0.6 ? range(r, 112, 175) : range(r, 205, 300),
          range(r, 0.25, 0.8),
          12,
        );
      outdoors(out, sr);
      const n = out.length;
      shape(out, (i) => Math.min(1, (n - i) / (sr * 1.3)));
      return blur(out, sr, 0.7, 0.18, 0.4);
    },
  },
  /** Five people draw their breath: "haaa!" */
  gasp: {
    lufs: -23,
    takes: 3,
    out: 0.15,
    make: (sr, r) => {
      const out = buf(seconds(sr, 1));
      for (let i = 0; i < 7; i += 1) {
        const base = r() < 0.55 ? range(r, 150, 210) : range(r, 260, 340);
        voice(out, sr, r, {
          t: range(r, 0, 0.12),
          long: range(r, 0.4, 0.65),
          pitch: [base, base * 1.35],
          vowel: HE,
          to: AH,
          gain: range(r, 0.4, 0.9),
          air: 1,
          puff: range(r, 0.12, 0.3),
        });
      }
      return blur(outdoors(out, sr), sr, 0.5, 0.15, 0.4);
    },
  },
  /** "Yeeeeh!" of a handful of friends. */
  cheer: {
    lufs: -18,
    takes: 3,
    out: 0.3,
    make: (sr, r) => {
      const out = buf(seconds(sr, 2.4));
      for (let i = 0; i < 12; i += 1) {
        const base = r() < 0.6 ? range(r, 190, 290) : range(r, 330, 470);
        voice(out, sr, r, {
          t: range(r, 0, 0.35),
          long: range(r, 0.9, 1.8),
          pitch: [base, base * range(r, 0.8, 1.1)],
          vowel: r() < 0.5 ? EE : OH,
          to: AH,
          gain: range(r, 0.35, 0.9),
          air: 0.5,
        });
      }
      outdoors(out, sr);
      const n = out.length;
      shape(out, (i) => Math.min(1, (n - i) / (sr * 0.7)));
      return blur(out, sr, 0.8, 0.2, 0.4);
    },
  },
  /** One "Oye!" or "Aaah!" of somebody who is hit. */
  yelp: {
    lufs: -22,
    takes: 6,
    out: 0.08,
    make: (sr, r, take) => {
      const out = buf(seconds(sr, 0.6));
      const base = take % 2 ? range(r, 280, 360) : range(r, 175, 235);
      voice(out, sr, r, {
        t: 0.004,
        long: range(r, 0.32, 0.5),
        pitch: [base * 1.15, base * 0.82],
        vowel: r() < 0.5 ? OH : AH,
        to: r() < 0.5 ? EE : AH,
        gain: 1,
        air: 0.4,
      });
      return outdoors(out, sr);
    },
  },
} satisfies Recipes;
