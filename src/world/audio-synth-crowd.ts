import {
  band,
  biquad,
  blur,
  burst,
  buf,
  drift,
  high,
  low,
  mix,
  pick,
  range,
  run,
  seconds,
  shape,
  sweep,
  white,
} from './audio-dsp';
import type { Buf, Rng } from './audio-dsp';
import { murmur } from './audio-synth-places';

// The people round a cricket ground: a loud hum between the balls, a roar for a
// boundary, "ooh!" when it was close, and the fielders who shout for a wicket.
// Only voices and hands, all synthesised (own work), nobody real.

/** Two throat resonances (Hz). */
type Vowel = readonly [number, number];
const AA: Vowel = [740, 1160],
  O: Vowel = [500, 880],
  U: Vowel = [360, 780],
  E: Vowel = [560, 1750],
  OPEN = [AA, AA, [680, 1250], E] as const satisfies readonly Vowel[];

interface Cry {
  /** Start and length (s). */
  t: number;
  long: number;
  from: Vowel;
  to: Vowel;
  /** Pitch (Hz) at the start, at a third, and at the end. */
  pitch: readonly [number, number, number];
  gain: number;
  /** How hoarse it is, 0..1. */
  rough: number;
}
/** One throat, shouting. */
function cry(out: Buf, sr: number, r: Rng, c: Cry): void {
  const n = seconds(sr, c.long);
  const x = buf(n);
  const wobble = drift(n, sr, 7, r);
  const [p0, p1, p2] = c.pitch;
  let phase = r(),
    soft = 0;
  for (let i = 0; i < n; i += 1) {
    const k = i / n;
    const f =
      k < 0.3 ? p0 + ((p1 - p0) * k) / 0.3 : p1 + ((p2 - p1) * (k - 0.3)) / 0.7;
    phase += (f * (0.97 + 0.06 * wobble[i]!)) / sr;
    phase -= Math.floor(phase);
    const open = phase < 0.55 ? Math.sin((Math.PI * phase) / 0.55) : 0;
    x[i] = (open - soft) * 5 + (r() * 2 - 1) * c.rough * (0.08 + 0.3 * open);
    soft = open;
  }
  const y = new Float32Array(x) as Buf;
  const at = (f: 0 | 1) => (i: number) =>
    c.from[f] + ((c.to[f] - c.from[f]) * i) / n;
  sweep(x, sr, 'band', at(0), 3.5);
  sweep(y, sr, 'band', at(1), 5);
  mix(x, y, 0, 0.8);
  shape(x, (i) => {
    const t = i / sr,
      left = (n - i) / sr;
    return (
      Math.min(1, t / 0.06) * Math.min(1, left / Math.min(0.45, c.long * 0.4))
    );
  });
  mix(out, x, c.t * sr, c.gain);
}
/** Pitch of somebody who shouts: mostly men, some women. */
const throat = (r: Rng) =>
  r() < 0.68 ? range(r, 165, 270) : range(r, 300, 430);

