import type { Vec3 } from '../types';

// How balls and shuttles really fly: gravity, air drag, spin lift (Magnus),
// bounce with friction and spin, rolling. One fixed step for everything, so
// the picture never changes the result, and no memory is created per step.

export interface BallSpec {
  radius: number;
  /** Drag per metre: slowing = drag · speed² (½ρCdA/m). */
  drag: number;
  /** Spin lift: acceleration = lift · (spin × velocity). */
  lift: number;
  /** Speed kept in a straight bounce on the sport's own surface. */
  bounce: number;
  /** Friction coefficient while bouncing. */
  grip: number;
  /** Slowing while rolling (m/s²). */
  roll: number;
  /** Moment of inertia factor: 0.4 solid, 0.667 hollow. */
  inertia: number;
}

/** Real sizes and weights; drag from Cd ≈ 0.45–0.5 for the plain balls. */
export const BALLS = {
  cricket: {
    radius: 0.0364,
    drag: 0.0068,
    lift: 0.0006,
    bounce: 0.52,
    grip: 0.36,
    roll: 1.9,
    inertia: 0.4,
  },
  futsal: {
    radius: 0.101,
    drag: 0.012,
    lift: 0.0022,
    bounce: 0.52,
    grip: 0.5,
    roll: 0.75,
    inertia: 0.667,
  },
  basketball: {
    radius: 0.12,
    drag: 0.0215,
    lift: 0.0025,
    bounce: 0.77,
    grip: 0.6,
    roll: 0.35,
    inertia: 0.667,
  },
  tabletennis: {
    radius: 0.02,
    drag: 0.14,
    lift: 0.0031,
    bounce: 0.89,
    grip: 0.25,
    roll: 0.3,
    inertia: 0.667,
  },
  /** Terminal speed 6.8 m/s: 9.81 / 6.8². It brakes hard and drops steeply. */
  shuttle: {
    radius: 0.013,
    drag: 0.212,
    lift: 0,
    bounce: 0.12,
    grip: 0.9,
    roll: 9,
    inertia: 0.4,
  },
} as const satisfies Record<string, BallSpec>;

export const GRAVITY = 9.81;
/** One physics step (s). */
export const STEP = 1 / 240;

export type Impact = (speed: number, nx: number, ny: number, nz: number) => void;

export class Flight {
  x = 0;
  y = 0;
  z = 0;
  vx = 0;
  vy = 0;
  vz = 0;
  /** Spin (rad/s). */
  wx = 0;
  wy = 0;
  wz = 0;
  /** Position one step ago, for smooth pictures between steps. */
  px = 0;
  py = 0;
  pz = 0;
  /** Turning so far, a unit quaternion. */
  qx = 0;
  qy = 0;
  qz = 0;
  qw = 1;
  /** Height of the playing surface (world). */
  floor = 0;
  rolling = false;
  onGround?: Impact;

  constructor(public spec: BallSpec) {}

  place(x: number, y: number, z: number): this {
    this.x = this.px = x;
    this.y = this.py = y;
    this.z = this.pz = z;
    this.vx = this.vy = this.vz = 0;
    this.wx = this.wy = this.wz = 0;
    this.rolling = false;
    return this;
  }

  launch(vx: number, vy: number, vz: number, wx = 0, wy = 0, wz = 0): this {
    this.vx = vx;
    this.vy = vy;
    this.vz = vz;
    this.wx = wx;
    this.wy = wy;
    this.wz = wz;
    this.rolling = false;
    return this;
  }

  copy(o: Flight): this {
    this.place(o.x, o.y, o.z).launch(o.vx, o.vy, o.vz, o.wx, o.wy, o.wz);
    this.floor = o.floor;
    this.rolling = o.rolling;
    return this;
  }

  get speed() {
    return Math.hypot(this.vx, this.vy, this.vz);
  }

