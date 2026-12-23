import {
  attackDecay,
  band,
  biquad,
  blur,
  buf,
  db,
  drift,
  grains,
  high,
  hump,
  logRange,
  low,
  mix,
  pick,
  pink,
  range,
  run,
  scale,
  seconds,
  shape,
  spinner,
  strike,
  sweep,
  TAU,
  white,
} from './audio-dsp';
import type { Buf, Rng } from './audio-dsp';

// Outdoor sounds, all synthesised (own work): the birds of a Lahore garden,
// night crickets, wind in leaves, fountains and the traffic behind the wall.

// ---- birds ----

/**
 * One note of a bird: an oscillator with harmonics whose pitch follows
 * `freq(0..1)`, with the small pitch shake and breath of a real syrinx.
 */
function note(
  out: Buf,
  sr: number,
  r: Rng,
  at: number,
  length: number,
  freq: (t: number) => number,
  o: {
    gain?: number;
    harmonics?: readonly number[];
    /** Sharpness of the start and end: 1 = soft hump, 0.3 = abrupt. */
    edge?: number;
    /** Roughness: beats per second and depth 0..1 (crow, parakeet, myna). */
    rough?: readonly [number, number];
    breath?: number;
  } = {},
) {
  const { gain = 1, harmonics = [1, 0.18, 0.05], edge = 0.7 } = o;
  const n = seconds(sr, length);
  const start = Math.round(at * sr);
  let phase = r() * TAU,
    shake = 0,
    air = 0;
  const [rate, depth] = o.rough ?? [0, 0];
  let beat = r() * TAU;
  for (let i = 0; i < n && start + i < out.length; i += 1) {
    const t = i / n;
    shake += (r() * 2 - 1) * 0.02 - shake * 0.02;
    const f = freq(t) * (1 + shake * 0.02);
    phase += (TAU * f) / sr;
    beat += (TAU * rate * (1 + shake * 0.4)) / sr;
    let y = 0;
    for (let k = 0; k < harmonics.length; k += 1) {
      const fk = f * (k + 1);
      if (fk > sr * 0.42) break;
      y += harmonics[k]! * Math.sin(phase * (k + 1));
    }
    air = air * 0.6 + (r() * 2 - 1) * 0.4;
    y += air * (o.breath ?? 0.03);
    const am = 1 - depth * (0.5 + 0.5 * Math.sin(beat));
    out[start + i] =
      out[start + i]! +
      y * am * gain * Math.pow(Math.sin(Math.PI * t), edge) * (1 - 0.25 * t);
  }
}

const curve =
  (...p: number[]) =>
  (t: number) => {
    const x = t * (p.length - 1);
    const i = Math.min(p.length - 2, Math.floor(x));
    const u = x - i;
    const s = u * u * (3 - 2 * u);
    return p[i]! + (p[i + 1]! - p[i]!) * s;
  };

/** House sparrow: short "chilp" notes, uneven rhythm. */
export function sparrow(sr: number, r: Rng): Buf {
  const count = 3 + Math.floor(r() * 7);
  const out = buf(seconds(sr, 0.3 + count * 0.5));
  const base = range(r, 3000, 3700);
  let t = 0.01;
  for (let i = 0; i < count; i += 1) {
    const k = range(r, 0.94, 1.06) * base;
    const len = range(r, 0.055, 0.095);
    note(out, sr, r, t, len, curve(k * 0.95, k * 1.42, k * 1.12, k * 0.86), {
      gain: range(r, 0.6, 1),
      harmonics: [1, 0.32, 0.1],
      edge: 0.45,
      breath: 0.08,
    });
    if (r() < 0.45)
      note(
        out,
        sr,
        r,
        t + len + 0.012,
        len * 0.7,
        curve(k * 1.1, k * 1.24, k * 0.92),
        { gain: 0.5, harmonics: [1, 0.25], edge: 0.5 },
      );
    t += range(r, 0.2, 0.55);
  }
  return out;
}

