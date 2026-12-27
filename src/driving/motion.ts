import type { Struck } from './events';
import type { VehicleSpec } from './specs';

// How a car or motorbike moves: an arcade model with weight. It lives on the
// ground (x, z and a direction); height and slopes come from the ground under each
// wheel, so it can neither turn over nor fall through. Walls, trees, people and
// other vehicles are contacts that push it out and take its speed. No three.js, no
// physics engine and nothing allocated per step: see `Surroundings`.

export const GRAVITY = 9.81;

export type SurfaceKind = 'road' | 'grass' | 'dirt' | 'floor';
export interface GroundAt {
  y: number;
  kind: SurfaceKind;
}
export interface Contact {
  /** Out of the obstacle, level. */
  nx: number;
  nz: number;
  depth: number;
  px: number;
  pz: number;
  /** What it is: '' a wall, 'person', or the id of a parked vehicle. */
  what: string;
  /** More about what has no name; undefined: a wall. */
  kind?: Struck | undefined;
  /** Without a mass (t) the other one is infinitely heavy. */
  mass?: number | undefined;
  /** Its speed (m/s). */
  vx?: number | undefined;
  vz?: number | undefined;
  /** Which of the vehicles that slide it is. */
  id?: string | undefined;
}
/** The lists are used again: nothing of the contact before may stay. */
export function plainContact(k: Contact): void {
  k.what = '';
  k.kind = k.mass = k.vx = k.vz = k.id = undefined;
}
/** The world as the vehicle feels it. */
export interface Surroundings {
  /** Highest ground not above `from`; false where there is none. */
  ground(x: number, z: number, from: number, out: GroundAt): boolean;
  /** What the body touches at (x, y, z, yaw); fills `out` and returns how many. */
  contacts(v: Motion, out: Contact[]): number;
  /** 0 dry … 1 wet. */
  wet: number;
}
export interface Controls {
  /** 0..1: W and S. */
  gas: number;
  brake: number;
  /** 1 left … −1 right. */
  steer: number;
  hand: boolean;
}
/** A knock since the last look: speed into it (m/s), where, and what. */
export interface Hit {
  speed: number;
  x: number;
  z: number;
  /** Out of the obstacle. */
  nx: number;
  nz: number;
  what: string;
  kind: Struck | undefined;
}

/** More than this up or down within PROBE metres is a stair, a wall or an edge: no way. */
export const STEP_UP = 0.3,
  STEP_DOWN = 0.36;
const PROBE = [0.35, 0.7, 1.05];
/** One step of movement is never longer than this (m), so nothing thin is jumped over. */
const STRIDE = 0.1;
const HOLD: Record<SurfaceKind, number> = {
  road: 1,
  floor: 0.95,
  dirt: 0.72,
  grass: 0.62,
};
const DRAG: Record<SurfaceKind, number> = {
  road: 0.25,
  floor: 0.25,
  dirt: 0.55,
  grass: 1,
};
/** On a lawn one gets only this share of the top speed. */
const PACE: Record<SurfaceKind, number> = {
  road: 1,
  floor: 0.6,
  dirt: 0.85,
  grass: 0.66,
};

const clamp = (v: number, a: number, b: number) => Math.min(Math.max(v, a), b);
const near = (from: number, to: number, step: number) =>
  Math.abs(to - from) <= step ? to : from + Math.sign(to - from) * step;
const ease = (rate: number, dt: number) => 1 - Math.exp(-rate * dt);

const list: Contact[] = Array.from({ length: 16 }, () => ({
  nx: 0,
  nz: 0,
  depth: 0,
  px: 0,
  pz: 0,
  what: '',
}));
const step: Contact = { nx: 0, nz: 0, depth: 0, px: 0, pz: 0, what: '' };
const under: GroundAt = { y: 0, kind: 'road' };

export interface Pose {
  x: number;
  y: number;
  z: number;
  yaw: number;
}

