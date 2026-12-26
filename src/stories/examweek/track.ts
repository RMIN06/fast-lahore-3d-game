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

/** Something that stands on the way: how far along it, how far beside its middle. */
export interface Pot {
  s: number;
  off: number;
}
/** Plants close together, too close to run between them. */
export interface Block {
  from: number;
  to: number;
  left: number;
  right: number;
}
/** So far from the middle of a plant one runs past it. */
export const ROUND = 0.95;
/** So many metres before it one begins to turn aside. */
const TURN = 3.5;

export function blocksOf(plants: readonly Pot[]): Block[] {
  const out: Block[] = [];
  for (const p of [...plants].sort((a, b) => a.s - b.s || a.off - b.off)) {
    const b = out.find(
      (o) =>
        p.s - o.to < TURN &&
        p.off < o.right + 2 * ROUND &&
        p.off > o.left - 2 * ROUND,
    );
    if (!b) out.push({ from: p.s, to: p.s, left: p.off, right: p.off });
    else {
      b.to = p.s;
      b.left = Math.min(b.left, p.off);
      b.right = Math.max(b.right, p.off);
    }
  }
  return out;
}

/**
 * Where to run at `s` metres when one wants to be `off` beside the middle and
 * plants stand there. `left` and `right`: the room there is on both sides.
 */
export function round(
  blocks: readonly Block[],
  s: number,
  off: number,
  left: number,
  right: number,
): number {
  let to = off;
  for (const b of blocks) {
    const away = Math.max(b.from - s, s - b.to, 0);
    const d = Math.min(1, (TURN - away) / (TURN - 0.8));
    const lo = b.left - ROUND,
      hi = b.right + ROUND;
    if (d <= 0 || to <= lo || to >= hi) continue;
    const fitsRight = right >= hi,
      fitsLeft = left >= -lo;
    const goRight = fitsRight === fitsLeft ? to >= (lo + hi) / 2 : fitsRight;
    // From the edge of the block one is pushed out, more the nearer it is.
    const half = ((hi - lo) / 2) * d * d * (3 - 2 * d);
    to = goRight
      ? Math.max(to, (lo + hi) / 2 + half)
      : Math.min(to, (lo + hi) / 2 - half);
  }
  return to;
}