/** Common myna: each motif two to four times, whistles, gurgles and croaks. */
export function myna(sr: number, r: Rng): Buf {
  const out = buf(seconds(sr, 3.6));
  let t = 0.01;
  while (t < 2.9) {
    const kind = Math.floor(r() * 4);
    const times = 2 + Math.floor(r() * 3);
    const f = range(r, 1500, 2300);
    for (let i = 0; i < times && t < 3.2; i += 1) {
      if (kind === 0) {
        // Liquid double whistle.
        note(out, sr, r, t, 0.11, curve(f, f * 1.35, f * 1.28), {
          harmonics: [1, 0.12, 0.05],
        });
        note(out, sr, r, t + 0.13, 0.14, curve(f * 1.5, f * 1.05, f * 0.95), {
          harmonics: [1, 0.15],
        });
        t += range(r, 0.32, 0.4);
      } else if (kind === 1) {
        // Gurgle: a low note beaten at about 45 per second.
        note(out, sr, r, t, 0.2, curve(f * 0.62, f * 0.7, f * 0.58), {
          harmonics: [1, 0.55, 0.3, 0.12],
          rough: [range(r, 38, 55), 0.85],
          gain: 0.8,
        });
        t += 0.25;
      } else if (kind === 2) {
        // Harsh "chake".
        note(out, sr, r, t, 0.12, curve(820, 900, 760), {
          harmonics: [0.3, 0.5, 0.9, 1, 0.7, 0.4, 0.2],
          rough: [95, 0.5],
          breath: 0.4,
          edge: 0.4,
          gain: 0.5,
        });
        t += range(r, 0.2, 0.28);
      } else {
        // "Kok": a dry pop.
        note(out, sr, r, t, 0.045, curve(1150, 920, 780), {
          harmonics: [1, 0.5, 0.2],
          edge: 0.35,
          gain: 0.9,
        });
        t += range(r, 0.13, 0.17);
      }
    }
    t += range(r, 0.08, 0.3);
  }
  return out;
}

/** House crow: hoarse "kaa", two to five times. */
export function crow(sr: number, r: Rng): Buf {
  const count = 2 + Math.floor(r() * 4);
  const gap = range(r, 0.36, 0.5);
  const out = buf(seconds(sr, count * gap + 0.4));
  const f = range(r, 430, 540);
  for (let i = 0; i < count; i += 1) {
    const len = range(r, 0.2, 0.29);
    note(
      out,
      sr,
      r,
      0.01 + i * gap * range(r, 0.95, 1.05),
      len,
      curve(f * 0.9, f * 1.1, f * 1.06, f * 0.82),
      {
        // Energy sits around the third to fifth harmonic, as in a real caw.
        harmonics: [0.25, 0.55, 1, 0.95, 0.75, 0.5, 0.32, 0.2, 0.12, 0.08],
        rough: [range(r, 62, 85), 0.55],
        breath: 0.5,
        edge: 0.4,
        gain: range(r, 0.7, 1),
      },
    );
  }
  run(out, biquad('peak', sr, 1550, 1.2, 7));
  run(out, biquad('peak', sr, 2900, 2, 4));
  return high(out, sr, 380);
}

/** Red-vented bulbul: a quick, cheerful whistled phrase. */
export function bulbul(sr: number, r: Rng): Buf {
  const out = buf(seconds(sr, 1.5));
  const f = range(r, 2050, 2500);
  const steps = pick(r, [
    [1, 1.28, 1.12, 1.42],
    [1.2, 1, 1.34, 1.1, 0.95],
    [1, 1.18, 1.4],
  ]);
  const times = r() < 0.5 ? 2 : 1;
  let t = 0.01;
  for (let k = 0; k < times; k += 1) {
    for (const s of steps) {
      const len = range(r, 0.075, 0.12);
      const g = f * s * range(r, 0.98, 1.02);
      note(
        out,
        sr,
        r,
        t,
        len,
        curve(g * range(r, 0.86, 0.98), g, g * range(r, 0.9, 1.12)),
        {
          harmonics: [1, 0.1, 0.04],
          edge: 0.8,
          gain: range(r, 0.7, 1),
        },
      );
      t += len + range(r, 0.018, 0.05);
    }
    t += 0.18;
  }
  return out;
}