export class Motion {
  x = 0;
  y = 0;
  z = 0;
  /** three.js rotation.y; the nose looks along local +x. */
  yaw = 0;
  /** Speed over the ground (m/s), world axes. */
  vx = 0;
  vz = 0;
  vy = 0;
  /** Turning (rad/s, left is positive). */
  spin = 0;
  /** Front wheels (rad, left is positive). */
  steer = 0;
  /** What the pedals do now, after a moment. */
  gas = 0;
  braking = 0;
  reversing = false;
  /** Speed along the nose and to the right. */
  ahead = 0;
  side = 0;
  /** Slope of the ground: nose up, left side up (rad). */
  slope = 0;
  bank = 0;
  /** What the body does on its springs on top of that, and how far it sinks (m). */
  nod = 0;
  lean = 0;
  heave = 0;
  private nodV = 0;
  private leanV = 0;
  private heaveV = 0;
  /** Ground under each wheel: front left, front right, rear left, rear right. */
  readonly under = [0, 0, 0, 0];
  /** Way the wheels have rolled (rad). */
  roll = 0;
  rollBack = 0;
  /** 0..1: tyres that slide sideways, and wheels that spin or are locked. */
  slide = 0;
  scrub = 0;
  gear = 0;
  /** Engine 0 (idle) … 1 (as fast as it goes). */
  revs = 0;
  private shift = 0;
  private dt = 0;
  surface: SurfaceKind = 'road';
  airborne = false;
  /** Set for one look: how hard it came down (m/s). */
  landed = 0;
  /** Steps since the last contact with anything (s). */
  clear = 9;
  readonly hits: Hit[] = [];
  /** Places it stood well, newest last. */
  private readonly trail: Pose[] = [];
  private trailIn = 0;
  private lost = 0;

  constructor(readonly spec: VehicleSpec) {}

  get speed(): number {
    return Math.hypot(this.vx, this.vz);
  }

  put(at: Pose, env?: Surroundings): void {
    this.x = at.x;
    this.y = at.y;
    this.z = at.z;
    this.yaw = at.yaw;
    this.vx = this.vz = this.vy = this.spin = 0;
    this.ahead = this.side = this.gas = this.braking = 0;
    this.nod = this.lean = this.heave = 0;
    this.nodV = this.leanV = this.heaveV = 0;
    this.airborne = false;
    this.lost = 0;
    this.trail.length = 0;
    this.under.fill(at.y);
    this.slope = this.bank = 0;
    if (env) this.settleNow(env);
  }

  /** Down on the ground, at once. */
  settleNow(env: Surroundings): void {
    this.airborne = false;
    for (let i = 0; i < 3; i += 1) this.settle(env, 1);
    this.heave = this.heaveV = this.vy = this.landed = 0;
  }

  /** Somebody has bumped into it: it sways on its springs. */
  shove(lean: number, nod: number): void {
    this.leanV += lean;
    this.nodV += nod;
  }
  /** A picture further while nobody drives it. */
  rest(dt: number): void {
    if (
      Math.abs(this.leanV) +
        Math.abs(this.nodV) +
        Math.abs(this.lean) +
        Math.abs(this.nod) <
      0.002
    )
      return;
    this.springs(0, 0, Math.min(dt, 0.04));
  }

  /** World place of a point of the vehicle (level). */
  worldX(ax: number, az: number): number {
    return this.x + Math.cos(this.yaw) * ax + Math.sin(this.yaw) * az;
  }
  worldZ(ax: number, az: number): number {
    return this.z - Math.sin(this.yaw) * ax + Math.cos(this.yaw) * az;
  }

  step(dt: number, c: Controls, env: Surroundings): void {
    if (dt <= 0) return;
    const n = clamp(Math.ceil((this.speed * dt) / STRIDE), 1, 12);
    for (let i = 0; i < n; i += 1) this.small(dt / n, c, env);
  }

