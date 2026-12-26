import {
  band,
  blur,
  buf,
  drift,
  high,
  low,
  mix,
  pick,
  range,
  seconds,
  shape,
  softClip,
  sweep,
  white,
} from '../../world/audio-dsp';
import type { Buf, Rng } from '../../world/audio-dsp';
import type { Recipes } from '../recipe';

// People who laugh, calculated: a throat that opens and closes, a mouth with
// three resonances, and the short pushes of the belly. No recordings. Own work.

/** Resonances of a mouth that laughs: ha, heh, ho, hee. */
const MOUTHS = [
  [820, 1280, 2650],
  [600, 1750, 2600],
  [520, 960, 2500],
  [360, 2150, 2900],
] as const;

interface Laugh {
  /** When it begins, and how long (s). */
  t: number;
  long: number;
  /** Highest pitch of the voice (Hz). */
  pitch: number;
  mouth: readonly [number, number, number];
  /** Pushes per second. */
  rate: number;
  gain: number;
  /** 0 a full voice … 1 only air. */
  air: number;
}

/** One person, from the first "ha" to the breath at the end. */
function laugh(out: Buf, sr: number, r: Rng, l: Laugh) {
  const n = seconds(sr, l.long);
  const x = buf(n);
  const wobble = drift(n, sr, 5, r);
  // Every push is a little different, and they get slower and weaker.
  const pushes: { from: number; to: number; g: number; up: number }[] = [];
  let at = 0;
  while (at < l.long - 0.1) {
    const k = at / l.long;
    const every = ((1 + 0.45 * k) / l.rate) * range(r, 0.88, 1.12);
    pushes.push({
      from: at,
      to: at + every,
      g: (1 - 0.75 * k) * range(r, 0.6, 1) * (at === 0 ? 0.8 : 1),
      up: range(r, 0.93, 1.09),
    });
    at += every;
  }
  let p = 0,
    phase = r(),
    last = 0;
  for (let i = 0; i < n; i += 1) {
    const t = i / sr,
      k = t / l.long;
    while (p < pushes.length - 1 && t >= pushes[p]!.to) p += 1;
    const push = pushes[p]!;
    const u = Math.min(1, (t - push.from) / (push.to - push.from));
    // "h" first, then the voice, which falls within the push.
    const open = u < 0.2 ? u / 0.2 : Math.max(0, 1 - (u - 0.2) / 0.62);
    const voiced = u < 0.12 ? 0 : Math.min(1, (u - 0.12) / 0.1) * open ** 0.7;
    const f =
      l.pitch *
      push.up *
      (1 - 0.34 * k) *
      (1.1 - 0.24 * u) *
      (0.98 + 0.05 * wobble[i]!);
    phase += f / sr;
    phase -= Math.floor(phase);
    const fold = phase < 0.58 ? Math.sin((Math.PI * phase) / 0.58) : 0;
    const noise = r() * 2 - 1;
    x[i] =
      push.g *
      ((fold - last) * 5.5 * voiced * (1 - 0.8 * l.air) +
        noise *
          (0.16 * voiced * fold + (0.1 + 0.32 * l.air) * open ** 1.4) *
          (u < 0.2 ? 1.5 : 1));
    last = fold;
  }
  const y = buf(n);
  l.mouth.forEach((f, i) => {
    const [q, g] = (
      [
        [4, 1],
        [6, 0.7],
        [7, 0.32],
      ] as const
    )[i]!;
    mix(y, band(new Float32Array(x) as Buf, sr, f, q), 0, g);
  });
  mix(y, high(x, sr, 3600), 0, 0.09);
  shape(y, (i) => Math.min(1, i / 60) * Math.min(1, (n - i) / (0.05 * sr)));
  mix(out, y, l.t * sr, l.gain);
  // No air left: a breath in, half with voice.
  if (r() < 0.55) {
    const m = seconds(sr, range(r, 0.22, 0.42));
    const b = sweep(white(m, r), sr, 'band', (i) => 1100 + (900 * i) / m, 1.6);
    shape(b, (i) => Math.sin((Math.PI * i) / m) ** 1.4);
    mix(out, b, (l.t + l.long + 0.03) * sr, l.gain * 0.22);
  }
}

/** Somebody who laughs; men and women of twenty. */
function person(r: Rng, t: number, long: number, gain: number): Laugh {
  const woman = r() < 0.4;
  return {
    t,
    long,
    gain,
    pitch: woman ? range(r, 330, 520) : range(r, 185, 330),
    mouth: pick(r, MOUTHS),
    rate: range(r, 4.1, 6.4),
    air: r() < 0.25 ? range(r, 0.5, 0.95) : range(r, 0, 0.3),
  };
}

/** A class: one begins, then everybody, and some cannot stop. */
function crowd(sr: number, r: Rng): Buf[] {
  const out = [buf(seconds(sr, 6.2)), buf(seconds(sr, 6.2))];
  for (let i = 0; i < 32; i += 1) {
    const late = i < 20 ? 0.05 + 0.4 * r() ** 1.5 : range(r, 0.6, 2.8);
    const long = Math.min(5.5 - late, range(r, 1.3, i % 4 ? 2.9 : 4.6));
    const one = buf(out[0]!.length);
    laugh(one, sr, r, person(r, late, long, 0.25 + 0.75 * r() ** 1.6));
    // Everybody sits somewhere else.
    const side = r();
    mix(out[0]!, one, 0, Math.cos((side * Math.PI) / 2));
    mix(
      out[1]!,
      one,
      Math.floor(r() * 0.0005 * sr),
      Math.sin((side * Math.PI) / 2),
    );
  }
  return out;
}

export default {
  /** One person who tries not to. */
  giggle: {
    lufs: -29,
    takes: 5,
    out: 0.08,
    make: (sr, r) => {
      const out = buf(seconds(sr, 1.35));
      const who = person(r, 0.01, range(r, 0.6, 0.85), 1);
      laugh(out, sr, r, { ...who, air: range(r, 0.45, 0.8), rate: 6.4 });
      return blur(out, sr, 0.5, 0.15);
    },
  },
  /** One person who does not try. */
  one: {
    lufs: -23,
    takes: 6,
    out: 0.08,
    make: (sr, r) => {
      const out = buf(seconds(sr, 2.2));
      laugh(out, sr, r, person(r, 0.01, range(r, 1.1, 1.6), 1));
      return blur(out, sr, 0.6, 0.18);
    },
  },
  /** Thirty people in the same room. */
  class: {
    lufs: -18,
    takes: 1,
    out: 0.3,
    make: (sr, r) =>
      crowd(sr, r).map((x) => blur(softClip(x, 0.9), sr, 0.8, 0.22)),
  },
  /** The same behind a closed door: the wood takes the bright part. */
  behind: {
    lufs: -21,
    takes: 1,
    out: 0.4,
    make: (sr, r) =>
      crowd(sr, r).map((x) => {
        const wall = low(low(new Float32Array(x) as Buf, sr, 780), sr, 950);
        // Under the door some of it comes through as it is.
        mix(wall, band(x, sr, 1700, 0.7), 0, 0.1);
        return blur(wall, sr, 1.7, 0.36, 0.55);
      }),
  },
} satisfies Recipes;
