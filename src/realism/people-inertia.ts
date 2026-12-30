import { rateOf } from '../systems/bodies/spring';
import type { PoseBuffer } from './people-clips';

// From one motion to another without a jump and without playing both: the new one
// is shown at once, and what the body was off from it dies away like the swing of a
// real limb (inertialisation). Cheaper than fading two clips. Pure maths, unit
// tested; nothing is allocated after construction.

/** After so many half-lives nothing is left to be seen. */
const OVER = 7;

export class Inertia {
  /** Per bone: turn still to go (axis times angle) and its speed; then the pelvis. */
  private readonly off: Float32Array;
  private readonly speed: Float32Array;
  private readonly last: Float32Array;
  private readonly before: Float32Array;
  private readonly hips = new Float32Array(6);
  private step = 0;
  private seen = 0;
  private left = 0;
  private half = 0.1;
  private halfLegs = 0.1;

  constructor(
    private readonly bones: number,
    /** Bones that may have a half-life of their own: 1 for a leg. */
    private readonly legs: ArrayLike<number> = [],
  ) {
    this.off = new Float32Array(bones * 3 + 3);
    this.speed = new Float32Array(bones * 3 + 3);
    this.last = new Float32Array(bones * 4);
    this.before = new Float32Array(bones * 4);
  }

  /** Is anything still dying away? */
  get busy(): boolean {
    return this.left > 0;
  }

  /** What was shown before is not to be carried on (somebody was put elsewhere). */
  forget(): void {
    this.seen = this.left = 0;
  }

  /** Turns `cut` of the way: the pose in `out` belongs to a new motion since this picture. */
  start(
    out: PoseBuffer,
    halfLife: number,
    keepSpeed: number,
    legs = halfLife,
  ): void {
    if (this.seen === 0) return;
    this.half = halfLife;
    this.halfLegs = legs;
    this.left = Math.max(halfLife, legs) * OVER;
    const { off, speed, last, before, hips } = this;
    const pace = this.seen > 1 && this.step > 1e-4 ? keepSpeed / this.step : 0;
    for (let b = 0; b < this.bones; b += 1) {
      turnBetween(out.rotations, last, b * 4, off, b * 3);
      if (pace > 0) {
        turnBetween(before, last, b * 4, speed, b * 3);
        for (let k = 0; k < 3; k += 1) speed[b * 3 + k]! *= pace;
      } else for (let k = 0; k < 3; k += 1) speed[b * 3 + k] = 0;
    }
    const p = this.bones * 3;
    for (let k = 0; k < 3; k += 1) {
      off[p + k] = hips[k]! - out.pelvis[k]!;
      speed[p + k] = (hips[k]! - hips[3 + k]!) * pace;
    }
  }

  /** Puts what is left on the pose, and remembers what is shown. Once per picture. */
  apply(out: PoseBuffer, dt: number): void {
    const { off, speed, last, before, hips, bones } = this;
    if (this.left > 0) {
      this.left -= dt;
      const rate = rateOf(this.half),
        rateLegs = rateOf(this.halfLegs);
      const all = Math.exp(-rate * dt),
        allLegs = Math.exp(-rateLegs * dt);
      const n = bones * 3 + 3;
      for (let i = 0; i < n; i += 1) {
        const leg = this.legs[(i / 3) | 0] === 1;
        const y = leg ? rateLegs : rate,
          e = leg ? allLegs : all;
        const j = speed[i]! + off[i]! * y;
        off[i] = e * (off[i]! + j * dt);
        speed[i] = e * (speed[i]! - j * y * dt);
      }
      const r = out.rotations;
      for (let b = 0; b < bones; b += 1) {
        const x = off[b * 3]! / 2,
          y2 = off[b * 3 + 1]! / 2,
          z = off[b * 3 + 2]! / 2;
        const a2 = x * x + y2 * y2 + z * z;
        if (a2 < 1e-9) continue;
        const a = Math.sqrt(a2);
        const s = Math.sin(a) / a,
          w = Math.cos(a);
        const qx = x * s,
          qy = y2 * s,
          qz = z * s;
        const i = b * 4;
        const bx = r[i]!,
          by = r[i + 1]!,
          bz = r[i + 2]!,
          bw = r[i + 3]!;
        r[i] = w * bx + qx * bw + qy * bz - qz * by;
        r[i + 1] = w * by - qx * bz + qy * bw + qz * bx;
        r[i + 2] = w * bz + qx * by - qy * bx + qz * bw;
        r[i + 3] = w * bw - qx * bx - qy * by - qz * bz;
      }
      for (let k = 0; k < 3; k += 1) out.pelvis[k]! += off[bones * 3 + k]!;
    }
    before.set(last);
    last.set(out.rotations);
    for (let k = 0; k < 3; k += 1) {
      hips[3 + k] = hips[k]!;
      hips[k] = out.pelvis[k]!;
    }
    this.step = dt;
    this.seen = Math.min(this.seen + 1, 2);
  }
}

/** out = the turn (axis times angle, the short way) that brings a[i] to b[i]. */
function turnBetween(
  a: Float32Array,
  b: Float32Array,
  i: number,
  out: Float32Array,
  o: number,
): void {
  const ax = -a[i]!,
    ay = -a[i + 1]!,
    az = -a[i + 2]!,
    aw = a[i + 3]!;
  const bx = b[i]!,
    by = b[i + 1]!,
    bz = b[i + 2]!,
    bw = b[i + 3]!;
  let x = bw * ax + bx * aw + by * az - bz * ay;
  let y = bw * ay - bx * az + by * aw + bz * ax;
  let z = bw * az + bx * ay - by * ax + bz * aw;
  let w = bw * aw - bx * ax - by * ay - bz * az;
  if (w < 0) {
    x = -x;
    y = -y;
    z = -z;
    w = -w;
  }
  const s = Math.sqrt(x * x + y * y + z * z);
  const k = s < 1e-6 ? 2 : (2 * Math.atan2(s, w)) / s;
  out[o] = x * k;
  out[o + 1] = y * k;
  out[o + 2] = z * k;
}
