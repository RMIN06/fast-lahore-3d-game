import type { Pieces, Plan } from './cut';
import type { Film } from './fall';

// How high the ruins lie, as a net of heights that one can walk over: spikes are
// cut off until every slope can be climbed.

export interface Heap {
  /** First corner and mesh width (m), in the coordinates of the block. */
  x: number;
  z: number;
  step: number;
  nx: number;
  nz: number;
  /** nx × nz heights, along x first. */
  high: Float32Array;
  /** Up to where the pieces really reach there, spikes and all. */
  raw: Float32Array;
}
const STEP = 0.5;
/** Ruins roll this far beyond the walls (m). */
const ROUND = 21;
/**
 * Rise for each metre along x or z. Both together make a slope of 35 degrees;
 * a player climbs 40 (player-controller.ts).
 */
export const STEEP = 0.5;
/** The net around the ruins lies this far under the ground (m): no step at the foot. */
const UNDER = 0.02;

export function heapOf(
  { leaves }: Pick<Pieces, 'leaves'>,
  film: Pick<Film, 'frames' | 'count' | 'track'>,
  plan: Plan,
): Heap {
  const [x0, x1, z0, z1] = plan.room;
  const x = x0 - ROUND,
    z = z0 - ROUND,
    nx = Math.ceil((x1 - x0 + 2 * ROUND) / STEP) + 1,
    nz = Math.ceil((z1 - z0 + 2 * ROUND) / STEP) + 1;
  const high = new Float32Array(nx * nz);
  const base = plan.levels[0]!;
  for (let k = 0; k < nz; k += 1)
    for (let i = 0; i < nx; i += 1) {
      const px = x + i * STEP,
        pz = z + k * STEP;
      // The lowest floor lies on a plinth: a ramp leads up to it on every side.
      const out = Math.hypot(
        Math.max(x0 - px, 0, px - x1),
        Math.max(z0 - pz, 0, pz - z1),
      );
      high[k * nx + i] = Math.max(0, base - out * STEEP);
    }
  const last = (film.frames - 1) * film.count * 7,
    at = new Float32Array(3 * 64);
  for (let l = 1; l < leaves.length; l += 1) {
    const { hull, half } = leaves[l]!;
    // Splinters do not carry anybody.
    if (!hull || half[0] + half[1] + half[2] < 0.4) continue;
    const o = last + l * 7,
      { track } = film;
    const qx = track[o + 3]! / 32767,
      qy = track[o + 4]! / 32767,
      qz = track[o + 5]! / 32767,
      qw = track[o + 6]! / 32767;
    const n = Math.min(64, hull.length / 3);
    for (let p = 0; p < n; p += 1) {
      const hx = hull[p * 3]!,
        hy = hull[p * 3 + 1]!,
        hz = hull[p * 3 + 2]!;
      const tx = 2 * (qy * hz - qz * hy),
        ty = 2 * (qz * hx - qx * hz),
        tz = 2 * (qx * hy - qy * hx);
      at[p * 3] = track[o]! / 100 + hx + qw * tx + qy * tz - qz * ty;
      at[p * 3 + 1] = track[o + 1]! / 100 + hy + qw * ty + qz * tx - qx * tz;
      at[p * 3 + 2] = track[o + 2]! / 100 + hz + qw * tz + qx * ty - qy * tx;
    }
    // Lines between all corners cover the piece closely enough.
    for (let a = 0; a < n; a += 1)
      for (let b = a; b < n; b += 1) {
        const dx = at[b * 3]! - at[a * 3]!,
          dy = at[b * 3 + 1]! - at[a * 3 + 1]!,
          dz = at[b * 3 + 2]! - at[a * 3 + 2]!;
        const cuts = Math.max(1, Math.ceil(Math.hypot(dx, dz) / (STEP * 0.7)));
        for (let s = 0; s <= cuts; s += 1) {
          const t = s / cuts;
          const i = Math.round((at[a * 3]! + dx * t - x) / STEP),
            k = Math.round((at[a * 3 + 2]! + dz * t - z) / STEP);
          if (i < 0 || k < 0 || i >= nx || k >= nz) continue;
          const c = k * nx + i,
            y = at[a * 3 + 1]! + dy * t;
          if (y > high[c]!) high[c] = y;
        }
      }
  }
  const raw = high.slice();
  gentle(high, nx, nz);
  return { x, z, step: STEP, nx, nz, high, raw };
}

/** No height is more than a climb above its neighbour: two sweeps are enough. */
function gentle(high: Float32Array, nx: number, nz: number): void {
  const side = STEP * STEEP,
    across = side * Math.SQRT2;
  const lower = (c: number, i: number, k: number, more: number) => {
    if (i < 0 || k < 0 || i >= nx || k >= nz)
      high[c] = Math.min(high[c]!, more);
    else high[c] = Math.min(high[c]!, high[k * nx + i]! + more);
  };
  for (let turn = 0; turn < 2; turn += 1) {
    for (let k = 0; k < nz; k += 1)
      for (let i = 0; i < nx; i += 1) {
        const c = k * nx + i;
        lower(c, i - 1, k, side);
        lower(c, i, k - 1, side);
        lower(c, i - 1, k - 1, across);
        lower(c, i + 1, k - 1, across);
      }
    for (let k = nz - 1; k >= 0; k -= 1)
      for (let i = nx - 1; i >= 0; i -= 1) {
        const c = k * nx + i;
        lower(c, i + 1, k, side);
        lower(c, i, k + 1, side);
        lower(c, i + 1, k + 1, across);
        lower(c, i - 1, k + 1, across);
      }
  }
}

/** Height of the ruins at a place in the block's coordinates; 0 beside them. */
export function heightAt(h: Heap, x: number, z: number): number {
  const u = (x - h.x) / h.step,
    v = (z - h.z) / h.step,
    i = Math.floor(u),
    k = Math.floor(v);
  if (i < 0 || k < 0 || i >= h.nx - 1 || k >= h.nz - 1) return 0;
  const a = u - i,
    b = v - k,
    c = k * h.nx + i;
  return (
    (h.high[c]! * (1 - a) + h.high[c + 1]! * a) * (1 - b) +
    (h.high[c + h.nx]! * (1 - a) + h.high[c + h.nx + 1]! * a) * b
  );
}

/** Triangles for the walking player. Where nothing lies the net is under the ground. */
export function netOf(
  h: Heap,
  out: (x: number, y: number, z: number) => readonly number[],
): { points: Float32Array; index: Uint32Array } {
  const points = new Float32Array(h.nx * h.nz * 3),
    index: number[] = [];
  const empty = (c: number) => h.high[c]! < 0.06;
  for (let k = 0; k < h.nz; k += 1)
    for (let i = 0; i < h.nx; i += 1) {
      const c = k * h.nx + i;
      points.set(
        out(h.x + i * h.step, empty(c) ? -UNDER : h.high[c]!, h.z + k * h.step),
        c * 3,
      );
      if (i === h.nx - 1 || k === h.nz - 1) continue;
      const d = c + h.nx;
      if (empty(c) && empty(c + 1) && empty(d) && empty(d + 1)) continue;
      index.push(c, d, c + 1, c + 1, d, d + 1);
    }
  return { points, index: new Uint32Array(index) };
}
