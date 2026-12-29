/**
 * What houses hide, seen from outside. All round the eye lies a ring of narrow directions; for each
 * of them the ring knows how high a wall stands there without a gap, and how far away. A thing is
 * hidden when in every direction it covers such a wall stands before it and reaches higher than
 * its top. Everything is on the safe side: a wall counts only where it fills a direction wholly,
 * with its lowest height and its farthest end; the thing counts with its nearest point and its top.
 *
 * @example
 * skyline.look(eye.x, eye.y, eye.z, walls); // every picture, allocates nothing
 * if (skyline.hides(x0, z0, x1, z1, top)) mesh.visible = false;
 */

/** A piece of wall without a hole: two ends on the ground plan (world x, z) and how high it surely is. */
export interface Wall {
  /** The house it belongs to. */
  of: string;
  ax: number;
  az: number;
  bx: number;
  bz: number;
  top: number;
}

const STEPS = 720,
  TURN = Math.PI * 2;
/** A wall nearer than this hides nothing: the eye may be in it or look over its edge (m). */
const CLOSE = 0.6;

export class Skyline {
  /** How steeply the sight must rise to pass over the wall, per direction; 0: open. */
  private readonly rise = new Float32Array(STEPS);
  private readonly far = new Float32Array(STEPS);
  private x = 0;
  private y = 0;
  private z = 0;
  /** Is any direction closed at all? */
  any = false;

  look(
    x: number,
    y: number,
    z: number,
    walls: readonly Wall[],
    gone?: (of: string) => boolean,
  ): void {
    this.x = x;
    this.y = y;
    this.z = z;
    this.rise.fill(0);
    this.any = false;
    for (let i = 0; i < walls.length; i += 1) {
      const w = walls[i]!;
      if (w.top <= y || gone?.(w.of)) continue;
      this.add(w.ax - x, w.az - z, w.bx - x, w.bz - z, w.top - y);
    }
  }

  private add(ax: number, az: number, bx: number, bz: number, high: number) {
    let from = Math.atan2(az, ax),
      wide = Math.atan2(bz, bx) - from;
    if (wide > Math.PI) wide -= TURN;
    if (wide < -Math.PI) wide += TURN;
    // Always counted the way the angle grows.
    if (wide < 0) {
      from += wide;
      wide = -wide;
    }
    const size = TURN / STEPS,
      first = Math.ceil(from / size),
      last = Math.floor((from + wide) / size);
    if (last <= first) return;
    // The line of the wall: nx * x + nz * z = d
    const nx = bz - az,
      nz = ax - bx,
      long = Math.hypot(nx, nz) || 1,
      d = Math.abs(nx * ax + nz * az) / long;
    if (d < CLOSE) return;
    const away = (angle: number) =>
      (d * long) / Math.abs(nx * Math.cos(angle) + nz * Math.sin(angle));
    let before = away(first * size);
    for (let i = first; i < last; i += 1) {
      const after = away((i + 1) * size),
        // Along a straight wall the farther end of a direction is one of its two sides.
        most = Math.max(before, after),
        rise = high / most,
        k = ((i % STEPS) + STEPS) % STEPS;
      before = after;
      if (rise > this.rise[k]!) {
        this.rise[k] = rise;
        this.far[k] = most;
        this.any = true;
      }
    }
  }

  /** Is all of a box on the ground plan, up to the height `top`, behind walls? */
  hides(x0: number, z0: number, x1: number, z1: number, top: number): boolean {
    if (!this.any) return false;
    const { x, y, z } = this;
    // Nearest point of the box.
    const dx = Math.max(x0 - x, 0, x - x1),
      dz = Math.max(z0 - z, 0, z - z1),
      near = Math.hypot(dx, dz);
    if (near < 1) return false;
    // The directions of its corners, counted from that of its middle: never more than half a turn.
    const mid = Math.atan2((z0 + z1) / 2 - z, (x0 + x1) / 2 - x);
    let low = 0,
      high = 0;
    for (let i = 0; i < 4; i += 1) {
      let a = Math.atan2((i & 1 ? z1 : z0) - z, (i & 2 ? x1 : x0) - x) - mid;
      if (a > Math.PI) a -= TURN;
      if (a < -Math.PI) a += TURN;
      low = Math.min(low, a);
      high = Math.max(high, a);
    }
    const size = TURN / STEPS,
      first = Math.floor((mid + low) / size),
      last = Math.floor((mid + high) / size),
      up = top - y;
    for (let i = first; i <= last; i += 1) {
      const k = ((i % STEPS) + STEPS) % STEPS,
        rise = this.rise[k]!;
      if (rise <= 0 || this.far[k]! > near || rise * near < up) return false;
    }
    return true;
  }
}
