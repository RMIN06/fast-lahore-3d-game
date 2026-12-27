import {
  biquad,
  buf,
  drift,
  mix,
  range,
  run,
  seconds,
  shape,
  TAU,
} from '../world/audio-dsp';
import type { Buf, Rng } from '../world/audio-dsp';

// One throat for everybody who laughs in the game, calculated (own work, nobody
// real). Air presses through two folds that shut with a sharp edge, never twice
// quite alike; behind them a mouth with four resonances opens and closes with
// every "ha". A laugh begins with a snort or a breath, comes in two or three
// groups, each lower and slower, with a breath in between, and ends in air.

export type LaughKind = 'giggle' | 'snort' | 'chuckle' | 'open';
export interface Laugher {
  woman: boolean;
  /** Pitch (Hz) of the first "ha"; everything after it is lower. */
  top: number;
  /** Length of the throat against that of a man: moves all resonances. */
  size: number;
  /** 0 a clear voice … 1 a rough one. */
  rough: number;
}

/** Nothing in a laugh is brighter than this (Hz). */
const CEILING = 6000;
/** Deepest pitch at the very end (Hz). */
const FLOOR = { man: 120, woman: 220 };

/** Somebody of about twenty. */
export function laugher(r: Rng, woman = r() < 0.45): Laugher {
  return {
    woman,
    top: woman ? range(r, 315, 380) : range(r, 190, 260),
    size: woman ? range(r, 1.12, 1.2) : range(r, 0.96, 1.05),
    rough: range(r, 0.15, 0.7),
  };
}

/** Four resonances of a mouth (Hz), for a man. */
type Mouth = readonly [number, number, number, number];
const NEARLY_SHUT: Mouth = [430, 1250, 2350, 3400],
  WIDE: Mouth = [740, 1290, 2500, 3500],
  SMILE: Mouth = [560, 1620, 2600, 3550],
  ROUND: Mouth = [560, 980, 2400, 3400],
  NOSE: Mouth = [300, 1050, 2200, 3300];
const WIDTH: Mouth = [95, 120, 170, 260];

interface Push {
  /** When (s) and how long until the next one. */
  t: number;
  long: number;
  /** Pitch at its highest point; 0: only air. */
  f: number;
  gain: number;
  /** 0 full voice … 1 whisper. */
  air: number;
  mouth: Mouth;
  /** 1: air is drawn in, 0: a "ha", -1: air through the nose, -2: a long sigh. */
  way: 1 | 0 | -1 | -2;
}

/** The pushes of the belly, one after the other: the plan of a laugh. */
export function plan(r: Rng, who: Laugher, kind: LaughKind, long: number) {
  const out: Push[] = [];
  const floor = who.woman ? FLOOR.woman : FLOOR.man;
  const lips = r();
  const mouth: Mouth =
    kind === 'chuckle' || kind === 'snort'
      ? NEARLY_SHUT
      : lips < 0.55
        ? WIDE
        : lips < 0.8
          ? SMILE
          : ROUND;
  const loud = { giggle: 0.75, snort: 0.6, chuckle: 0.8, open: 1 }[kind];
  const thin = { giggle: 0.45, snort: 0.6, chuckle: 0.35, open: 0.16 }[kind];
  const pace = { giggle: 5.3, snort: 4.7, chuckle: 4.5, open: 4.8 }[kind];
  let t = 0.012;
  const add = (p: Partial<Push> & Pick<Push, 'long' | 'way'>) => {
    out.push({ t, f: 0, gain: 1, air: 1, mouth, ...p });
    t += p.long;
  };
  // It bursts out through the nose, or one draws breath for it.
  if (kind === 'snort' || r() < 0.35) {
    add({
      long: range(r, 0.13, 0.2),
      way: -1,
      gain: kind === 'snort' ? 1.3 : 0.45,
      mouth: NOSE,
    });
    t += range(r, 0.03, 0.07);
  } else if (kind === 'open' && r() < 0.5) {
    add({ long: range(r, 0.2, 0.28), way: 1, gain: 0.3 });
    t += 0.02;
  }
  const first = kind === 'open' ? 5 : kind === 'giggle' ? 4 : 3;
  let every = 1 / (pace * range(r, 0.92, 1.08)),
    pitch = kind === 'chuckle' ? who.top * 0.86 : who.top,
    force = loud;
  for (let group = 0; group < 3; group += 1) {
    const many = Math.max(2, first - group + Math.round(range(r, -0.8, 1.2)));
    for (let i = 0; i < many; i += 1) {
      const k = i / many;
      // Uneven on purpose: a machine laughs in time, a person does not.
      const step =
        every *
        (1 + 0.12 * k) *
        (1 + (r() < 0.5 ? -1 : 1) * range(r, 0.08, 0.32));
      if (t + step > long - 0.18) break;
      const voiced = r() > thin * 0.55 || (group === 0 && i < 2);
      add({
        long: step,
        way: 0,
        f: voiced
          ? Math.max(
              floor * 1.02,
              pitch * (1 - 0.24 * k) * range(r, 0.97, 1.03),
            )
          : 0,
        gain: force * (1 - 0.35 * k) * range(r, 0.78, 1) * (i ? 1 : 0.9),
        air: Math.min(1, thin + 0.25 * k + 0.12 * group),
      });
    }
    every *= range(r, 1.1, 1.18);
    pitch *= range(r, 0.8, 0.86);
    force *= 0.62;
    if (group === 2 || t > long - 0.75) break;
    if (kind === 'giggle' && group === 1) break;
    // Out of breath: quickly in again.
    add({
      long: range(r, 0.2, 0.32),
      way: 1,
      gain: loud * range(r, 0.22, 0.36),
      mouth: SMILE,
    });
    t += range(r, 0.02, 0.06);
  }
  // What is left goes out as air.
  const rest = Math.min(range(r, 0.3, 0.5), long - t - 0.02);
  if (rest > 0.12) add({ long: rest, way: -2, gain: loud * 0.22 });
  return out;
}