/** Many hands; `until` is when the last ones stop (s). */
function hands(
  out: Buf,
  sr: number,
  r: Rng,
  people: number,
  until: number,
  gain: number,
) {
  for (let k = 0; k < people; k += 1) {
    const f = range(r, 850, 2100),
      every = range(r, 0.17, 0.27),
      g = gain * (0.3 + 0.7 * r()),
      stop = until * range(r, 0.65, 1);
    let t = range(r, 0.1, 0.7);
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
}
/** The breath of a hundred more people behind the ones one can hear. */
function breath(
  out: Buf,
  sr: number,
  r: Rng,
  rise: number,
  end: number,
  gain: number,
) {
  const x = band(white(out.length, r), sr, 1050, 0.6);
  mix(x, band(white(out.length, r), sr, 2300, 0.8), 0, 0.5);
  shape(x, (i) => {
    const t = i / sr;
    return t < rise
      ? (t / rise) ** 1.5
      : Math.max(0, 1 - (t - rise) / (end - rise)) ** 1.6;
  });
  mix(out, x, 0, gain);
}
const outdoors = (out: Buf, sr: number) => {
  high(out, sr, 170, 0.7);
  low(out, sr, 5200, 0.7);
  return blur(out, sr, 1.2, 0.3, 0.5);
};

/** Everybody talks at once; the pieces overlap (fades of a second at both ends). */
export function crowdHum(sr: number, r: Rng): Buf {
  const out = murmur(sr, r, 6, 26, 1);
  // Now and then somebody calls something over the others.
  for (let k = 0; k < 4; k += 1) {
    const f = throat(r) * 0.9;
    cry(out, sr, r, {
      t: range(r, 0.8, 4.6),
      long: range(r, 0.25, 0.6),
      from: pick(r, OPEN),
      to: pick(r, [AA, O, E]),
      pitch: [f, f * range(r, 1.05, 1.3), f * 0.9],
      gain: range(r, 0.05, 0.14),
      rough: 0.3,
    });
  }
  const n = out.length;
  return shape(out, (i) => {
    const edge = Math.min(1, i / sr / 1.2, (n - i) / sr / 1.2);
    return 0.5 - 0.5 * Math.cos(Math.PI * edge);
  });
}
/** A boundary or a wicket: it breaks out within half a second and dies slowly. */
export function crowdRoar(sr: number, r: Rng): Buf {
  const out = buf(seconds(sr, 4.6));
  for (let k = 0; k < 34; k += 1) {
    const f = throat(r);
    const t = 0.02 + 0.55 * r() ** 1.6;
    cry(out, sr, r, {
      t,
      long: Math.min(4.2 - t, range(r, 1.1, 3.4)),
      from: pick(r, [AA, O, E]),
      to: pick(r, OPEN),
      pitch: [f * 0.85, f * range(r, 1.1, 1.4), f * range(r, 0.8, 1)],
      gain: 0.15 + 0.5 * r() ** 2,
      rough: range(r, 0.4, 1),
    });
  }
  breath(out, sr, r, 0.5, 4.2, 0.75);
  hands(out, sr, r, 24, 4.2, 0.3);
  // The chests of many people, not their teeth.
  run(out, biquad('peak', sr, 520, 0.6, 5));
  low(out, sr, 3000, 0.6);
  return outdoors(out, sr);
}
/** So close! Everybody at once, falling. */
export function crowdOoh(sr: number, r: Rng): Buf {
  const out = buf(seconds(sr, 2.2));
  for (let k = 0; k < 24; k += 1) {
    const f = throat(r) * 0.92;
    cry(out, sr, r, {
      t: 0.02 + 0.2 * r(),
      long: range(r, 0.8, 1.5),
      from: O,
      to: U,
      pitch: [f * 1.05, f * range(r, 1.15, 1.3), f * 0.72],
      gain: 0.2 + 0.5 * r() ** 2,
      rough: 0.3,
    });
  }
  breath(out, sr, r, 0.25, 1.7, 0.4);
  return outdoors(out, sr);
}
/** Keeper, bowler and slips ask the umpire: "How-zaaat?!" */
export function appeal(sr: number, r: Rng): Buf {
  const out = buf(seconds(sr, 1.9));
  for (let k = 0; k < 6; k += 1) {
    const f = range(r, 175, 285);
    const t = 0.02 + (k ? 0.16 * r() : 0);
    const gain = k ? range(r, 0.35, 0.8) : 1;
    const cut = range(r, 0.15, 0.2);
    cry(out, sr, r, {
      t,
      long: cut,
      from: AA,
      to: O,
      pitch: [f, f * 1.1, f * 1.15],
      gain,
      rough: 0.4,
    });
    burst(
      out,
      sr,
      r,
      t + cut - 0.03,
      0.07,
      'band',
      4100,
      1,
      0.16 * gain,
      0.015,
    );
    cry(out, sr, r, {
      t: t + cut + 0.02,
      long: range(r, 0.6, 1.1),
      from: AA,
      to: AA,
      pitch: [f * 1.35, f * range(r, 1.5, 1.65), f * 1.25],
      gain: gain * 1.2,
      rough: 0.7,
    });
  }
  return outdoors(out, sr);
}