/** Laughing dove: soft five-part coo. */
export function dove(sr: number, r: Rng): Buf {
  const out = buf(seconds(sr, 2));
  const f = range(r, 560, 660);
  let t = 0.02;
  for (const [len, k, g] of [
    [0.15, 0.94, 0.5],
    [0.28, 1.07, 1],
    [0.12, 1, 0.7],
    [0.2, 0.97, 0.8],
    [0.22, 0.9, 0.5],
  ] as const) {
    note(out, sr, r, t, len, curve(f * k * 0.96, f * k * 1.03, f * k * 0.95), {
      harmonics: [1, 0.06, 0.03],
      edge: 1.2,
      gain: g,
      rough: [24, 0.18],
      breath: 0.05,
    });
    t += len + range(r, 0.05, 0.09);
  }
  return out;
}

/** Black kite over the city: a whistle that breaks into a falling quaver. */
export function kite(sr: number, r: Rng): Buf {
  const out = buf(seconds(sr, 2.6));
  const f = range(r, 2300, 2700);
  note(out, sr, r, 0.02, 0.55, curve(f * 0.8, f * 1.12, f * 1.1), {
    harmonics: [1, 0.2, 0.07],
    edge: 0.7,
  });
  const beats = 10 + Math.floor(r() * 5);
  for (let i = 0; i < beats; i += 1) {
    const g = f * (1.1 - (0.32 * i) / beats);
    note(
      out,
      sr,
      r,
      0.58 + i * 0.1 * (1 + 0.25 * (i / beats)),
      0.095,
      curve(g, g * 1.06, g * 0.94),
      {
        harmonics: [1, 0.2, 0.07],
        edge: 0.6,
        gain: 0.95 - (0.75 * i) / beats,
      },
    );
  }
  return out;
}

/** Rose-ringed parakeets passing over: sharp "kee-ak" from a few birds. */
export function parakeet(sr: number, r: Rng): Buf {
  const out = buf(seconds(sr, 2.6));
  const calls = 5 + Math.floor(r() * 5);
  for (let i = 0; i < calls; i += 1) {
    const f = range(r, 1350, 1650);
    const at = 0.02 + (i + r() * 0.7) * (2.2 / calls);
    note(out, sr, r, at, range(r, 0.1, 0.15), curve(f, f * 1.28, f * 0.9), {
      harmonics: [0.5, 1, 0.75, 0.4, 0.2],
      rough: [range(r, 90, 120), 0.45],
      breath: 0.15,
      edge: 0.35,
      gain: range(r, 0.35, 1),
    });
  }
  return high(out, sr, 1100);
}

// ---- night ----

/** One field cricket close by: chirps of three or four pulses, loops. */
export function cricket(
  sr: number,
  r: Rng,
  length: number,
  trill: boolean,
): Buf {
  const out = buf(seconds(sr, length));
  const f = trill ? range(r, 5100, 5700) : range(r, 4300, 4750);
  const pulse = trill ? 0.0125 : 0.017;
  const period = trill ? 0.0185 : 0.0285;
  let t = 0.05;
  const end = length - 0.25;
  while (t < end) {
    const pulses = trill ? 45 + Math.floor(r() * 60) : 3 + Math.floor(r() * 2);
    for (let p = 0; p < pulses && t < end; p += 1) {
      const n = seconds(sr, pulse);
      const g = trill
        ? Math.min(1, p / 12, (pulses - p) / 12)
        : 0.55 + (0.45 * p) / pulses;
      const start = Math.round(t * sr);
      const k = f * (1 + 0.006 * (r() - 0.5));
      for (let i = 0; i < n; i += 1) {
        const u = i / n;
        // The file runs over the scraper: pitch falls slightly in each pulse.
        const ph = (TAU * k * (1.012 - 0.024 * u) * i) / sr;
        out[start + i] =
          out[start + i]! +
          g *
            Math.pow(Math.sin(Math.PI * u), 0.8) *
            (Math.sin(ph) + 0.06 * Math.sin(2 * ph));
      }
      t += period;
    }
    t += trill ? range(r, 0.5, 1.8) : range(r, 0.24, 0.4);
    if (!trill && r() < 0.1) t += range(r, 0.6, 1.6);
  }
  return out;
}