/** One person laughs, added into `out` from `at` seconds on, for up to `long`. */
export function laugh(
  out: Buf,
  sr: number,
  r: Rng,
  o: {
    at?: number;
    long: number;
    kind: LaughKind;
    who?: Laugher;
    gain?: number;
  },
): void {
  const who = o.who ?? laugher(r);
  const pushes = plan(r, who, o.kind, o.long);
  const n = seconds(sr, o.long);
  const x = buf(n);
  const wobble = drift(n, sr, 7, r);
  const floor = who.woman ? FLOOR.woman : FLOOR.man;
  // Four resonances in a row, as in a real mouth (state and factors).
  const s1 = new Float64Array(4),
    s2 = new Float64Array(4),
    a = new Float64Array(4),
    b = new Float64Array(4),
    c = new Float64Array(4);
  const loss = [0, 1, 2, 3].map((i) =>
    Math.exp((-Math.PI * WIDTH[i as 0] * who.size) / sr),
  );
  let p = -1,
    push: Push | undefined,
    phase = 0,
    open = 0.62,
    cycle = 1,
    strong = 1,
    soft = 0,
    flutter = 0;
  for (let i = 0; i < n; i += 1) {
    const t = i / sr;
    while (p + 1 < pushes.length && t >= pushes[p + 1]!.t) {
      p += 1;
      push = pushes[p]!;
    }
    const u = push ? (t - push.t) / push.long : 2;
    let voice = 0,
      air = 0,
      wide = 0,
      f = 200;
    if (push && u < 1) {
      if (push.way === 0) {
        // "h" first, then the folds meet; they part again before the next one.
        const from = 0.27,
          to = 0.86;
        const v = (u - from) / (to - from);
        air =
          u < from
            ? 0.75 * Math.sin((Math.PI * 0.5 * u) / from) ** 1.3
            : 0.75 * Math.max(0, 1 - (u - from) / (1 - from)) ** 1.2 + 0.05;
        if (push.f > 0 && v > 0 && v < 1) {
          voice = Math.min(1, v / 0.16) * (1 - v) ** 0.75 * 1.25;
          wide = Math.sin(Math.PI * Math.min(1, v * 0.8 + 0.12));
          // Up a little and then clearly down, within every single "ha".
          f = push.f * (0.95 + 0.12 * Math.min(1, v / 0.22) - 0.3 * v);
        } else if (!push.f) {
          air *= 1.15;
          wide = 0.5;
        }
        air *= 0.35 + 0.75 * push.air;
        voice *= 1 - 0.65 * push.air;
      } else if (push.way === 1) {
        air = Math.sin(Math.PI * u) ** 1.2 * (0.7 + 0.3 * u);
        wide = 0.2 + 0.6 * u;
      } else if (push.way === -1) {
        // The soft palate flaps a few times.
        flutter += (34 - 12 * u) / sr;
        air =
          Math.min(1, u / 0.06) *
          (1 - u) ** 1.1 *
          (0.45 + 0.55 * Math.max(0, Math.sin(TAU * flutter)));
      } else {
        air = Math.min(1, u / 0.15) * (1 - u) ** 1.6;
        wide = 0.7 - 0.5 * u;
      }
      air *= push.gain;
      voice *= push.gain;
    }
    // The folds: open, shut with a sharp edge, stay shut. Each time different.
    phase +=
      (Math.max(floor * 0.8, f) * cycle * (0.98 + 0.04 * wobble[i]!)) / sr;
    if (phase >= 1) {
      phase -= Math.floor(phase);
      cycle = 1 + (r() - 0.5) * (0.018 + 0.05 * who.rough);
      strong = 1 + (r() - 0.5) * (0.14 + 0.5 * who.rough);
      open = 0.6 + 0.08 * r() + 0.1 * (push?.air ?? 0);
    }
    const peak = open * 0.76;
    let flow = 0,
      slope = 0;
    if (phase < peak) {
      flow = 0.5 - 0.5 * Math.cos((Math.PI * phase) / peak);
      slope = (0.5 * Math.PI * Math.sin((Math.PI * phase) / peak)) / peak;
    } else if (phase < open) {
      const q = (0.5 * Math.PI * (phase - peak)) / (open - peak);
      flow = Math.cos(q);
      slope = (-0.5 * Math.PI * Math.sin(q)) / (open - peak);
    }
    // The edge is rounder in a soft voice.
    soft += (slope - soft) * Math.min(1, (TAU * 4200) / sr);
    const hiss =
      (r() * 2 - 1) * air * (0.7 + 0.6 * flow * Math.min(1, voice * 3));
    let y = soft * strong * voice * 0.11 + hiss * 1.5;
    if ((i & 31) === 0) {
      const m = push?.mouth ?? WIDE;
      for (let j = 0; j < 4; j += 1) {
        const k = j as 0;
        const hz =
          (NEARLY_SHUT[k] + (m[k] - NEARLY_SHUT[k]) * (m === NOSE ? 1 : wide)) *
          who.size;
        const d = loss[k]!;
        b[k] = 2 * d * Math.cos((TAU * Math.min(hz, sr * 0.45)) / sr);
        c[k] = -d * d;
        a[k] = 1 - b[k]! - c[k]!;
      }
    }
    for (let j = 0; j < 4; j += 1) {
      const v = a[j]! * y + b[j]! * s1[j]! + c[j]! * s2[j]!;
      s2[j] = s1[j]!;
      s1[j] = v;
      y = v;
    }
    x[i] = y;
  }
  run(x, biquad('high', sr, who.woman ? 170 : 95));
  // An open mouth in a room: brighter than the throat alone.
  run(x, biquad('shelf', sr, 1700, 0.7, 13));
  // Twice, so that hardly anything is left above it.
  for (let i = 0; i < 2; i += 1) run(x, biquad('low', sr, CEILING * 0.85));
  shape(x, (i) => Math.min(1, i / (0.004 * sr), (n - i) / (0.03 * sr)));
  mix(out, x, (o.at ?? 0) * sr, o.gain ?? 1);
}

