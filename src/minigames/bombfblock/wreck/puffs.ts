import { dice } from './solid';

// Sixteen pictures of a ball of dust in one square: heaps of round bulges, each
// with the direction it faces, so that the sun can light them. Made in the worker.

export const CELL = 128;
export const SIDE = 4;

/** Red and green: direction to the right and up; blue: 1 on a bulge, 0 in a crease; alpha: how thick. */
export function paintPuffs(): Uint8Array {
  const size = CELL * SIDE,
    out = new Uint8Array(size * size * 4);
  const r = dice(77);
  const n = CELL * CELL,
    high = new Float32Array(n),
    thick = new Float32Array(n),
    soft = new Float32Array(n);
  for (let c = 0; c < SIDE * SIDE; c += 1) {
    high.fill(0);
    thick.fill(0);
    const balls = 190;
    // No two are round: each is a heap of three or four heaps.
    const heaps = Array.from({ length: 4 }, (_, q) => {
      const a = (q / 4) * Math.PI * 2 + r() * 1.4,
        d = q ? 0.24 + 0.28 * r() : 0;
      return [Math.cos(a) * d, Math.sin(a) * d * 0.85] as const;
    });
    for (let b = 0; b < balls; b += 1) {
      const heap = heaps[b % 4]!,
        out01 = Math.sqrt(b / balls),
        a = r() * Math.PI * 2;
      const rad = 0.2 * (1 - out01) + 0.05 + 0.085 * r() * r() + 0.02,
        far = out01 * 0.58 * (0.6 + 0.5 * r());
      const x = heap[0] + Math.cos(a) * far,
        y = heap[1] + Math.sin(a) * far,
        mid = Math.hypot(x, y);
      if (mid + rad > 0.96) continue;
      const z = Math.sqrt(Math.max(0, 0.78 - mid * mid)) * (0.5 + 0.42 * r());
      const x0 = Math.max(0, Math.floor(((x - rad + 1) / 2) * CELL)),
        x1 = Math.min(CELL - 1, Math.ceil(((x + rad + 1) / 2) * CELL)),
        y0 = Math.max(0, Math.floor(((y - rad + 1) / 2) * CELL)),
        y1 = Math.min(CELL - 1, Math.ceil(((y + rad + 1) / 2) * CELL));
      for (let j = y0; j <= y1; j += 1)
        for (let i = x0; i <= x1; i += 1) {
          const dx = ((i + 0.5) / CELL) * 2 - 1 - x,
            dy = ((j + 0.5) / CELL) * 2 - 1 - y,
            d2 = rad * rad - dx * dx - dy * dy;
          if (d2 <= 0) continue;
          const k = j * CELL + i,
            up = Math.sqrt(d2);
          // Melts into its neighbours.
          const h = z + up,
            m = high[k]!,
            w = Math.max(0, 0.09 - Math.abs(h - m)) / 0.09;
          high[k] = Math.max(h, m) + w * w * 0.022;
          thick[k] = thick[k]! + up * 2;
        }
    }
    // Rounder, and once more much rounder for the creases.
    for (let turn = 0; turn < 2; turn += 1) blur(high, CELL, 1);
    blur(thick, CELL, 2);
    soft.set(high);
    for (let turn = 0; turn < 3; turn += 1) blur(soft, CELL, 5);
    const ox = (c % SIDE) * CELL,
      oy = Math.floor(c / SIDE) * CELL;
    for (let j = 0; j < CELL; j += 1)
      for (let i = 0; i < CELL; i += 1) {
        const k = j * CELL + i,
          o = ((oy + j) * size + ox + i) * 4;
        const gx =
            (high[j * CELL + Math.min(CELL - 1, i + 1)]! -
              high[j * CELL + Math.max(0, i - 1)]!) *
            (CELL / 4),
          gy =
            (high[Math.min(CELL - 1, j + 1) * CELL + i]! -
              high[Math.max(0, j - 1) * CELL + i]!) *
            (CELL / 4);
        const l = Math.hypot(gx, gy, 1);
        const edge = Math.hypot((i + 0.5) / 64 - 1, (j + 0.5) / 64 - 1);
        out[o] = 127.5 * (1 - gx / l);
        out[o + 1] = 127.5 * (1 - gy / l);
        out[o + 2] = Math.max(
          0,
          Math.min(255, 150 + (high[k]! - soft[k]!) * 900),
        );
        out[o + 3] =
          255 *
          Math.min(1, thick[k]! * 0.85) *
          Math.max(0, Math.min(1, (0.99 - edge) * 5));
      }
  }
  return out;
}

const line = new Float32Array(CELL);
function blur(a: Float32Array, n: number, r: number): void {
  for (let way = 0; way < 2; way += 1)
    for (let j = 0; j < n; j += 1) {
      const at = (i: number) => (way ? i * n + j : j * n + i);
      let sum = 0;
      for (let i = -r; i <= r; i += 1)
        sum += a[at(Math.max(0, Math.min(n - 1, i)))]!;
      for (let i = 0; i < n; i += 1) {
        line[i] = sum / (2 * r + 1);
        sum += a[at(Math.min(n - 1, i + r + 1))]! - a[at(Math.max(0, i - r))]!;
      }
      for (let i = 0; i < n; i += 1) a[at(i)] = line[i]!;
    }
}
