// Signal toolkit for the synthesised sound library: plain maths on Float32Array,
// no Web Audio, so it runs in a worker, in Node tests and in the offline
// measurements. Every random choice comes from a seeded generator: the same
// sound name always gives the same samples.

export type Rng = () => number;
export type Buf = Float32Array<ArrayBuffer>;

export const TAU = Math.PI * 2;
export const db = (d: number) => Math.pow(10, d / 20);

/** Seeded generator (mulberry32) from a text key. */
export function seeded(key: string): Rng {
  let h = 2166136261;
  for (let i = 0; i < key.length; i += 1)
    h = Math.imul(h ^ key.charCodeAt(i), 16777619);
  return () => {
    h = (h + 0x6d2b79f5) | 0;
    let t = Math.imul(h ^ (h >>> 15), 1 | h);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
export const range = (r: Rng, a: number, b: number) => a + (b - a) * r();
/** Even spread on a logarithmic (musical) scale. */
export const logRange = (r: Rng, a: number, b: number) =>
  a * Math.pow(b / a, r());
export const pick = <T>(r: Rng, list: readonly T[]): T =>
  list[Math.min(list.length - 1, Math.floor(r() * list.length))]!;

export const buf = (n: number): Buf => new Float32Array(Math.max(1, n | 0));
export const seconds = (sr: number, s: number) => Math.round(sr * s);

// ---- noise ----

export function white(n: number, r: Rng): Buf {
  const out = buf(n);
  for (let i = 0; i < n; i += 1) out[i] = r() * 2 - 1;
  return out;
}

/** Pink noise (-3 dB per octave), Paul Kellet's filter; `wrap` makes it loop. */
export function pink(n: number, r: Rng, wrap = false): Buf {
  const w = white(n, r);
  const out = buf(n);
  let b0 = 0,
    b1 = 0,
    b2 = 0,
    b3 = 0,
    b4 = 0,
    b5 = 0;
  for (let pass = wrap ? 0 : 1; pass < 2; pass += 1)
    for (let i = 0; i < n; i += 1) {
      const x = w[i]!;
      b0 = 0.99886 * b0 + x * 0.0555179;
      b1 = 0.99332 * b1 + x * 0.0750759;
      b2 = 0.969 * b2 + x * 0.153852;
      b3 = 0.8665 * b3 + x * 0.3104856;
      b4 = 0.55 * b4 + x * 0.5329522;
      b5 = -0.7616 * b5 - x * 0.016898;
      out[i] = 0.11 * (b0 + b1 + b2 + b3 + b4 + b5 + x * 0.5362);
    }
  return out;
}

/**
 * Slow random curve 0..1 with about `rate` changes per second that joins up
 * at the ends: gusts, crowd swells, drift.
 */
export function drift(n: number, sr: number, rate: number, r: Rng): Buf {
  const points = Math.max(3, Math.round((n / sr) * rate));
  const p = Array.from({ length: points }, () => r());
  const out = buf(n);
  for (let i = 0; i < n; i += 1) {
    const x = (i / n) * points;
    const k = Math.floor(x);
    const t = x - k;
    const a = p[(k + points - 1) % points]!,
      b = p[k % points]!,
      c = p[(k + 1) % points]!,
      d = p[(k + 2) % points]!;
    // Uniform cubic B-spline: smooth and never leaves 0..1.
    out[i] =
      ((1 - t) ** 3 * a +
        (3 * t ** 3 - 6 * t * t + 4) * b +
        (-3 * t ** 3 + 3 * t * t + 3 * t + 1) * c +
        t ** 3 * d) /
      6;
  }
  return out;
}

// ---- filters ----

export type FilterKind = 'low' | 'high' | 'band' | 'peak' | 'shelf';
export interface Biquad {
  b0: number;
  b1: number;
  b2: number;
  a1: number;
  a2: number;
}

/** RBJ cookbook filters. `gain` (dB) is for peak and high shelf only. */
export function biquad(
  kind: FilterKind,
  sr: number,
  f: number,
  q = Math.SQRT1_2,
  gain = 0,
): Biquad {
  const w = TAU * Math.min(f / sr, 0.49);
  const c = Math.cos(w),
    s = Math.sin(w),
    alpha = s / (2 * q);
  let b0 = 0,
    b1 = 0,
    b2 = 0,
    a0 = 1 + alpha,
    a1 = -2 * c,
    a2 = 1 - alpha;
  if (kind === 'low') {
    b1 = 1 - c;
    b0 = b2 = b1 / 2;
  } else if (kind === 'high') {
    b1 = -(1 + c);
    b0 = b2 = (1 + c) / 2;
  } else if (kind === 'band') {
    b0 = alpha;
    b2 = -alpha;
  } else {
    const A = Math.pow(10, gain / 40);
    if (kind === 'peak') {
      b0 = 1 + alpha * A;
      b1 = -2 * c;
      b2 = 1 - alpha * A;
      a0 = 1 + alpha / A;
      a2 = 1 - alpha / A;
    } else {
      const k = 2 * Math.sqrt(A) * alpha;
      b0 = A * (A + 1 + (A - 1) * c + k);
      b1 = -2 * A * (A - 1 + (A + 1) * c);
      b2 = A * (A + 1 + (A - 1) * c - k);
      a0 = A + 1 - (A - 1) * c + k;
      a1 = 2 * (A - 1 - (A + 1) * c);
      a2 = A + 1 - (A - 1) * c - k;
    }
  }
  return { b0: b0 / a0, b1: b1 / a0, b2: b2 / a0, a1: a1 / a0, a2: a2 / a0 };
}

/** Filter in place. `wrap` runs the loop twice so its ends join perfectly. */
export function run(x: Buf, f: Biquad, wrap = false): Buf {
  let z1 = 0,
    z2 = 0;
  const { b0, b1, b2, a1, a2 } = f;
  if (wrap)
    for (let i = 0; i < x.length; i += 1) {
      const v = x[i]!;
      const y = b0 * v + z1;
      z1 = b1 * v - a1 * y + z2;
      z2 = b2 * v - a2 * y;
    }
  for (let i = 0; i < x.length; i += 1) {
    const v = x[i]!;
    const y = b0 * v + z1;
    z1 = b1 * v - a1 * y + z2;
    z2 = b2 * v - a2 * y;
    x[i] = y;
  }
  return x;
}
export const low = (x: Buf, sr: number, f: number, q?: number, wrap = false) =>
  run(x, biquad('low', sr, f, q), wrap);
export const high = (x: Buf, sr: number, f: number, q?: number, wrap = false) =>
  run(x, biquad('high', sr, f, q), wrap);
export const band = (x: Buf, sr: number, f: number, q?: number, wrap = false) =>
  run(x, biquad('band', sr, f, q), wrap);

/**
 * Band-pass (or low-pass) whose centre moves: a stable state-variable filter.
 * `freq(i)` is asked every 16 samples.
 */
export function sweep(
  x: Buf,
  sr: number,
  kind: 'low' | 'band',
  freq: (i: number) => number,
  q = 1,
  wrap = false,
): Buf {
  let s1 = 0,
    s2 = 0,
    g = 0,
    a = 0;
  const k = 1 / q;
  for (let pass = wrap ? 0 : 1; pass < 2; pass += 1)
    for (let i = 0; i < x.length; i += 1) {
      if ((i & 15) === 0) {
        g = Math.tan(Math.PI * Math.min(freq(i) / sr, 0.45));
        a = 1 / (1 + g * (g + k));
      }
      const v = x[i]! - s2;
      const v1 = a * (s1 + g * v);
      const v2 = s2 + g * v1;
      s1 = 2 * v1 - s1;
      s2 = 2 * v2 - s2;
      if (pass === 1) x[i] = kind === 'low' ? v2 : v1 * k;
    }
  return x;
}

/**
 * Endless sine for loops: exactly `cycles` periods in `n` samples, by rotation
 * instead of Math.sin (about five times quicker).
 */
export function spinner(cycles: number, n: number, phase: number) {
  const w = (TAU * cycles) / n;
  const c = 2 * Math.cos(w);
  let y1 = Math.sin(phase - w),
    y2 = Math.sin(phase - 2 * w);
  return () => {
    const y = c * y1 - y2;
    y2 = y1;
    y1 = y;
    return y;
  };
}

// ---- building blocks ----

/** Add `src` into `out` at a sample position; `wrap` folds the end around. */
export function mix(
  out: Buf,
  src: Float32Array,
  at = 0,
  gain = 1,
  wrap = false,
): Buf {
  const n = out.length;
  let j = Math.round(at);
  for (let i = 0; i < src.length; i += 1, j += 1) {
    if (j >= n) {
      if (!wrap) break;
      j -= n;
    }
    if (j >= 0) out[j] = out[j]! + src[i]! * gain;
  }
  return out;
}

export const scale = (x: Buf, g: number): Buf => {
  for (let i = 0; i < x.length; i += 1) x[i] = x[i]! * g;
  return x;
};
export const shape = (x: Buf, env: (i: number) => number): Buf => {
  for (let i = 0; i < x.length; i += 1) x[i] = x[i]! * env(i);
  return x;
};

/** Smooth rise over `a` seconds, then exponential fall reaching -60 dB at `d`. */
export const attackDecay =
  (sr: number, a: number, d: number) =>
  (i: number): number => {
    const t = i / sr;
    const rise = t < a ? 0.5 - 0.5 * Math.cos((Math.PI * t) / a) : 1;
    return rise * Math.exp((-6.91 * Math.max(0, t - a)) / d);
  };
/** A hump that is 0 at both ends: sin^p. */
export const hump =
  (n: number, p = 1) =>
  (i: number): number =>
    Math.pow(Math.sin((Math.PI * Math.min(i, n)) / n), p);

/** One ringing part of an object: frequency (Hz), loudness, time to -60 dB (s). */
export type Mode = readonly [f: number, gain: number, t60: number];

/**
 * Hit an object: a contact pulse of `contact` seconds (soft things touch for
 * longer, which takes the highs away) rings its modes. Added into `out`.
 */
export function strike(
  out: Buf,
  sr: number,
  at: number,
  modes: readonly Mode[],
  gain = 1,
  contact = 0.0006,
  wrap = false,
): Buf {
  const start = Math.round(at * sr);
  const width = Math.max(2, Math.round(contact * sr));
  // The first touch is stiffer than the rest: a quarter of the push comes in a
  // fifth of the time, which keeps some of the highs of soft contacts.
  const stiff = Math.max(2, Math.round(width / 5));
  const n = out.length;
  for (const [f, level, t60] of modes) {
    if (f >= sr * 0.46 || t60 <= 0) continue;
    const r = Math.exp(-6.91 / (t60 * sr));
    const w = (TAU * f) / sr;
    const c1 = 2 * r * Math.cos(w),
      c2 = -r * r;
    const amp = level * gain * Math.sin(w) * 0.75 * (2 / width);
    const amp2 = level * gain * Math.sin(w) * 0.25 * (2 / stiff);
    const len = Math.min(
      Math.ceil(t60 * sr * 1.15) + width,
      wrap ? n : n - start,
    );
    let y1 = 0,
      y2 = 0;
    for (let i = 0; i < len; i += 1) {
      let push = 0;
      if (i < width)
        push = amp * (0.5 - 0.5 * Math.cos((TAU * (i + 0.5)) / width));
      if (i < stiff)
        push += amp2 * (0.5 - 0.5 * Math.cos((TAU * (i + 0.5)) / stiff));
      const y = push + c1 * y1 + c2 * y2;
      y2 = y1;
      y1 = y;
      let j = start + i;
      if (j >= n) j %= n;
      if (j >= 0) out[j] = out[j]! + y;
    }
  }
  return out;
}

/** Modes of an object with a little natural variation from hit to hit. */
export const vary = (modes: readonly Mode[], r: Rng, amount = 0.04): Mode[] =>
  modes.map(([f, g, t]) => [
    f * (1 + (r() * 2 - 1) * amount),
    g * (0.75 + 0.5 * r()),
    t * (0.85 + 0.3 * r()),
  ]);

/** A shaped burst of filtered noise added into `out`. */
export function burst(
  out: Buf,
  sr: number,
  r: Rng,
  at: number,
  length: number,
  kind: FilterKind,
  f: number,
  q: number,
  gain: number,
  attack = 0.001,
  wrap = false,
): Buf {
  const n = seconds(sr, length);
  const x = white(n, r);
  run(x, biquad(kind, sr, f, q));
  // Same loudness whatever the filter: `gain` compares with a mode's level.
  let power = 0;
  for (let i = 0; i < n; i += 1) power += x[i]! * x[i]!;
  scale(x, 0.4 / Math.sqrt(power / n + 1e-9));
  const env = attackDecay(sr, attack, Math.max(0.002, length * 0.9));
  // The envelope is not quite 0 at the end: take the last 10 % down to 0.
  const tail = Math.max(1, n * 0.1);
  for (let i = 0; i < n; i += 1)
    x[i] = x[i]! * env(i) * Math.min(1, (n - i) / tail);
  return mix(out, x, at * sr, gain, wrap);
}

/**
 * Many tiny random contacts: grit under a shoe, leaves, crackle, crumpled
 * paper. `density(t)` = grains per second at time t.
 */
export function grains(
  out: Buf,
  sr: number,
  r: Rng,
  from: number,
  to: number,
  density: (t: number) => number,
  grain: {
    f: readonly [number, number];
    length: readonly [number, number];
    q?: number;
    gain: number;
  },
  wrap = false,
): Buf {
  let t = from;
  const { f, length, q = 1.2, gain } = grain;
  while (t < to) {
    const d = Math.max(1, density(t));
    t += -Math.log(1 - r() * 0.9999) / d;
    if (t >= to) break;
    const n = Math.max(6, seconds(sr, range(r, length[0], length[1])));
    const { b0, b2, a1, a2 } = biquad('band', sr, logRange(r, f[0], f[1]), q);
    // Few loud grains, many quiet ones.
    const g = 3 * gain * Math.pow(r(), 2.2) * (r() < 0.5 ? -1 : 1);
    let z1 = 0,
      z2 = 0,
      j = Math.round(t * sr);
    for (let i = 0; i < n; i += 1, j += 1) {
      const e = Math.sin((Math.PI * i) / n);
      const v = (r() * 2 - 1) * e * e;
      const y = b0 * v + z1;
      z1 = z2 - a1 * y;
      z2 = b2 * v - a2 * y;
      if (j >= out.length) {
        if (!wrap) break;
        j -= out.length;
      }
      out[j] = out[j]! + y * g;
    }
  }
  return out;
}

/** Soft limit: straight up to `knee`, then bends towards 1. */
export const softClip = (x: Buf, knee = 0.7): Buf => {
  for (let i = 0; i < x.length; i += 1) {
    const v = Math.abs(x[i]!);
    if (v > knee)
      x[i] =
        Math.sign(x[i]!) *
        (knee + (1 - knee) * Math.tanh((v - knee) / (1 - knee)));
  }
  return x;
};

/** Diffuse echo of a real place (4 combs + 2 all-passes); `wet` 0..1. */
export function blur(
  x: Buf,
  sr: number,
  rt60: number,
  wet: number,
  damp = 0.45,
  wrap = false,
): Buf {
  const combs = [0.0297, 0.0371, 0.0411, 0.0437].map((s) => {
    const n = Math.round(s * sr);
    return { d: buf(n), i: 0, lp: 0, g: Math.pow(10, (-3 * s) / rt60) };
  });
  const passes = [0.0051, 0.0017].map((s) => ({
    d: buf(Math.round(s * sr)),
    i: 0,
  }));
  for (let pass = wrap ? 0 : 1; pass < 2; pass += 1)
    for (let i = 0; i < x.length; i += 1) {
      const v = x[i]!;
      let y = 0;
      for (const c of combs) {
        const o = c.d[c.i]!;
        c.lp = o * (1 - damp) + c.lp * damp;
        c.d[c.i] = v + c.lp * c.g;
        if (++c.i >= c.d.length) c.i = 0;
        y += o;
      }
      y *= 0.25;
      for (const a of passes) {
        const o = a.d[a.i]!;
        const u = y + o * 0.6;
        a.d[a.i] = u;
        y = o - u * 0.6;
        if (++a.i >= a.d.length) a.i = 0;
      }
      if (pass === 1) x[i] = v * (1 - wet) + y * wet;
    }
  return x;
}

// ---- finishing and measuring ----

/** Remove the constant offset and fade both ends to exact zero. */
export function tidy(x: Buf, sr: number, inS = 0.0008, outS = 0.012): Buf {
  let mean = 0;
  for (let i = 0; i < x.length; i += 1) mean += x[i]!;
  mean /= x.length;
  const a = Math.max(1, seconds(sr, inS)),
    b = Math.max(1, seconds(sr, outS));
  for (let i = 0; i < x.length; i += 1) {
    const head = Math.min(1, i / a),
      tail = Math.min(1, (x.length - 1 - i) / b);
    x[i] = (x[i]! - mean) * head * head * (3 - 2 * head) * tail;
  }
  return x;
}

export const peakOf = (channels: readonly Float32Array[]) => {
  let p = 0;
  for (const x of channels)
    for (let i = 0; i < x.length; i += 1) p = Math.max(p, Math.abs(x[i]!));
  return p;
};

/**
 * Loudness in LUFS (ITU-R BS.1770 K-weighting): the average for loops, or the
 * loudest 400 ms for one-shots.
 */
export function loudness(
  channels: readonly Float32Array[],
  sr: number,
  average = false,
): number {
  const block = average ? channels[0]!.length : Math.round(0.4 * sr);
  const hop = Math.max(1, Math.round(block / 4));
  const n = channels[0]!.length;
  const sums = new Float64Array(Math.ceil(n / hop));
  for (const x of channels) {
    const y = new Float32Array(x);
    run(y, biquad('shelf', sr, 1681.97, 0.7072, 4));
    run(y, biquad('high', sr, 38.14, 0.5003));
    for (let i = 0; i < n; i += 1)
      sums[Math.floor(i / hop)] = sums[Math.floor(i / hop)]! + y[i]! * y[i]!;
  }
  let best = 0;
  for (let i = 0; i < sums.length; i += 1) {
    let s = 0;
    for (let k = 0; k < 4 && i + k < sums.length; k += 1) s += sums[i + k]!;
    best = Math.max(best, s);
  }
  return -0.691 + 10 * Math.log10(best / block + 1e-12);
}

/** Bring a sound to a loudness (LUFS) without letting peaks pass `ceiling`. */
export function level(
  channels: Buf[],
  sr: number,
  lufs: number,
  average = false,
  ceiling = 0.95,
): Buf[] {
  const now = loudness(channels, sr, average);
  const g = db(lufs - now);
  for (const x of channels) scale(x, g);
  // A few single peaks above the ceiling are bent, not the whole sound lowered.
  if (peakOf(channels) > ceiling * 0.75)
    for (const x of channels)
      scale(softClip(scale(x, 1 / ceiling), 0.75), ceiling);
  return channels;
}