/**
 * Many together: a few begin, the others catch it, some cannot stop. Two
 * channels: everybody sits somewhere else.
 */
export function company(
  sr: number,
  r: Rng,
  o: {
    many: number;
    long: number;
    /** Until when the last ones begin (s). */
    late: number;
    /** So many are carried away; the others only chuckle and giggle. */
    open?: number;
    stereo?: boolean;
  },
): Buf[] {
  const out = [buf(seconds(sr, o.long)), buf(seconds(sr, o.long))];
  for (let i = 0; i < o.many; i += 1) {
    const at = i === 0 ? 0.01 : 0.05 + (o.late - 0.05) * r() ** 1.7;
    const kind: LaughKind =
      i === 0 || r() < (o.open ?? 0.6)
        ? 'open'
        : r() < 0.5
          ? 'giggle'
          : 'chuckle';
    const long = Math.min(o.long - at - 0.05, range(r, 1.5, 3.4));
    if (long < 0.7) continue;
    const one = buf(seconds(sr, long));
    laugh(one, sr, r, { kind, long, who: laugher(r) });
    const gain = 0.3 + 0.7 * r() ** 1.4,
      side = o.stereo ? range(r, 0.1, 0.9) : 0.5;
    mix(out[0]!, one, at * sr, gain * Math.cos((side * Math.PI) / 2));
    if (o.stereo)
      mix(
        out[1]!,
        one,
        (at + r() * 0.0005) * sr,
        gain * Math.sin((side * Math.PI) / 2),
      );
  }
  return o.stereo ? out : [out[0]!];
}