  private small(dt: number, c: Controls, env: Surroundings): void {
    const { spec } = this;
    const cos = Math.cos(this.yaw),
      sin = Math.sin(this.yaw);
    // Nose (cos, −sin), right side (sin, cos).
    let f = this.vx * cos - this.vz * sin,
      s = this.vx * sin + this.vz * cos;
    const before = f;
    const bike = spec.track === 0;
    const wet = 1 - 0.28 * env.wet;
    const hold = spec.grip * HOLD[this.surface] * wet * GRAVITY;

    // The pedals: S brakes first and only then goes backwards, W the other way round.
    const back = c.brake > 0 && c.gas === 0 && f < 0.6,
      wrong = c.gas > 0 && f < -0.4;
    this.reversing = f < -0.15 || (back && f < 0.3);
    const gas = back ? c.brake : wrong ? 0 : c.gas;
    const brake = back ? 0 : wrong ? 1 : c.brake;
    this.gas = near(this.gas, gas, dt * 5);
    this.braking = near(this.braking, brake, dt * 9);
    this.shift = Math.max(0, this.shift - dt);

    if (this.airborne) {
      // Wheels in the air do nothing.
    } else {
      const top = back ? spec.back : spec.top * PACE[this.surface];
      const part = clamp(Math.abs(f) / top, 0, 1.5);
      let push = 0;
      if (this.gas > 0 && this.shift <= 0)
        push =
          this.gas *
          spec.pull *
          (part >= 1 ? 0 : 1 - part ** 1.7) *
          (back ? -0.7 : 1);
      // Rolling, air and, without gas, the engine itself slow it down.
      const drag =
        DRAG[this.surface] +
        0.0022 * f * f +
        (gas > 0 ? 0 : 0.9) +
        (part > 1 ? 3 * (part - 1) + 0.6 : 0);
      const stop =
        drag +
        this.braking * Math.min(spec.brake, hold * 1.1) +
        (c.hand ? Math.min(5.2, hold * 0.6) : 0);
      f += (push - GRAVITY * Math.sin(this.slope) * (bike ? 0.7 : 1)) * dt;
      f = near(f, 0, stop * dt);
      // Standing on a slope it stays where it is.
      if (gas === 0 && Math.abs(f) < 0.12) f = 0;

      // Steering: less turn of the wheel the faster it goes.
      const calm = 1 / (1 + (Math.abs(f) / (bike ? 7.5 : 9.5)) ** 1.6);
      const want = c.steer * spec.lock * (0.1 + 0.9 * calm);
      const quick = spec.quick * (c.steer === 0 ? 1.5 : 1);
      this.steer = near(this.steer, want, quick * dt * (0.45 + 0.55 * calm));
      const base = spec.front - spec.rear;
      let turn = (f * Math.tan(this.steer)) / base;
      const loose = c.hand && Math.abs(f) > 3;
      if (loose) turn *= 1.55;
      // Nobody turns harder than the tyres hold.
      const most = (hold * (loose ? 1.5 : 1.08)) / Math.max(Math.abs(f), 1.5);
      turn = clamp(turn, -most, most);
      this.spin = near(this.spin, turn, spec.turnIn * dt);
      // The tyres pull the sideways speed out, as far as they hold.
      const limit = hold * (loose ? 0.42 : 1) * dt;
      const wish = -s * ease(bike ? 22 : 15, dt);
      const pull = clamp(wish, -limit, limit);
      s += pull;
      const over = Math.abs(wish) > limit * 1.02 ? 1 : 0;
      const slip = clamp((Math.abs(s) - 0.5) / 2.6, 0, 1);
      this.slide = near(this.slide, Math.max(slip, over * slip), dt * 6);
      const spinning =
        c.gas > 0.9 && f > 0.3 && f < 3.4 && spec.pull > 3.5 && !back
          ? 0.65 * (1 - f / 3.4)
          : 0;
      const locked =
        Math.abs(f) > 1.5 && (c.hand || this.braking > 0.92)
          ? clamp(Math.abs(f) / 9, 0.25, 1)
          : 0;
      this.scrub = near(this.scrub, Math.max(spinning, locked), dt * 7);
    }
    this.engine(f, dt, c, gas);

    // New direction, same speed over the ground: that is what makes it slide.
    this.vx = f * cos + s * sin;
    this.vz = -f * sin + s * cos;
    this.dt = dt;
    this.x += this.vx * dt;
    this.z += this.vz * dt;
    this.yaw += this.spin * dt;

    this.clear += dt;
    if (!this.airborne) this.edges(env);
    for (let pass = 0; pass < 3; pass += 1) {
      const n = env.contacts(this, list);
      if (!n) break;
      for (let i = 0; i < n; i += 1) this.push(list[i]!, pass === 0);
    }
    this.settle(env, dt);

    const c1 = Math.cos(this.yaw),
      s1 = Math.sin(this.yaw);
    this.ahead = this.vx * c1 - this.vz * s1;
    this.side = this.vx * s1 + this.vz * c1;
    const way = this.ahead * dt;
    this.roll += way / spec.wheel;
    this.rollBack += c.hand
      ? 0
      : (way + this.scrub * (c.gas > 0.9 ? 6 * dt : 0)) / spec.wheel;
    this.springs((this.ahead - before) / dt, this.ahead * this.spin, dt);
    this.remember(dt);
  }

  private engine(f: number, dt: number, c: Controls, gas: number): void {
    const { gears, top, back } = this.spec;
    const speed = Math.abs(f);
    if (f < -0.2) {
      this.gear = 0;
      this.revs += (clamp(speed / back, 0, 1) * 0.7 - this.revs) * ease(7, dt);
      return;
    }
    const share = speed / top;
    const upper = gears[this.gear]!;
    if (share > upper * 0.96 && this.gear < gears.length - 1 && gas > 0) {
      this.gear += 1;
      this.shift = 0.16;
    } else if (this.gear > 0 && share < gears[this.gear - 1]! * 0.72)
      this.gear -= 1;
    let want = clamp(share / gears[this.gear]!, 0, 1);
    // The clutch slips when it starts off.
    if (this.gear === 0) want = Math.max(want, c.gas * 0.42);
    if (c.hand && c.gas) want = Math.max(want, 0.8);
    this.revs += (want - this.revs) * ease(this.shift > 0 ? 16 : 9, dt);
  }

