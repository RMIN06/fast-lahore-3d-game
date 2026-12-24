import {
  attackDecay,
  band,
  buf,
  burst,
  grains,
  high,
  low,
  mix,
  pick,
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
} from './audio-dsp';
import type { Buf, Rng } from './audio-dsp';
import { bar, rustle } from './audio-synth-places';

// Sounds of the classroom games: marker, cough, paper, and the small game on
// the phone. All calculated, no recordings. Own work.

/** Felt tip on a glossy board: a dry rub with now and then a squeak. */
export function markerWrite(sr: number, r: Rng): Buf {
  const length = range(r, 0.09, 0.16);
  const n = seconds(sr, length);
  const out = buf(n + seconds(sr, 0.02));
  const rub = band(pink(n, r), sr, range(r, 1900, 3000), 0.9);
  shape(rub, (i) => Math.sin((Math.PI * i) / n) ** 0.7);
  mix(out, rub, 0, 1);
  burst(out, sr, r, 0.001, 0.012, 'band', 900, 1, 0.12, 0.001);
  if (r() < 0.35) {
    const f = range(r, 1500, 2300);
    let p = 0;
    const s = buf(n);
    for (let i = 0; i < n; i += 1) {
      p += (TAU * (f + 260 * Math.sin((i / n) * 5))) / sr;
      s[i] = Math.sin(p) * Math.sin((Math.PI * i) / n) ** 2 * 0.1;
    }
    mix(out, s);
  }
  return out;
}

export function markerCap(sr: number, r: Rng): Buf {
  const out = buf(seconds(sr, 0.16));
  burst(out, sr, r, 0.004, 0.03, 'band', 1300, 0.8, 0.25, 0.006);
  strike(
    out,
    sr,
    0.045,
    vary(
      [
        [1750, 1, 0.03],
        [3100, 0.7, 0.02],
        [5200, 0.3, 0.012],
      ],
      r,
    ),
    1,
    0.0004,
  );
  return out;
}

/** Two bursts of breath through a throat; no word, no real voice. */
export function cough(sr: number, r: Rng, f0: number): Buf {
  const out = buf(seconds(sr, 1.05));
  [0.02, 0.36].forEach((at, k) => {
    const length = range(r, 0.2, 0.26);
    const n = seconds(sr, length);
    const breath = white(n, r);
    let p = 0;
    const f = f0 * range(r, 0.95, 1.1);
    // Air first, then the rough voice falls.
    for (let i = 0; i < n; i += 1) {
      const t = i / n;
      p += (TAU * f * (1.35 - 0.6 * t) * (1 + 0.05 * Math.sin(i * 0.031))) / sr;
      const buzz = Math.sign(Math.sin(p)) * 0.55 + Math.sin(p) * 0.6;
      const voiced = Math.min(1, Math.max(0, (t - 0.06) * 9)) * (1 - t);
      breath[i] = breath[i]! * (0.85 - 0.5 * t) + buzz * voiced * 0.75;
    }
    const chest = band(breath, sr, f0 * 5.4, 1.1),
      mouth = band(breath, sr, f0 * 10.5, 1.4);
    const env = attackDecay(sr, 0.006, length * 1.25);
    const x = mix(scale(chest, 1.2), mouth, 0, 0.8);
    mix(x, high(breath, sr, 2400), 0, 0.16);
    shape(x, (i) => env(i) * Math.min(1, (n - i) / (n * 0.15)));
    mix(out, x, at * sr, k ? 0.75 : 1);
  });
  return out;
}

/** Breath shaped like syllables. */
export function whisper(sr: number, r: Rng): Buf {
  const out = buf(seconds(sr, 0.9));
  let t = 0.02;
  while (t < 0.72) {
    const length = range(r, 0.07, 0.15);
    const n = seconds(sr, length);
    const a = range(r, 900, 2400),
      b = range(r, 900, 2400);
    const x = sweep(white(n, r), sr, 'band', (i) => a + ((b - a) * i) / n, 1.3);
    shape(x, (i) => Math.sin((Math.PI * i) / n) ** 1.3);
    mix(out, x, t * sr, range(r, 0.5, 1));
    if (r() < 0.4)
      burst(out, sr, r, t + length * 0.7, 0.06, 'high', 5200, 0.7, 0.1, 0.02);
    t += length + range(r, 0.005, 0.06);
  }
  return out;
}

// ---- the game on the phone: soft, dough and a hot pan ----

