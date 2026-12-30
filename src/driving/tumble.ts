import { Quaternion } from 'three';

// One light box that is thrown, turns over, lands and lies. Hand-made and small: the physics
// world stands still while somebody drives. All per unit of mass, nothing is allocated.

const G = 9.81,
  STEP = 1 / 120;
/** How much of a fall comes back, and how it holds on the ground. */
const BOUNCE = 0.28,
  GRIP = 0.55;
/** Slower than this for so long (m/s, rad/s, s) it lies still; after `MOST` in any case. */
const SLOW = 0.16,
  TURNS = 0.35,
  CALM = 0.35,
  MOST = 9;

export class Tumble {
  /** Middle of the box. */
  x = 0;
  y = 0;
  z = 0;
  readonly q = new Quaternion();
  vx = 0;
  vy = 0;
  vz = 0;
  /** Turning, world axes (rad/s). */
  wx = 0;
  wy = 0;
  wz = 0;
  awake = false;
  /** Set for one look: the hardest landing (m/s). */
  landed = 0;
  private calm = 0;
  private t = 0;
  private left = 0;
  private readonly turn = new Quaternion();
  /** Middle to corner, in the world. */
  private readonly to = { x: 0, y: 0, z: 0 };
  private readonly out = { x: 0, y: 0, z: 0 };
  private readonly inertia: { x: number; y: number; z: number };

  constructor(
    /** Half sizes: width, height, depth (m). */
    readonly half: readonly [number, number, number],
  ) {
    const [a, b, c] = half;
    this.inertia = {
      x: (b * b + c * c) / 3,
      y: (a * a + c * c) / 3,
      z: (a * a + b * b) / 3,
    };
  }

  wake(): void {
    this.awake = true;
    this.calm = this.t = 0;
  }

  /** A picture further over level ground at the height `floor`. */
  step(dt: number, floor: number): void {
    if (!this.awake) return;
    this.t += dt;
    this.left += dt;
    while (this.left >= STEP) {
      this.left -= STEP;
      this.small(floor);
    }
    const slow =
      Math.hypot(this.vx, this.vy, this.vz) < SLOW &&
      Math.hypot(this.wx, this.wy, this.wz) < TURNS;
    this.calm = slow ? this.calm + dt : 0;
    if (this.calm > CALM || this.t > MOST) {
      this.awake = false;
      this.vx = this.vy = this.vz = this.wx = this.wy = this.wz = 0;
    }
  }

  private small(floor: number): void {
    this.vy -= G * STEP;
    this.x += this.vx * STEP;
    this.y += this.vy * STEP;
    this.z += this.vz * STEP;
    const { q, turn, to } = this;
    turn.set(
      this.wx * STEP * 0.5,
      this.wy * STEP * 0.5,
      this.wz * STEP * 0.5,
      1,
    );
    q.premultiply(turn).normalize();
    let deep = 0;
    // Twice: a corner that is stopped sets the next one in motion.
    for (let pass = 0; pass < 2; pass += 1)
      for (let i = 0; i < 8; i += 1) {
        this.corner(i);
        const under = floor - (this.y + to.y);
        if (under < 0) continue;
        deep = Math.max(deep, under);
        this.meet();
      }
    this.y += deep * 0.6;
    if (!deep) return;
    // It does not roll for ever.
    const k = 1 - 1.6 * STEP;
    this.wx *= k;
    this.wy *= k;
    this.wz *= k;
  }

  private corner(i: number): void {
    const { half, to } = this;
    to.x = i & 1 ? half[0] : -half[0];
    to.y = i & 2 ? half[1] : -half[1];
    to.z = i & 4 ? half[2] : -half[2];
    turnBy(this.q, to, 1);
  }

  /** The corner `to` is stopped by the ground, and held on it. */
  private meet(): void {
    const { to } = this;
    const vy = this.vy + this.wz * to.x - this.wx * to.z;
    if (vy >= 0) return;
    this.landed = Math.max(this.landed, -vy);
    const push = (-vy * (vy < -0.6 ? 1 + BOUNCE : 1)) / this.gives(0, 1, 0);
    this.push(0, push, 0);
    const vx = this.vx + this.wy * to.z - this.wz * to.y,
      vz = this.vz + this.wx * to.y - this.wy * to.x,
      v = Math.hypot(vx, vz);
    if (v < 1e-4) return;
    const nx = -vx / v,
      nz = -vz / v,
      hold = Math.min(GRIP * push, v / this.gives(nx, 0, nz));
    this.push(nx * hold, 0, nz * hold);
  }

  /** Speed that a push of 1 along (x, y, z) gives the corner in that direction. */
  private gives(x: number, y: number, z: number): number {
    const { to, out } = this;
    out.x = to.y * z - to.z * y;
    out.y = to.z * x - to.x * z;
    out.z = to.x * y - to.y * x;
    const a = out.x,
      b = out.y,
      c = out.z;
    this.ease();
    return 1 + a * out.x + b * out.y + c * out.z;
  }
  private push(x: number, y: number, z: number): void {
    const { to, out } = this;
    this.vx += x;
    this.vy += y;
    this.vz += z;
    out.x = to.y * z - to.z * y;
    out.y = to.z * x - to.x * z;
    out.z = to.x * y - to.y * x;
    this.ease();
    this.wx += out.x;
    this.wy += out.y;
    this.wz += out.z;
  }
  /** From a twist to the turning it gives. */
  private ease(): void {
    const { q, out, inertia } = this;
    turnBy(q, out, -1);
    out.x /= inertia.x;
    out.y /= inertia.y;
    out.z /= inertia.z;
    turnBy(q, out, 1);
  }
}

/** Turns `v` by `q`, or back with `way` −1. */
function turnBy(
  q: Quaternion,
  v: { x: number; y: number; z: number },
  way: 1 | -1,
): void {
  const x = q.x * way,
    y = q.y * way,
    z = q.z * way,
    tx = 2 * (y * v.z - z * v.y),
    ty = 2 * (z * v.x - x * v.z),
    tz = 2 * (x * v.y - y * v.x);
  v.x += q.w * tx + y * tz - z * ty;
  v.y += q.w * ty + z * tx - x * tz;
  v.z += q.w * tz + x * ty - y * tx;
}