  /** One step through the air or along the ground. */
  step(dt = STEP): void {
    this.px = this.x;
    this.py = this.y;
    this.pz = this.z;
    const { drag, lift, radius } = this.spec;
    if (this.rolling) {
      const v = Math.hypot(this.vx, this.vz);
      const k = v > 1e-4 ? Math.max(0, 1 - (this.spec.roll * dt) / v) : 0;
      this.vx *= k;
      this.vz *= k;
      this.x += this.vx * dt;
      this.z += this.vz * dt;
      this.y = this.floor + radius;
      this.wx = this.vz / radius;
      this.wz = -this.vx / radius;
      this.wy *= 1 - Math.min(1, 2 * dt);
      this.turn(dt);
      return;
    }
    const v = Math.hypot(this.vx, this.vy, this.vz);
    // Implicit drag stays stable at any launch speed.
    const k = 1 / (1 + drag * v * dt);
    const ax = lift * (this.wy * this.vz - this.wz * this.vy),
      ay = lift * (this.wz * this.vx - this.wx * this.vz) - GRAVITY,
      az = lift * (this.wx * this.vy - this.wy * this.vx);
    const ox = this.vx,
      oy = this.vy,
      oz = this.vz;
    this.vx = (ox + ax * dt) * k;
    this.vy = (oy + ay * dt) * k;
    this.vz = (oz + az * dt) * k;
    this.x += (ox + this.vx) * 0.5 * dt;
    this.y += (oy + this.vy) * 0.5 * dt;
    this.z += (oz + this.vz) * 0.5 * dt;
    this.turn(dt);
    if (this.y < this.floor + radius && this.vy < 0) {
      this.y = this.floor + radius;
      const down = -this.vy;
      this.collide(0, 1, 0, this.spec.bounce, this.spec.grip);
      this.onGround?.(down, 0, 1, 0);
      if (this.vy < 0.35) {
        this.vy = 0;
        this.rolling = true;
      }
    }
  }

  private turn(dt: number): void {
    const w = Math.hypot(this.wx, this.wy, this.wz);
    if (w < 1e-3) return;
    const h = (w * dt) / 2,
      s = Math.sin(h) / w,
      c = Math.cos(h);
    const ax = this.wx * s,
      ay = this.wy * s,
      az = this.wz * s;
    const { qx, qy, qz, qw } = this;
    this.qx = c * qx + ax * qw + ay * qz - az * qy;
    this.qy = c * qy + ay * qw + az * qx - ax * qz;
    this.qz = c * qz + az * qw + ax * qy - ay * qx;
    this.qw = c * qw - ax * qx - ay * qy - az * qz;
    const n = 1 / Math.hypot(this.qx, this.qy, this.qz, this.qw);
    this.qx *= n;
    this.qy *= n;
    this.qz *= n;
    this.qw *= n;
  }

  /**
   * Bounce off something with the unit normal n (pointing at the ball).
   * Friction turns speed into spin and spin into speed. Returns the speed it
   * hit with, 0 when it was already moving away.
   */
  collide(
    nx: number,
    ny: number,
    nz: number,
    bounce: number,
    grip: number,
  ): number {
    const vn = this.vx * nx + this.vy * ny + this.vz * nz;
    if (vn >= 0) return 0;
    const r = this.spec.radius,
      k = this.spec.inertia;
    // Sliding speed of the touching point: v + spin × (−r n), without its normal part.
    const cx = -r * nx,
      cy = -r * ny,
      cz = -r * nz;
    let sx = this.vx + this.wy * cz - this.wz * cy,
      sy = this.vy + this.wz * cx - this.wx * cz,
      sz = this.vz + this.wx * cy - this.wy * cx;
    const sn = sx * nx + sy * ny + sz * nz;
    sx -= sn * nx;
    sy -= sn * ny;
    sz -= sn * nz;
    const push = -(1 + bounce) * vn;
    this.vx += push * nx;
    this.vy += push * ny;
    this.vz += push * nz;
    const slide = Math.hypot(sx, sy, sz);
    if (slide > 1e-5) {
      const j = Math.min(grip * push, slide / (1 + 1 / k)) / slide;
      const dx = -sx * j,
        dy = -sy * j,
        dz = -sz * j;
      this.vx += dx;
      this.vy += dy;
      this.vz += dz;
      const f = -1 / (k * r);
      this.wx += f * (ny * dz - nz * dy);
      this.wy += f * (nz * dx - nx * dz);
      this.wz += f * (nx * dy - ny * dx);
    }
    this.rolling = false;
    return -vn;
  }

  /** Push the ball out of a surface it overlaps, then bounce. */
  private hit(
    dx: number,
    dy: number,
    dz: number,
    d: number,
    reach: number,
    bounce: number,
    grip: number,
  ): number {
    if (d >= reach || d < 1e-6) return 0;
    const nx = dx / d,
      ny = dy / d,
      nz = dz / d;
    this.x += nx * (reach - d);
    this.y += ny * (reach - d);
    this.z += nz * (reach - d);
    return this.collide(nx, ny, nz, bounce, grip);
  }