export function phoneTap(sr: number, r: Rng): Buf {
  const out = buf(seconds(sr, 0.16));
  strike(
    out,
    sr,
    0.002,
    vary(
      [
        [210, 1, 0.06],
        [420, 0.5, 0.035],
      ],
      r,
    ),
    1,
    0.004,
  );
  burst(out, sr, r, 0.002, 0.04, 'band', 700, 0.8, 0.35, 0.002);
  return out;
}
export function phoneSizzle(sr: number, r: Rng): Buf {
  const out = buf(seconds(sr, 0.75));
  bar(out, sr, 0.004, pick(r, [784, 880]), 0.5, 0.3);
  bar(out, sr, 0.075, pick(r, [1174.7, 1318.5]), 0.55, 0.45);
  const n = seconds(sr, 0.55);
  const hiss = high(pink(n, r), sr, 3200);
  shape(hiss, (i) => (1 - i / n) ** 1.6 * Math.min(1, i / 300) * 0.4);
  mix(out, hiss);
  return grains(out, sr, r, 0.01, 0.5, (t) => 160 * (1 - t), {
    f: [2500, 8000],
    length: [0.001, 0.004],
    gain: 0.5,
  });
}
export function phoneMiss(sr: number, r: Rng): Buf {
  const out = buf(seconds(sr, 0.5));
  const n = seconds(sr, 0.36);
  let p = 0;
  const s = buf(n);
  for (let i = 0; i < n; i += 1) {
    p += (TAU * (420 - 270 * (i / n))) / sr;
    s[i] = Math.sin(p) * Math.sin((Math.PI * i) / n) * 0.5;
  }
  mix(out, s, 0.003 * sr);
  burst(out, sr, r, 0.34, 0.09, 'low', 500, 0.8, 0.8, 0.002);
  return out;
}
/** The motor of a phone on a leg: felt more than heard. */
export function phoneBuzz(sr: number, r: Rng): Buf {
  const n = seconds(sr, 0.44);
  const out = buf(n);
  const f = range(r, 152, 160);
  for (let i = 0; i < n; i += 1) {
    const t = i / sr;
    const s = Math.sin(TAU * f * t);
    out[i] =
      (s + 0.5 * Math.sin(TAU * f * 2 * t + 1) + 0.35 * s ** 5) *
      Math.min(1, i / (0.03 * sr), (n - i) / (0.05 * sr));
  }
  return low(out, sr, 1400);
}
/** Three falling notes: caught. */
export function scoldSting(sr: number, r: Rng): Buf {
  const out = buf(seconds(sr, 1.3));
  bar(out, sr, 0.004, 392, 0.8, 0.35);
  bar(out, sr, 0.16, 370, 0.8, 0.35);
  bar(out, sr, 0.32, 277.2, 1, 0.8);
  bar(out, sr, 0.32, 138.6, 0.8, 0.8);
  burst(out, sr, r, 0.32, 0.12, 'low', 260, 0.7, 0.5, 0.002);
  return out;
}

// ---- paper ----

export function paperCrumple(sr: number, r: Rng): Buf {
  const out = buf(seconds(sr, 0.8));
  for (let i = 0; i < 3; i += 1)
    mix(
      out,
      rustle(sr, r, range(r, 0.2, 0.28), [1300, 4600], 520),
      (0.004 + i * range(r, 0.15, 0.2)) * sr,
      1 - i * 0.15,
    );
  return out;
}
export function paperHit(sr: number, r: Rng): Buf {
  const out = buf(seconds(sr, 0.14));
  burst(out, sr, r, 0.002, 0.03, 'band', range(r, 700, 1100), 0.8, 0.8, 0.0015);
  return grains(out, sr, r, 0.002, 0.07, () => 380, {
    f: [1800, 6500],
    length: [0.001, 0.004],
    gain: 0.6,
  });
}
/** Into the bin: the wall of thin metal answers. */
export function paperBin(sr: number, r: Rng): Buf {
  const out = buf(seconds(sr, 0.6));
  strike(
    out,
    sr,
    0.003,
    vary(
      [
        [188, 0.8, 0.16],
        [342, 1, 0.2],
        [598, 0.6, 0.16],
        [1040, 0.35, 0.1],
      ],
      r,
    ),
    1,
    0.002,
  );
  mix(out, paperHit(sr, r), 0.001 * sr, 0.6);
  strike(
    out,
    sr,
    0.15,
    vary(
      [
        [350, 0.5, 0.12],
        [610, 0.3, 0.1],
      ],
      r,
    ),
    0.4,
    0.002,
  );
  mix(out, paperHit(sr, r), 0.15 * sr, 0.35);
  return out;
}