  /** Stairs, walls and edges before the wheels: it stops there. */
  private edges(env: Surroundings): void {
    const { spec } = this;
    const cos = Math.cos(this.yaw),
      sin = Math.sin(this.yaw);
    const f = this.vx * cos - this.vz * sin;
    if (Math.abs(f) < 0.01) return;
    const way = f > 0 ? 1 : -1,
      axle = way > 0 ? spec.front : spec.rear;
    const lines = spec.track ? 2 : 1;
    for (let k = 0; k < lines; k += 1) {
      const z = lines === 1 ? 0 : k ? spec.track : -spec.track;
      const here = this.under[(way > 0 ? 0 : 2) + (z > 0 ? 1 : 0)]!;
      let last = here;
      for (const far of PROBE) {
        const ax = axle + way * far;
        const x = this.worldX(ax, z),
          w = this.worldZ(ax, z);
        const there = env.ground(x, w, last + 0.7, under);
        const rise = there ? under.y - here : -9;
        if (rise < STEP_UP && rise > -STEP_DOWN) {
          last = under.y;
          continue;
        }
        if (this.kerb(env, x, w, here)) return;
        break;
      }
    }
  }

  /** A step too high at (x, z): it works like a wall that looks this way. */
  private kerb(env: Surroundings, x: number, z: number, here: number): boolean {
    const far = 0.32;
    let nx = 0,
      nz = 0;
    for (let i = 0; i < 8; i += 1) {
      const dx = Math.cos((i * Math.PI) / 4),
        dz = Math.sin((i * Math.PI) / 4);
      const there = env.ground(x + dx * far, z + dz * far, here + 0.9, under);
      const rise = there ? under.y - here : -9;
      if (rise < STEP_UP && rise > -STEP_DOWN) {
        nx += dx;
        nz += dz;
      }
    }
    const flat = Math.hypot(nx, nz);
    if (flat < 0.4) {
      // In the middle of it: straight back.
      const f =
        Math.sign(
          this.vx * Math.cos(this.yaw) - this.vz * Math.sin(this.yaw),
        ) || 1;
      nx = -f * Math.cos(this.yaw);
      nz = f * Math.sin(this.yaw);
    } else {
      nx /= flat;
      nz /= flat;
    }
    if (this.vx * nx + this.vz * nz >= 0) return false;
    step.nx = nx;
    step.nz = nz;
    step.depth = 0;
    step.px = x;
    step.pz = z;
    // Back out of what this small step went into it.
    const into = this.vx * nx + this.vz * nz;
    step.depth = Math.min(0.12, -into * this.dt);
    this.push(step, true);
    return true;
  }

  private push(k: Contact, first: boolean): void {
    this.x += k.nx * k.depth;
    this.z += k.nz * k.depth;
    this.clear = 0;
    const rx = k.px - this.x,
      rz = k.pz - this.z;
    // The point there moves with the vehicle and its turning.
    const vx = this.vx + this.spin * rz,
      vz = this.vz - this.spin * rx;
    const into = vx * k.nx + vz * k.nz;
    if (into >= 0) return;
    const { half, mass } = this.spec;
    const inertia = (mass * (half[0] ** 2 + half[1] ** 2)) / 2.2;
    const arm = rz * k.nx - rx * k.nz;
    const person = k.what === 'person';
    const bounce = person ? 0 : into < -2 ? 0.22 : 0;
    const j = (-(1 + bounce) * into) / (1 / mass + (arm * arm) / inertia);
    this.vx += (j * k.nx) / mass;
    this.vz += (j * k.nz) / mass;
    this.spin = clamp(this.spin + (arm * j) / inertia, -3.2, 3.2);
    // Scraping along costs speed.
    const tx = -k.nz,
      tz = k.nx,
      along = this.vx * tx + this.vz * tz,
      rub = near(along, 0, (0.18 * j) / mass) - along;
    this.vx += tx * rub;
    this.vz += tz * rub;
    if (first) this.hit(-into, k);
  }

  private hit(speed: number, k: Contact): void {
    if (speed < 0.35 || this.hits.length > 7) return;
    this.hits.push({
      speed,
      x: k.px,
      z: k.pz,
      nx: k.nx,
      nz: k.nz,
      what: k.what,
      kind: k.kind,
    });
  }