  /** Round bar from a to b (goal posts, stumps standing still). */
  hitBar(
    ax: number,
    ay: number,
    az: number,
    bx: number,
    by: number,
    bz: number,
    radius: number,
    bounce: number,
    grip = 0.3,
  ): number {
    const ex = bx - ax,
      ey = by - ay,
      ez = bz - az;
    const t = Math.max(
      0,
      Math.min(
        1,
        ((this.x - ax) * ex + (this.y - ay) * ey + (this.z - az) * ez) /
          (ex * ex + ey * ey + ez * ez),
      ),
    );
    const dx = this.x - ax - ex * t,
      dy = this.y - ay - ey * t,
      dz = this.z - az - ez * t;
    const d = Math.hypot(dx, dy, dz);
    return this.hit(
      dx,
      dy,
      dz,
      d,
      radius + this.spec.radius,
      bounce,
      grip,
    );
  }

  /** Level ring (the basket rim) of radius R and bar radius `bar`. */
  hitRing(
    cx: number,
    cy: number,
    cz: number,
    R: number,
    bar: number,
    bounce: number,
    grip = 0.45,
  ): number {
    const hx = this.x - cx,
      hz = this.z - cz;
    const h = Math.hypot(hx, hz);
    if (h < 1e-6) return 0;
    const dx = hx - (hx / h) * R,
      dy = this.y - cy,
      dz = hz - (hz / h) * R;
    return this.hit(
      dx,
      dy,
      dz,
      Math.hypot(dx, dy, dz),
      bar + this.spec.radius,
      bounce,
      grip,
    );
  }

  /**
   * Upright box: centre, unit direction (ux, uz) of its thickness, half sizes
   * along that direction, up and across.
   */
  hitBox(
    cx: number,
    cy: number,
    cz: number,
    ux: number,
    uz: number,
    hu: number,
    hy: number,
    hv: number,
    bounce: number,
    grip = 0.4,
  ): number {
    const x = this.x - cx,
      y = this.y - cy,
      z = this.z - cz;
    const a = x * ux + z * uz,
      b = -x * uz + z * ux;
    const qa = Math.max(-hu, Math.min(hu, a)),
      qy = Math.max(-hy, Math.min(hy, y)),
      qb = Math.max(-hv, Math.min(hv, b));
    const da = a - qa,
      dy = y - qy,
      db = b - qb;
    return this.hit(
      da * ux - db * uz,
      dy,
      da * uz + db * ux,
      Math.hypot(da, dy, db),
      this.spec.radius,
      bounce,
      grip,
    );
  }

  /** Keep the ball inside a convex outline (fences). */
  hitFence(
    edge: readonly (readonly [number, number])[],
    height: number,
    bounce: number,
  ): number {
    if (this.y > this.floor + height) return 0;
    let speed = 0;
    let area = 0;
    for (let i = 0; i < edge.length; i += 1) {
      const p = edge[i]!,
        q = edge[(i + 1) % edge.length]!;
      area += p[0] * q[1] - q[0] * p[1];
    }
    const s = area > 0 ? 1 : -1;
    for (let i = 0; i < edge.length; i += 1) {
      const p = edge[i]!,
        q = edge[(i + 1) % edge.length]!;
      const ex = q[0] - p[0],
        ez = q[1] - p[1],
        l = Math.hypot(ex, ez);
      // Inward normal of this side.
      const nx = (-ez / l) * s,
        nz = (ex / l) * s;
      const d = (this.x - p[0]) * nx + (this.z - p[1]) * nz - this.spec.radius;
      if (d >= 0) continue;
      this.x -= nx * d;
      this.z -= nz * d;
      const roll = this.rolling;
      speed = Math.max(speed, this.collide(nx, 0, nz, bounce, 0.2));
      this.rolling = roll;
    }
    return speed;
  }
}

/** Runs fixed steps for a frame; the rest of the time carries over. */
export class Ticker {
  private left = 0;
  /** Steps due for `dt` seconds of play. */
  due(dt: number): number {
    this.left += Math.min(dt, 0.25);
    const n = Math.floor(this.left / STEP + 1e-6);
    this.left -= n * STEP;
    return n;
  }
  /** Share of the next step already passed (0..1), for smooth pictures. */
  get share() {
    return Math.max(0, Math.min(1, this.left / STEP));
  }
}

const probe = new Flight(BALLS.cricket);
/** Coarser step for planning; far inside the accuracy anyone can see. */
const PLAN = 1 / 120;