/** Many insects far away: a soft shimmering bed (stereo loop). */
export function nightBed(sr: number, r: Rng): Buf[] {
  const n = seconds(sr, 11);
  const l = buf(n),
    right = buf(n);
  for (let k = 0; k < 16; k += 1) {
    const f = logRange(r, 3300, 6400);
    const rate = range(r, 2, 3.4),
      pulses = range(r, 28, 58);
    // Whole numbers of cycles so the loop closes.
    const cyc = Math.round((f * n) / sr),
      cr = Math.round((rate * n) / sr),
      cp = Math.round((pulses * n) / sr);
    const life = drift(n, sr, 0.5, r);
    const pan = r(),
      g = Math.pow(r(), 1.5) * 0.4 + 0.08,
      p0 = r();
    const a = Math.cos((pan * Math.PI) / 2) * g,
      b = Math.sin((pan * Math.PI) / 2) * g;
    const tone = spinner(cyc, n, 0),
      slow = spinner(cr, n, TAU * p0),
      quick = spinner(cp, n, 0);
    for (let i = 0; i < n; i += 1) {
      const chirp = Math.max(0, slow() - 0.25);
      const y = tone() * chirp * (0.5 + 0.5 * quick()) * life[i]!;
      l[i] = l[i]! + y * a;
      right[i] = right[i]! + y * b;
    }
  }
  const air = (seedGain: number) =>
    scale(
      low(high(pink(n, r, true), sr, 180, 0.7, true), sr, 900, 0.7, true),
      seedGain,
    );
  return [
    blur(mix(l, air(0.12)), sr, 0.9, 0.45, 0.4, true),
    blur(mix(right, air(0.12)), sr, 0.9, 0.45, 0.4, true),
  ];
}

// ---- wind and leaves ----

/** Leaves moving in light gusts: thousands of small touches (stereo loop). */
export function leaves(sr: number, r: Rng): Buf[] {
  const length = 17;
  const n = seconds(sr, length);
  const gust = drift(n, sr, 0.42, r);
  const wind = (t: number) => {
    const g = gust[Math.min(n - 1, Math.floor(t * sr))]!;
    return Math.max(0, (g - 0.22) / 0.78);
  };
  const side = (): Buf => {
    const own = drift(n, sr, 1.1, r);
    // The hiss of a whole tree: broad and soft, brighter in a gust.
    const hiss = sweep(
      pink(n, r, true),
      sr,
      'band',
      (i) => 1500 + 2600 * gust[i]!,
      0.55,
      true,
    );
    shape(hiss, (i) => {
      const g = Math.max(0, gust[i]! - 0.2);
      return (0.05 + 1.5 * g * g) * (0.6 + 0.8 * own[i]!);
    });
    const out = hiss;
    grains(
      out,
      sr,
      r,
      0,
      length,
      (t) => 25 + 850 * Math.pow(wind(t), 1.7),
      { f: [1800, 8200], length: [0.0015, 0.009], q: 1.1, gain: 0.42 },
      true,
    );
    return out;
  };
  return [side(), side()];
}

/** The open air of a garden: low, slow wind (stereo loop, half rate). */
export function openAir(sr: number, r: Rng): Buf[] {
  const n = seconds(sr, 19);
  const gust = drift(n, sr, 0.3, r);
  const side = () => {
    const x = sweep(
      pink(n, r, true),
      sr,
      'low',
      (i) => 170 + 330 * gust[i]!,
      0.6,
      true,
    );
    high(x, sr, 95, 0.7, true);
    // A little brightness, or small speakers would play nothing of it.
    mix(x, band(pink(n, r, true), sr, 900, 0.35, true), 0, 0.16, true);
    return shape(x, (i) => 0.35 + 0.9 * gust[i]! * gust[i]!);
  };
  return [side(), side()];
}

