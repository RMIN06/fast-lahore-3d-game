import type { Vec3 } from '../../minigames/types';

// The way to the hall as a line with round corners: metres along it, and what
// belongs where. No picture, no campus: plain numbers.

const STEP = 0.5;
/** Corners are rounded over this many steps on both sides. */
const SOFT = 3;

export interface Place {
  x: number;
  y: number;
  z: number;
  /** Direction of the way (unit). */
  tx: number;
  tz: number;
}

export class Track {
  readonly length: number;
  private readonly p: Float64Array;
  private readonly n: number;

  constructor(way: readonly Vec3[]) {
    const pts: Vec3[] = [];
    let need = 0;
    for (let i = 1; i < way.length; i += 1) {
      const a = way[i - 1]!,
        b = way[i]!;
      const l = Math.hypot(b[0] - a[0], b[2] - a[2]);
      let d = need;
      for (; d < l; d += STEP) {
        const t = d / l;
        pts.push([
          a[0] + (b[0] - a[0]) * t,
          a[1] + (b[1] - a[1]) * t,
          a[2] + (b[2] - a[2]) * t,
        ]);
      }
      need = d - l;
    }
    const last = way.at(-1)!;
    pts.push([...last]);
    if (pts.length < 2) pts.push([last[0], last[1], last[2] + 0.1]);
    const n = (this.n = pts.length);
    this.p = new Float64Array(n * 3);
    for (let i = 0; i < n; i += 1) {
      const soft = Math.min(SOFT, i, n - 1 - i);
      for (let c = 0; c < 3; c += 1) {
        let sum = 0;
        for (let k = -soft; k <= soft; k += 1) sum += pts[i + k]![c]!;
        this.p[i * 3 + c] = sum / (soft * 2 + 1);
      }
    }
    this.length = (n - 1) * STEP;
  }

  at(s: number, out: Place): Place {
    const { p, n } = this;
    const k = Math.min(n - 1.0001, Math.max(0, s / STEP));
    const i = Math.floor(k),
      t = k - i,
      a = i * 3;
    out.x = p[a]! + (p[a + 3]! - p[a]!) * t;
    out.y = p[a + 1]! + (p[a + 4]! - p[a + 1]!) * t;
    out.z = p[a + 2]! + (p[a + 5]! - p[a + 2]!) * t;
    const b = Math.max(0, i - 1) * 3,
      c = Math.min(n - 1, i + 2) * 3;
    const dx = p[c]! - p[b]!,
      dz = p[c + 2]! - p[b + 2]!;
    const l = Math.hypot(dx, dz) || 1;
    out.tx = dx / l;
    out.tz = dz / l;
    return out;
  }

  /** Nearest metre to a point, and how far beside the way it is. */
  near(x: number, z: number): { s: number; aside: number } {
    let best = Infinity,
      s = 0;
    for (let i = 0; i < this.n; i += 1) {
      const d = Math.hypot(this.p[i * 3]! - x, this.p[i * 3 + 2]! - z);
      if (d < best) [best, s] = [d, i * STEP];
    }
    return { s, aside: best };
  }

  /** Where the last climb to the height of the end begins and ends. */
  stairs(): { foot: number; top: number } | undefined {
    const end = this.p[(this.n - 1) * 3 + 1]!;
    let top = this.n - 1;
    while (top > 0 && Math.abs(this.p[top * 3 + 1]! - end) < 0.12) top -= 1;
    if (top === 0) return undefined;
    let foot = top;
    while (
      foot > 0 &&
      this.p[foot * 3 + 1]! - this.p[(foot - 1) * 3 + 1]! > 0.02
    )
      foot -= 1;
    return { foot: foot * STEP, top: top * STEP };
  }
}

export interface Pillar {
  x: number;
  z: number;
  /** Half its width (m). */
  r: number;
}
/** Tall, slim things beside the way that one can walk into while reading. */
export function pillarOf(
  track: Track,
  solids: readonly (readonly number[])[],
  free: (s: number) => boolean,
): (Pillar & { s: number }) | undefined {
  let best: (Pillar & { s: number }) | undefined,
    least = Infinity;
  const at: Place = { x: 0, y: 0, z: 0, tx: 0, tz: 0 };
  for (const [x, z, , w, d, h] of solids) {
    if (h! < 3 || Math.max(w!, d!) > 1.6) continue;
    const { s, aside } = track.near(x!, z!);
    if (aside < 0.7 || aside > 3.1 || !free(s)) continue;
    track.at(s, at);
    const cost = Math.abs(aside - 1.4);
    if (cost < least) {
      least = cost;
      best = { x: x!, z: z!, r: Math.min(w!, d!) / 2, s };
    }
  }
  return best;
}