/** Where a launch ends after `time` seconds, ignoring the ground. */
function endOf(
  from: Flight,
  v: Vec3,
  spin: Readonly<Vec3>,
  time: number,
): Flight {
  probe.spec = from.spec;
  probe.place(from.x, from.y, from.z);
  probe.launch(v[0], v[1], v[2], spin[0], spin[1], spin[2]);
  probe.floor = -1e9;
  const n = Math.max(1, Math.round(time / PLAN));
  for (let i = 0; i < n; i += 1) probe.step(time / n);
  return probe;
}

const NO_SPIN: Readonly<Vec3> = [0, 0, 0];

/**
 * Launch speed that brings the ball from where it is to `target` after `time`
 * seconds, with drag and spin. Writes it to `out`.
 */
export function solveLaunch(
  from: Flight,
  target: Readonly<Vec3>,
  time: number,
  out: Vec3,
  spin: Readonly<Vec3> = NO_SPIN,
): Vec3 {
  const dx = target[0] - from.x,
    dy = target[1] - from.y,
    dz = target[2] - from.z;
  out[0] = dx / time;
  out[1] = dy / time + 0.5 * GRAVITY * time;
  out[2] = dz / time;
  for (let i = 0; i < 24; i += 1) {
    const e = endOf(from, out, spin, time);
    const mx = target[0] - e.x,
      my = target[1] - e.y,
      mz = target[2] - e.z;
    if (Math.hypot(mx, my, mz) < 0.004) break;
    // The more drag slows the shot, the more a push at the start is needed.
    const far = Math.hypot(dx, dz) + Math.abs(dy);
    const gain = (1 + Math.min(3, from.spec.drag * far * 0.8)) / time;
    out[0] += mx * gain;
    out[1] += my * gain;
    out[2] += mz * gain;
  }
  return out;
}

/** Height of a planned launch when it passes a vertical plane, or undefined. */
export function heightAtPlane(
  from: Flight,
  v: Readonly<Vec3>,
  spin: Readonly<Vec3>,
  px: number,
  pz: number,
  nx: number,
  nz: number,
  limit = 3,
): number | undefined {
  probe.spec = from.spec;
  probe.place(from.x, from.y, from.z);
  probe.launch(v[0], v[1], v[2], spin[0], spin[1], spin[2]);
  probe.floor = -1e9;
  let before = (probe.x - px) * nx + (probe.z - pz) * nz;
  for (let t = 0; t < limit; t += PLAN) {
    const y = probe.y;
    probe.step(PLAN);
    const now = (probe.x - px) * nx + (probe.z - pz) * nz;
    if (before * now <= 0 && before !== now)
      return y + (probe.y - y) * (before / (before - now));
    before = now;
  }
  return undefined;
}

export interface Meeting {
  time: number;
  x: number;
  y: number;
  z: number;
}

/**
 * Looks ahead along the flight (with bounces on the floor) and returns when the
 * ball next passes the plane through (px, pz) with normal (nx, nz).
 */
export function meetPlane(
  ball: Flight,
  px: number,
  pz: number,
  nx: number,
  nz: number,
  out: Meeting,
  limit = 4,
  each?: (f: Flight) => void,
): Meeting | undefined {
  probe.spec = ball.spec;
  probe.copy(ball);
  let before = (probe.x - px) * nx + (probe.z - pz) * nz;
  for (let t = 0; t < limit; t += STEP) {
    probe.step(STEP);
    each?.(probe);
    const now = (probe.x - px) * nx + (probe.z - pz) * nz;
    if (before * now <= 0 && before !== now) {
      const k = before / (before - now);
      out.time = t + STEP * k;
      out.x = probe.px + (probe.x - probe.px) * k;
      out.y = probe.py + (probe.y - probe.py) * k;
      out.z = probe.pz + (probe.z - probe.pz) * k;
      return out;
    }
    before = now;
  }
  return undefined;
}

/** Seconds until the ball first comes down to height y, with where. */
export function meetHeight(
  ball: Flight,
  y: number,
  out: Meeting,
  limit = 6,
): Meeting | undefined {
  probe.spec = ball.spec;
  probe.copy(ball);
  for (let t = 0; t < limit; t += STEP) {
    const was = probe.y;
    probe.step(STEP);
    if (was > y && probe.y <= y) {
      out.time = t + STEP;
      out.x = probe.x;
      out.y = y;
      out.z = probe.z;
      return out;
    }
  }
  return undefined;
}