// ---- water ----

/**
 * Falling water: every drop leaves a ringing air bubble (its pitch follows
 * the bubble size and rises as it closes), over the hiss of the spray.
 */
export function fountain(
  sr: number,
  r: Rng,
  length: number,
  big: boolean,
): Buf {
  const n = seconds(sr, length);
  const out = buf(n);
  const flow = drift(n, sr, 2.2, r);
  const rate = big ? 520 : 260;
  let t = 0;
  while (t < length) {
    t += -Math.log(1 - r() * 0.9999) / rate;
    const f = logRange(r, big ? 420 : 700, 6200);
    // Damping of an air bubble in water (van den Doel's fit).
    const d = 0.13 * f + 0.0072 * Math.pow(f, 1.5);
    const rise = 0.1 * r() * d;
    const g =
      Math.pow(r(), 3) *
      Math.pow(700 / f, 0.55) *
      (0.6 + 0.8 * flow[Math.min(n - 1, Math.floor(t * sr))]!);
    const m = Math.min(n, Math.ceil((6 / d) * sr));
    let phase = r() * TAU;
    let j = Math.floor(t * sr) % n;
    for (let i = 0; i < m; i += 1) {
      const s = i / sr;
      phase += (TAU * f * (1 + rise * s)) / sr;
      out[j] =
        out[j]! + g * Math.min(1, i / 12) * Math.exp(-d * s) * Math.sin(phase);
      if (++j >= n) j = 0;
    }
  }
  const spray = high(white(n, r), sr, 1600, 0.6, true);
  low(spray, sr, 7500, 0.6, true);
  shape(spray, (i) => (big ? 0.34 : 0.2) * (0.55 + 0.9 * flow[i]!));
  mix(out, spray);
  const body = band(pink(n, r, true), sr, 340, 0.6, true);
  return mix(
    out,
    shape(body, (i) => 0.2 * (0.4 + flow[i]!)),
  );
}

// ---- rain and thunder ----

/** Steady rain on leaves, paving and puddles: a soft hiss made of thousands of drops (stereo loop). */
export function rain(sr: number, r: Rng): Buf[] {
  const length = 13;
  const n = seconds(sr, length);
  const swell = drift(n, sr, 0.35, r);
  const side = (): Buf => {
    const out = high(pink(n, r, true), sr, 420, 0.5, true);
    low(out, sr, 7800, 0.5, true);
    shape(out, (i) => 0.5 * (0.75 + 0.4 * swell[i]!));
    grains(
      out,
      sr,
      r,
      0,
      length,
      () => 900,
      { f: [900, 6800], length: [0.0012, 0.007], q: 1.3, gain: 0.5 },
      true,
    );
    // Heavier drops from the edges of roofs and leaves.
    grains(
      out,
      sr,
      r,
      0,
      length,
      () => 26,
      { f: [420, 1500], length: [0.004, 0.016], q: 3, gain: 1.1 },
      true,
    );
    return out;
  };
  return [side(), side()];
}

/** Rain on the roof above: a dull drumming (loop, half rate). */
export function rainRoof(sr: number, r: Rng): Buf {
  const length = 11;
  const n = seconds(sr, length);
  const out = band(pink(n, r, true), sr, 420, 0.4, true);
  low(out, sr, 1400, 0.6, true);
  scale(out, 0.55);
  grains(
    out,
    sr,
    r,
    0,
    length,
    () => 240,
    { f: [180, 900], length: [0.004, 0.02], q: 1.6, gain: 0.6 },
    true,
  );
  return out;
}

