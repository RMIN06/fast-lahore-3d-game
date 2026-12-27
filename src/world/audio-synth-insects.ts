import {
  blur,
  buf,
  high,
  low,
  mix,
  pink,
  range,
  scale,
  seconds,
  TAU,
} from './audio-dsp';
import type { Buf, Rng } from './audio-dsp';

// Field crickets of a warm evening, all synthesised (own work). They are meant
// to calm: low for an insect, every edge rounded, a few chirps and then a rest,
// and no insect keeps time with another. A loop is longer than half a minute,
// so nobody hears it come round.

/** Where the pitch of a field cricket lies here (Hz). */
const PITCH = [2600, 3600] as const;

/** One wing stroke: a soft swell, falling a little in pitch. */
function stroke(sr: number, r: Rng, f: number, long: number): Buf {
  const n = seconds(sr, long);
  const x = buf(n);
  const k = f * (1 + 0.008 * (r() - 0.5));
  // The other wing is a hair lower: without it this would be a test tone.
  let a = r() * TAU,
    b = r() * TAU;
  for (let i = 0; i < n; i += 1) {
    const u = i / n;
    const bend = 1.008 - 0.02 * u;
    a += (TAU * k * bend) / sr;
    b += (TAU * k * 0.976 * bend) / sr;
    x[i] = Math.sin(Math.PI * u) ** 2 * (Math.sin(a) + 0.22 * Math.sin(b));
  }
  return x;
}

/** One insect for the whole loop: two to five chirps, then a rest, never twice in the same way. */
function insect(
  out: Buf[],
  sr: number,
  r: Rng,
  length: number,
  f: number,
  gains: readonly number[],
  rest: readonly [number, number],
): void {
  const beat = range(r, 0.034, 0.041);
  let t = range(r, 0, rest[1]);
  const first = t;
  for (;;) {
    const chirps = 2 + Math.floor(r() * 4),
      every = range(r, 0.36, 0.66),
      loud = range(r, 0.6, 1),
      pitch = f * range(r, 0.985, 1.015);
    // The last rest runs over the end of the loop into the first chirp.
    if (t + chirps * every + rest[0] > length + first) return;
    for (let c = 0; c < chirps; c += 1) {
      const strokes = 3 + Math.floor(r() * 2);
      for (let p = 0; p < strokes; p += 1) {
        const g = (loud * (0.45 + (0.55 * (p + 1)) / strokes)) / (1 + 0.12 * c);
        const x = stroke(sr, r, pitch, beat * 0.86);
        const at = ((t + p * beat) % length) * sr;
        out.forEach((side, i) => mix(side, x, at, g * gains[i]!, true));
      }
      t += every * range(r, 0.88, 1.14);
    }
    t += range(r, rest[0], rest[1]);
  }
}

/** One cricket in the grass nearby (loop, half rate). */
export function nearCricket(sr: number, r: Rng): Buf {
  const length = 37;
  const out = buf(seconds(sr, length));
  insect([out], sr, r, length, range(r, 2850, 3250), [1], [1.2, 4]);
  // The grass around it gives a little back.
  return blur(out, sr, 0.35, 0.3, 0.5, true);
}

/** Seven of them over the whole garden, and the air of the night (stereo loop, half rate). */
export function nightBed(sr: number, r: Rng): Buf[] {
  const length = 33;
  const n = seconds(sr, length);
  const sides = [buf(n), buf(n)];
  for (let k = 0; k < 7; k += 1) {
    // Spread over the range, so that no two of them beat against each other.
    const f = PITCH[0] + ((PITCH[1] - PITCH[0]) * (k + range(r, 0.2, 0.8))) / 7;
    const side = (((k * 3) % 7) + 0.5) / 7,
      g = range(r, 0.35, 1);
    insect(
      sides,
      sr,
      r,
      length,
      f,
      [g * Math.cos((side * Math.PI) / 2), g * Math.sin((side * Math.PI) / 2)],
      [1, 4],
    );
  }
  return sides.map((side) => {
    const far = blur(side, sr, 1.1, 0.62, 0.5, true);
    const air = high(pink(n, r, true), sr, 160, 0.7, true);
    return mix(far, scale(low(air, sr, 700, 0.7, true), 0.1));
  });
}
