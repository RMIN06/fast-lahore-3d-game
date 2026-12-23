import {
  biquad,
  buf,
  db,
  range,
  run,
  scale,
  seconds,
  white,
} from './audio-dsp';
import type { Buf, Rng } from './audio-dsp';

// Echo of a place as an impulse response for a ConvolverNode: exact early
// reflections of a box-shaped room (image sources), then a diffuse tail that
// loses its highs first, as real rooms do. Generated, own work.

export const SPACES = [
  'garden',
  'corridor',
  'hall',
  'atrium',
  'room',
  'library',
] as const;
/** Kind of echo. Which one plays is decided in src/systems/audio-scene.ts. */
export type Space = (typeof SPACES)[number];

interface Echo {
  /** Typical size (m): length, height, depth. Not a real room's survey. */
  size: readonly [number, number, number];
  /** Share of sound a wall gives back, for lows, mids and highs. */
  walls: readonly [number, number, number];
  /** Time to -60 dB (s) of the tail, for lows, mids and highs. */
  tail: readonly [number, number, number];
  /** Loudness of the tail against the early part. */
  diffuse: number;
  /** Echo against direct sound (dB) for something at arm's length. */
  wet: number;
}
const ECHO: Record<Exclude<Space, 'garden'>, Echo> = {
  corridor: {
    size: [26, 2.95, 2.8],
    walls: [0.88, 0.86, 0.76],
    tail: [1.35, 1.2, 0.65],
    diffuse: 0.8,
    wet: -6,
  },
  hall: {
    size: [15, 6.9, 10],
    walls: [0.88, 0.87, 0.75],
    tail: [1.9, 1.65, 0.85],
    diffuse: 1,
    wet: -6,
  },
  atrium: {
    size: [16, 11, 12],
    walls: [0.9, 0.89, 0.77],
    tail: [2.5, 2.2, 1.05],
    diffuse: 1.1,
    wet: -5,
  },
  room: {
    size: [8.4, 3, 6.6],
    walls: [0.75, 0.7, 0.55],
    tail: [0.6, 0.5, 0.32],
    diffuse: 0.7,
    wet: -10,
  },
  library: {
    size: [22, 3.05, 14],
    walls: [0.72, 0.6, 0.42],
    tail: [0.95, 0.7, 0.4],
    diffuse: 0.7,
    wet: -13,
  },
};
const BANDS = [
  [30, 420],
  [420, 2600],
  [2600, 12000],
] as const;
const SPEED = 343;

const bandOf = (x: Buf, sr: number, b: number) => {
  const [a, z] = BANDS[b]!;
  run(x, biquad('high', sr, a, 0.7));
  return run(x, biquad('low', sr, Math.min(z, sr * 0.45), 0.7));
};