  /** Height and slope from the ground under the wheels. */
  private settle(env: Surroundings, dt: number): void {
    const { spec, under: h } = this;
    const from = this.y + 0.6;
    let found = 0;
    for (let i = 0; i < 4; i += 1) {
      const z = i % 2 ? spec.track : -spec.track;
      if (!spec.track && i % 2) {
        h[i] = h[i - 1]!;
        continue;
      }
      const x = i < 2 ? spec.front : spec.rear;
      if (env.ground(this.worldX(x, z), this.worldZ(x, z), from, under)) {
        h[i] = under.y;
        found += 1;
        if (i === 0) this.surface = under.kind;
      }
    }
    if (!found) {
      // No ground at all: wait here for a moment, then go back to where there was some.
      this.lost += dt;
      if (this.lost > 0.25) this.rescue();
      return;
    }
    this.lost = 0;
    const [a, b, c, d] = h as [number, number, number, number];
    const goal = (a + b + c + d) / 4;
    const k = ease(13, dt);
    const base = spec.front - spec.rear;
    this.slope += (Math.atan2((a + b - c - d) / 2, base) - this.slope) * k;
    if (spec.track)
      this.bank +=
        (Math.atan2((a + c - b - d) / 2, spec.track * 2) - this.bank) * k;
    const y0 = this.y;
    if (this.y - goal > 0.07 && dt < 0.5) {
      this.airborne = true;
      this.vy -= GRAVITY * dt;
      this.y = Math.max(goal, this.y + this.vy * dt);
      if (this.y > goal + 0.001) return;
      this.landed = Math.max(this.landed, -this.vy);
      this.heaveV += this.vy * 0.5;
      this.airborne = false;
      this.vy = 0;
      return;
    }
    this.airborne = false;
    this.y += (goal - this.y) * ease(24, dt);
    // Never below the ground, whatever the springs say.
    this.y = Math.max(this.y, goal - 0.09);
    this.vy = 0;
    // The wheels go over a kerb, the body follows a moment later.
    this.heave = clamp(this.heave - (this.y - y0) * 0.55, -0.09, 0.09);
  }

  private springs(push: number, turn: number, dt: number): void {
    const { spec } = this;
    const bike = spec.track === 0;
    const a = clamp(push, -11, 8);
    const w = bike ? 13 : 9.5,
      damp = bike ? 0.7 : 0.42;
    this.nodV +=
      (w * w * (a * spec.pitch - this.nod) - 2 * damp * w * this.nodV) * dt;
    this.nod += this.nodV * dt;
    this.heaveV += (-190 * this.heave - 2 * 0.36 * 13.8 * this.heaveV) * dt;
    this.heave = clamp(this.heave + this.heaveV * dt, -0.1, 0.1);
    if (bike) {
      // A bike lies into the curve: the left side goes down in a left turn.
      const want = -clamp(Math.atan(turn / GRAVITY) * 1.08, -0.72, 0.72);
      this.lean += (want - this.lean) * ease(9, dt);
      return;
    }
    const want = clamp(turn, -11, 11) * spec.roll;
    this.leanV += (81 * (want - this.lean) - 2 * 0.4 * 9 * this.leanV) * dt;
    this.lean = clamp(this.lean + this.leanV * dt, -0.2, 0.2);
  }

  private remember(dt: number): void {
    this.trailIn -= dt;
    if (this.trailIn > 0 || this.airborne || this.clear < 0.8) return;
    const last = this.trail[this.trail.length - 1];
    if (last && Math.hypot(last.x - this.x, last.z - this.z) < 1.5) return;
    this.trailIn = 0.3;
    const pose =
      this.trail.length >= 12
        ? this.trail.shift()!
        : { x: 0, y: 0, z: 0, yaw: 0 };
    pose.x = this.x;
    pose.y = this.y;
    pose.z = this.z;
    pose.yaw = this.yaw;
    this.trail.push(pose);
  }

  /** Where it stood well before, the last place first. */
  *past(): Generator<Readonly<Pose>> {
    for (let i = this.trail.length - 1; i >= 0; i -= 1) yield this.trail[i]!;
  }

  /** R: back to a place where it stood well, on its wheels. Tells whether it moved. */
  rescue(): boolean {
    const back = this.trail.length > 2 ? 2 : this.trail.length;
    let at: Pose | undefined;
    for (let i = 0; i < back; i += 1) at = this.trail.pop();
    const { x, y, z, yaw } = this;
    const rest = this.trail.slice();
    this.put(at ?? { x, y, z, yaw });
    this.trail.push(...rest);
    this.lost = 0;
    return at !== undefined;
  }
}