/** Far thunder: a crack that is already dull, then rolls from cloud to cloud. */
export function thunder(sr: number, r: Rng): Buf {
  const length = range(r, 6.5, 9);
  const n = seconds(sr, length);
  const out = buf(n);
  const rolls = 4 + Math.floor(r() * 4);
  for (let k = 0; k < rolls; k += 1) {
    const at = k === 0 ? 0.02 : range(r, 0.2, length * 0.6);
    const m = Math.min(
      n - seconds(sr, at) - 1,
      seconds(sr, range(r, 1.6, 3.6)),
    );
    if (m < 100) continue;
    const roll = pink(m, r);
    low(roll, sr, k === 0 ? range(r, 300, 520) : range(r, 110, 260), 0.6);
    high(roll, sr, 34, 0.7);
    const grumble = drift(m, sr, 7, r),
      rise = k === 0 ? 0.02 : 0.25;
    shape(roll, (i) => {
      const t = i / m;
      return (
        Math.min(1, t / rise) *
        Math.pow(1 - t, 1.8) *
        (0.35 + 1.1 * grumble[i]!) *
        (k === 0 ? 1.2 : 0.9)
      );
    });
    mix(out, roll, seconds(sr, at));
  }
  return out;
}

// ---- the city behind the wall ----

/** Steady far-off traffic: rumble and blurred passes, no single vehicle. */
export function trafficBed(sr: number, r: Rng, length: number): Buf {
  const n = seconds(sr, length);
  const out = band(pink(n, r, true), sr, 150, 0.45, true);
  high(out, sr, 70, 0.7, true);
  const slow = drift(n, sr, 0.35, r);
  shape(out, (i) => 0.9 * (0.5 + 0.8 * slow[i]!));
  const passes = Math.round(length * 0.8);
  for (let k = 0; k < passes; k += 1) {
    const m = seconds(sr, range(r, 3.5, 8));
    const f = logRange(r, 380, 1250);
    const x = pink(m, r);
    const up = r() < 0.5;
    sweep(
      x,
      sr,
      'band',
      (i) => f * (up ? 1.06 - (0.12 * i) / m : 0.94 + (0.12 * i) / m),
      0.6,
    );
    shape(x, hump(m, 2.2));
    mix(out, x, r() * n, range(r, 0.4, 1.15), true);
  }
  // Engines: a few low hums drifting through.
  for (let k = 0; k < 5; k += 1) {
    const m = seconds(sr, range(r, 3, 6));
    const x = buf(m);
    const f = range(r, 62, 118);
    let ph = 0;
    for (let i = 0; i < m; i += 1) {
      ph += (TAU * f * (1 + 0.03 * Math.sin((TAU * i) / m))) / sr;
      x[i] =
        Math.sin(ph) + 0.6 * Math.sin(2 * ph) + 0.35 * Math.sin(3 * ph + 1);
    }
    shape(x, hump(m, 2));
    mix(out, x, r() * n, range(r, 0.02, 0.05), true);
  }
  low(out, sr, 2300, 0.6, true);
  return blur(out, sr, 0.8, 0.35, 0.6, true);
}

export type Vehicle = 'car' | 'bike' | 'rickshaw';