/** Left and right responses; loudness is set so that a send of 1 is natural. */
export function impulse(sr: number, r: Rng, space: Space): Buf[] {
  if (space === 'garden') return garden(sr, r);
  const e = ECHO[space];
  // Below about -40 dB nothing is heard over the ambience: do not compute it.
  const n = seconds(sr, Math.max(...e.tail) * 0.66);
  const out = [buf(n), buf(n)];
  const [lx, ly, lz] = e.size;
  // Listener and source a couple of metres apart, off the centre lines.
  const src = [lx * 0.43, 1.3, lz * 0.61] as const;
  const ear = [lx * 0.52, 1.6, lz * 0.42] as const;
  const direct = Math.hypot(src[0] - ear[0], src[1] - ear[1], src[2] - ear[2]);
  for (let b = 0; b < 3; b += 1) {
    const early = [buf(n), buf(n)];
    const keep = e.walls[b]!;
    const reach = space === 'corridor' ? 9 : 5;
    const until = 0.09;
    for (let i = -3; i <= 3; i += 1)
      for (let j = -reach; j <= reach; j += 1)
        for (let k = -reach; k <= reach; k += 1) {
          if (!i && !j && !k) continue; // the direct sound is not an echo
          const order = Math.abs(i) + Math.abs(j) + Math.abs(k);
          const x = 2 * Math.ceil(i / 2) * lx + (i % 2 ? -src[0] : src[0]),
            y = 2 * Math.ceil(j / 2) * ly + (j % 2 ? -src[1] : src[1]),
            z = 2 * Math.ceil(k / 2) * lz + (k % 2 ? -src[2] : src[2]);
          const dx = x - ear[0],
            dz = z - ear[2];
          const d = Math.hypot(dx, y - ear[1], dz);
          const t = (d - direct) / SPEED;
          if (t > until || t < 0) continue;
          const g = (Math.pow(keep, order) * direct) / d;
          const side = d > 0.01 ? dx / d : 0;
          const fade = 1 - t / until;
          const at = t * sr * (1 + 0.004 * (r() - 0.5));
          for (const [c, pan] of [
            [0, 1 - 0.55 * side],
            [1, 1 + 0.55 * side],
          ] as const) {
            // Ears are 0.2 m apart: a small delay between them.
            const p = at + (c ? -side : side) * 0.0003 * sr + 0.001 * sr;
            const q = Math.floor(p),
              f = p - q;
            if (q < 0 || q + 1 >= n) continue;
            const v = g * pan * fade * (r() < 0.12 ? -1 : 1);
            early[c]![q] = early[c]![q]! + v * (1 - f);
            early[c]![q + 1] = early[c]![q + 1]! + v * f;
          }
        }
    const volume = lx * ly * lz;
    const gain = e.diffuse * 0.55 * Math.pow(volume, -0.17) * Math.pow(keep, 2);
    for (let c = 0; c < 2; c += 1) {
      const tail = white(n, r);
      const rt = e.tail[b]!;
      for (let i = 0; i < n; i += 1) {
        const t = i / sr;
        const build = Math.min(1, t / 0.045);
        const end = Math.min(1, (n - i) / (0.16 * sr));
        tail[i] =
          tail[i]! * gain * build * build * end * Math.exp((-6.91 * t) / rt);
      }
      const x = early[c]!;
      for (let i = 0; i < n; i += 1) x[i] = x[i]! + tail[i]!;
      bandOf(x, sr, b);
      const o = out[c]!;
      const tilt = b === 2 ? 0.55 : 1; // air and people take the highs
      for (let i = 0; i < n; i += 1) o[i] = o[i]! + x[i]! * tilt;
    }
  }
  return balance(out, sr, e.wet);
}

/** Echo energy against the direct sound (dB) when the send is fully open. */
function balance(out: Buf[], sr: number, wet: number): Buf[] {
  let power = 0;
  for (const x of out) {
    const y = run(new Float32Array(x), biquad('high', sr, 150, 0.7));
    for (let i = 0; i < y.length; i += 1) power += y[i]! * y[i]!;
  }
  const g = db(wet) / Math.sqrt(power / out.length + 1e-12);
  return out.map((x) => scale(x, g));
}

/** Open air: a few soft answers from walls and trees, and almost no tail. */
function garden(sr: number, r: Rng): Buf[] {
  const n = seconds(sr, 0.42);
  const out = [0, 1].map(() => {
    const x = buf(n);
    for (let k = 0; k < 16; k += 1) {
      const t = range(r, 0.028, 0.36);
      const width = seconds(sr, range(r, 0.004, 0.018));
      const g = 0.075 * Math.pow(1 - t / 0.42, 1.3) * (r() < 0.5 ? -1 : 1);
      const at = Math.floor(t * sr);
      // A facade or a tree scatters: each answer is a small smear.
      for (let i = 0; i < width && at + i < n; i += 1)
        x[at + i] =
          x[at + i]! +
          g * (r() * 2 - 1) * Math.pow(Math.sin((Math.PI * i) / width), 2);
    }
    for (let i = 0; i < n; i += 1) {
      const t = i / sr;
      x[i] =
        x[i]! +
        0.0065 * (r() * 2 - 1) * Math.min(1, t / 0.05) * Math.exp(-t * 9.5);
    }
    run(x, biquad('low', sr, 3400, 0.6));
    run(x, biquad('high', sr, 180, 0.7));
    const fade = seconds(sr, 0.05);
    for (let i = 0; i < fade; i += 1) x[n - 1 - i] = (x[n - 1 - i]! * i) / fade;
    return x;
  });
  return balance(out, sr, -17);
}