/** One vehicle going by on the street outside; the engine moves the source. */
export function vehicle(sr: number, r: Rng, kind: Vehicle): Buf {
  const length = kind === 'car' ? range(r, 5, 6.5) : range(r, 4.5, 6);
  const n = seconds(sr, length);
  const out = buf(n);
  // -1 before, +1 after passing: pitch drops by a few percent.
  const doppler = (i: number) => {
    const x = (i / n - 0.5) * 5;
    return 1 - 0.035 * (x / Math.sqrt(1 + x * x));
  };
  if (kind === 'car') {
    const tyres = pink(n, r);
    sweep(tyres, sr, 'band', (i) => 780 * doppler(i), 0.55);
    mix(out, tyres, 0, 1);
    let ph = 0;
    const f = range(r, 68, 92);
    for (let i = 0; i < n; i += 1) {
      ph += (TAU * f * doppler(i)) / sr;
      out[i] = out[i]! + 0.05 * (Math.sin(ph) + 0.7 * Math.sin(2 * ph));
    }
  } else {
    // Firing pulses of a small engine through its exhaust: a 125 cc bike, or
    // the quicker, tinnier two-stroke of a rickshaw.
    const rate = kind === 'bike' ? range(r, 44, 60) : range(r, 74, 92);
    const pulses = buf(n);
    let t = 0;
    while (t < length - 0.02) {
      const i = Math.floor(t * sr);
      const g = range(r, 0.65, 1.1);
      const w = seconds(sr, kind === 'bike' ? 0.0042 : 0.0024);
      for (let k = 0; k < w && i + k < n; k += 1)
        pulses[i + k] =
          pulses[i + k]! + g * Math.sin((TAU * k) / w) * (1 - k / w);
      t +=
        (1 + 0.03 * (r() - 0.5)) /
        (rate * doppler(i) * (1 + 0.08 * (t / length)));
    }
    const pipe = buf(n);
    for (const [f, q, g] of (kind === 'bike'
      ? [
          [170, 2, 1],
          [420, 2.5, 0.8],
          [980, 2, 0.35],
        ]
      : [
          [260, 2, 0.8],
          [720, 3, 1],
          [1650, 2, 0.5],
        ]) as [number, number, number][]) {
      const x = new Float32Array(pulses);
      mix(pipe, run(x, biquad('band', sr, f, q)), 0, g);
    }
    mix(out, pipe, 0, 1);
    mix(out, band(pink(n, r), sr, 1100, 0.5), 0, 0.15);
  }
  const h = hump(n, 1.8);
  return shape(low(out, sr, 2600, 0.6), h);
}

/** A horn somewhere down the road, short and polite. */
export function horn(sr: number, r: Rng): Buf {
  const tones = pick(r, [[402, 506], [436], [350, 440], [520, 655]]);
  const beeps = pick(r, [[0.16], [0.12, 0.14], [0.32], [0.1, 0.1, 0.18]]);
  const out = buf(seconds(sr, 1.6));
  let t = 0.01;
  for (const len of beeps) {
    const n = seconds(sr, len);
    const start = Math.round(t * sr);
    for (const f of tones)
      for (let k = 1; k <= 9; k += 1) {
        const g = (k === 1 ? 0.6 : k < 5 ? 1 : 0.5) / k;
        for (let i = 0; i < n; i += 1) {
          const e = Math.min(1, i / (0.012 * sr), (n - i) / (0.03 * sr));
          out[start + i] =
            out[start + i]! + g * e * Math.sin((TAU * f * k * i) / sr + k);
        }
      }
    t += len + range(r, 0.07, 0.12);
  }
  low(out, sr, 1900, 0.7);
  return blur(out, sr, 0.9, 0.5, 0.5);
}

/** Leaves disturbed close by: a bird moves in a hedge. */
export function flutter(sr: number, r: Rng): Buf {
  const out = buf(seconds(sr, 0.9));
  const beats = 6 + Math.floor(r() * 6);
  for (let i = 0; i < beats; i += 1) {
    const x = band(pink(seconds(sr, 0.05), r), sr, range(r, 500, 900), 0.7);
    shape(x, hump(x.length, 1.5));
    mix(out, x, (0.02 + i * range(r, 0.058, 0.066)) * sr, 1 - i / (beats + 3));
  }
  grains(out, sr, r, 0, 0.6, (t) => 220 * (1 - t / 0.7), {
    f: [2000, 7000],
    length: [0.002, 0.008],
    gain: 0.6,
  });
  return out;
}

/** A leaf or twig drops: tiny dry ticks. */
export function twig(sr: number, r: Rng): Buf {
  const out = buf(seconds(sr, 0.4));
  let t = 0.005;
  for (let i = 0; i < 3; i += 1) {
    strike(
      out,
      sr,
      t,
      [
        [range(r, 1500, 2300), 1, 0.02],
        [range(r, 3000, 5200), 0.6, 0.012],
      ],
      db(-6 * i),
      0.0004,
    );
    t += range(r, 0.04, 0.12);
  }
  const x = shape(
    band(white(seconds(sr, 0.15), r), sr, 3500, 0.8),
    attackDecay(sr, 0.02, 0.12),
  );
  return mix(out, x, 0.03 * sr, 0.2);
}
