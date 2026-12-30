import type { Struck } from './events';
import type { VehicleSpec } from './specs';

// How a car or motorbike moves: an arcade model with weight. It lives on the
// ground (x, z and a direction); height and slopes come from the ground under each
// wheel, so it can neither turn over nor fall through. Walls, trees, people and
// other vehicles are contacts that push it out and take its speed. No three.js, no
// physics engine and nothing allocated per step: see `Surroundings`.
//
// Below walking pace a car follows its front wheels. Faster, each axle holds as
// well as its tyres do (`tyre`): that depends on the weight on it, which goes
// forward when one brakes, and on what pedals and handbrake ask of it. The front
// wheels look where the car goes and only a little further, so keys are enough.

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
  /** Without a mass the other one is infinitely heavy; else `Motion.weight` there (t). */
  mass?: number | undefined;
  /** Its speed at that point (m/s). */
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
  /** `v` has pushed the vehicle `k.id` with this impulse (t·m/s) at (k.px, k.pz). */
  gave?(k: Contact, jx: number, jz: number, v: Motion): void;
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
  /** What the hit did to its own speed (m/s): little when the other one is light. */
  felt?: number;
}

/**
 * More than this up or down from one place to the next is a wall or an edge: no way. The places
 * are nearer together than the treads of a stair, so each of its steps counts for itself.
 */
export const STEP_UP = 0.3,
  STEP_DOWN = 0.36;
const PROBE = [0.175, 0.35, 0.525, 0.7, 0.875, 1.05];
/** Steeper than this (rise per metre) is no stair: somebody has piled up terraces. */
const STEEP = 0.75;
/** Metres between two looks on the way to a place (`climb`). */
const TREAD = 0.175;

/**
 * Height of the ground at (x1, z1) when wheels can get there from (x0, z0) at the height `y`,
 * step by step; undefined when a wall, an edge or a hole is between.
 */
export function climb(
  ground: Surroundings['ground'],
  x0: number,
  z0: number,
  y: number,
  x1: number,
  z1: number,
): number | undefined {
  const n = Math.max(1, Math.ceil(Math.hypot(x1 - x0, z1 - z0) / TREAD));
  let last = y;
  for (let i = 1; i <= n; i += 1) {
    const t = i / n;
    if (!ground(x0 + (x1 - x0) * t, z0 + (z1 - z0) * t, last + 0.7, under))
      return undefined;
    const rise = under.y - last;
    if (rise >= STEP_UP || rise <= -STEP_DOWN) return undefined;
    last = under.y;
  }
  return last;
}
/** Two vehicles that overlap move apart by this share at once, and never by more (m). */
const APART = 0.8,
  APART_MOST = 0.12;
/** So long after a touch a wall still backs a vehicle (s). */
const BACKED = 0.12;
/** What lies on its side brakes by scraping (m/s²). */
const SCRAPE = 5.5;
/** Leaning more than this, a motorbike lies (rad). */
export const LIES = 0.7;
/**
 * How a ridden one lies into a curve: the share of what the forces ask for, the
 * most (rad), how willingly it follows (1/s) and how fast at most (rad/s).
 */
export const LIE = { share: 0.55, most: 0.42, quick: 4.6, pace: 1 } as const;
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

/** Side slip at which a tyre holds best (rad), and how much further the keys turn it. */
const BEST = 0.13,
  ASKED = 1.22;
/** What is left of the hold of a tyre that slides far. */
const SLIDES = 0.78;
/** The back holds a little better than the front: it follows. */
const FOLLOWS = 1.14;
/** Height of the middle over the length between the axles: how much weight moves. */
const TIPS = 0.21;
/** Between these speeds the tyres take over from the plain steering (m/s). */
const CREEP = 2.6,
  ROLLS = 5.2;
/** How uneven it is: ups and downs of the body at speed (m). */
const ROUGH: Record<SurfaceKind, number> = {
  road: 0.0022,
  floor: 0.0008,
  dirt: 0.013,
  grass: 0.02,
};
/** A wheel hangs down so far and goes up so far on its spring (m). */
const HANGS = 0.075,
  GIVES = 0.07;

/** Hold of a tyre, 0..1, for a side slip of `x` times the best one: soft at the end. */
export function tyre(x: number): number {
  const k = Math.abs(x),
    bell = (2 * k) / (1 + k * k);
  return Math.sign(x) * (k < 1 ? bell : SLIDES + (1 - SLIDES) * bell);
}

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
  /** The same for the front and the back wheels: marks, smoke, sound. */
  slideFront = 0;
  slideBack = 0;
  /** 0..1: how far the pedal has blocked the front wheels. */
  locked = 0;
  /** 0..1: wheels that turn faster than it moves. */
  spinning = 0;
  /** Speeding up along the nose, and pushed to the left by the tyres (m/s²), smoothed. */
  surge = 0;
  sway = 0;
  /** Of each wheel on its spring, up is positive (m), in the order of `under`. */
  readonly drop = [0, 0, 0, 0];
  /** Set for one look: the hardest knock from the ground (m/s upwards at a wheel). */
  jolt = 0;
  /** A bent front pulls to one side (rad, left is positive). */
  bent = 0;
  private way = 0;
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
  /** A motorbike that has fallen: how far it leans in the end (rad, right side down is positive). */
  down = 0;
  /** Out of the wall it touched last, and for how long that still counts. */
  private backX = 0;
  private backZ = 0;
  private backed = 0;
  private slid = false;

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
    this.slide = this.scrub = this.slideFront = this.slideBack = 0;
    this.locked = this.spinning = this.surge = this.sway = this.jolt = 0;
    this.drop.fill(0);
    this.airborne = false;
    this.lost = this.down = this.backed = 0;
    this.trail.length = 0;
    this.under.fill(at.y);
    this.slope = this.bank = 0;
    if (env) this.settleNow(env);
  }

  /** Down on the ground, at once. */
  settleNow(env: Surroundings): void {
    this.airborne = false;
    for (let i = 0; i < 3; i += 1) this.settle(env, 1);
    this.heave = this.heaveV = this.vy = this.landed = this.jolt = 0;
    this.nod = this.nodV = this.leanV = 0;
    this.lean = this.down;
    this.drop.fill(0);
  }

  /** Somebody has bumped into it: it sways on its springs. */
  shove(lean: number, nod: number): void {
    this.leanV += lean;
    this.nodV += nod;
  }
  /** A picture further while nobody drives it. */
  rest(dt: number): void {
    // One that slides has had its springs already.
    if (this.slid) {
      this.slid = false;
      return;
    }
    if (
      Math.abs(this.leanV) +
        Math.abs(this.nodV) +
        Math.abs(this.lean - this.down) +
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

  get lies(): boolean {
    return Math.abs(this.lean) > LIES;
  }
  private get inertia(): number {
    const { half, mass } = this.spec;
    return (mass * (half[0] ** 2 + half[1] ** 2)) / 2.2;
  }
  /** How heavy it feels to somebody who pushes there along n (t): off its middle it turns away. */
  weight(px: number, pz: number, nx: number, nz: number): number {
    const arm = (pz - this.z) * nx - (px - this.x) * nz;
    return 1 / (1 / this.spec.mass + (arm * arm) / this.inertia);
  }
  /** Somebody pushes it there (t·m/s). */
  give(px: number, pz: number, jx: number, jz: number): void {
    const { mass } = this.spec;
    this.vx += jx / mass;
    this.vz += jz / mass;
    const turn = ((pz - this.z) * jx - (px - this.x) * jz) / this.inertia;
    this.spin = clamp(this.spin + turn, -3.2, 3.2);
  }
  /** Is there a wall that keeps it from going along (dx, dz)? */
  backedBy(dx: number, dz: number): boolean {
    return this.backed > 0 && this.backX * dx + this.backZ * dz < -0.3;
  }

  /** Nobody is at the wheel and something has pushed it: it slides until it stands. */
  skid(dt: number, env: Surroundings): void {
    if (dt <= 0) return;
    this.slid = true;
    const n = clamp(Math.ceil((this.speed * dt) / STRIDE), 1, 12);
    for (let i = 0; i < n; i += 1) this.glide(dt / n, env);
  }
  private glide(dt: number, env: Surroundings): void {
    const before = this.ahead;
    const v = this.speed;
    if (!this.airborne) {
      const hold =
        this.spec.grip * HOLD[this.surface] * (1 - 0.28 * env.wet) * GRAVITY;
      if (v > 0) {
        // The handbrake holds the back wheels; sideways all four tyres grip.
        const along =
          Math.abs(
            this.vx * Math.cos(this.yaw) - this.vz * Math.sin(this.yaw),
          ) / v;
        const stop = this.lies ? SCRAPE : hold * (0.7 - 0.25 * along);
        const k = Math.max(0, 1 - (stop * dt) / v);
        this.vx *= k;
        this.vz *= k;
      }
      this.spin = near(this.spin, 0, (this.lies ? 3 : 5) * dt);
    }
    const { x, z, yaw } = this;
    if (this.move(dt, env) && this.wedged(env)) {
      // Between two that do not give way: rather not at all than into one of them.
      this.x = x;
      this.z = z;
      this.yaw = yaw;
      this.vx = this.vz = this.spin = 0;
    }
    this.springs((this.ahead - before) / dt, 0, dt);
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
    const before = f,
      aside = s;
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
      // A full brake holds the front wheels in the end: it slides on, and steers less.
      const blocks = this.braking > 0.96 && f > 3.5;
      this.locked = near(
        this.locked,
        blocks ? 1 : 0,
        dt * (blocks ? 1.5 / (HOLD[this.surface] * wet) : 7),
      );
      const stop =
        drag +
        this.braking *
          Math.min(spec.brake, hold * 1.1) *
          (1 - 0.13 * this.locked) +
        (c.hand ? Math.min(5.2, hold * 0.6) : 0);
      f += (push - GRAVITY * Math.sin(this.slope) * (bike ? 0.7 : 1)) * dt;
      f = near(f, 0, stop * dt);
      // Standing on a slope it stays where it is.
      if (gas === 0 && Math.abs(f) < 0.12) f = 0;

      const v = Math.hypot(f, s);
      // How much the tyres have to say (0: it creeps, or goes backwards).
      const tyres =
        bike || f < 0 ? 0 : clamp((v - CREEP) / (ROLLS - CREEP), 0, 1);
      const spun = this.spin,
        slid = s;
      let front = 0,
        rear = 0;

      // Steering: less turn of the wheel the faster it goes.
      const calm = 1 / (1 + (Math.abs(f) / (bike ? 7.5 : 9.5)) ** 1.6);
      let want = c.steer * spec.lock * (0.1 + 0.9 * calm);
      // Way of the front axle, seen from the nose (left is positive).
      const heads = -Math.atan2(s - spun * spec.front, Math.max(f, 0.5));
      if (tyres > 0) {
        const most = clamp(
          heads + c.steer * BEST * ASKED + this.bent,
          -spec.lock,
          spec.lock,
        );
        want += (most - want) * tyres;
      }
      const quick = spec.quick * (c.steer === 0 ? 1.5 : 1);
      this.steer = near(
        this.steer,
        want,
        quick * dt * (tyres > 0 ? 0.62 + 0.38 * calm : 0.45 + 0.55 * calm),
      );

      if (tyres < 1) {
        const base = spec.front - spec.rear;
        let turn = (f * Math.tan(this.steer)) / base;
        const loose = c.hand && Math.abs(f) > 3;
        if (loose) turn *= 1.55;
        // Nobody turns harder than the tyres hold.
        const most = (hold * (loose ? 1.5 : 1.08)) / Math.max(Math.abs(f), 1.5);
        turn = clamp(turn, -most, most);
        this.spin = near(spun, turn, spec.turnIn * dt);
        // The tyres pull the sideways speed out, as far as they hold.
        const limit = hold * (loose ? 0.42 : 1) * (1 - 0.3 * this.locked) * dt;
        // The back axle of a car follows its own nose: so its middle moves a little aside.
        const own = bike ? 0 : this.spin * spec.rear;
        const wish = (own - s) * ease(bike ? 22 : 15, dt);
        s += clamp(wish, -limit, limit);
        const over = Math.abs(wish) > limit * 1.02 ? 1 : 0;
        const slip = clamp((Math.abs(s - own) - 0.5) / 2.6, 0, 1);
        front = rear = Math.max(slip, over * slip);
      }
      if (tyres > 0) {
        // Weight goes to the front when it slows down, and to the back with gas.
        const weight = clamp(0.5 - (TIPS * this.surge) / GRAVITY, 0.36, 0.66);
        const at = this.steer - heads;
        const back = Math.atan2(slid - spun * spec.rear, Math.max(f, 0.5));
        // The front wheels pull, stop and steer: they share their hold.
        const busy = clamp(push / hold, 0, 0.9);
        const holdF =
          hold *
          weight *
          Math.sqrt(1 - 0.55 * busy * busy) *
          (1 - 0.38 * this.locked);
        // With gas a slide lives on: the back lets go a little more.
        const holdR =
          hold *
          (1 - weight) *
          FOLLOWS *
          (1 - 0.22 * this.gas * this.slideBack);
        const forceF = holdF * tyre(at / BEST);
        // Locked by the handbrake a tyre only rubs against the way it slides.
        const forceR = c.hand
          ? -holdR * 0.62 * Math.sin(back)
          : -holdR * tyre(back / BEST);
        const c1 = Math.cos(this.steer);
        // Both to the right from here on; `forceF` pushes to the left.
        const sf = -forceF * c1;
        const s1 = slid + (sf + forceR) * dt;
        const turns =
          -(sf * spec.front + forceR * spec.rear) /
          (0.36 * (spec.half[0] ** 2 + spec.half[1] ** 2));
        const s2 = clamp(
          (spun + turns * dt) * (1 - (c.hand ? 0.5 : 1.3) * dt),
          -2.9,
          2.9,
        );
        s += (s1 - s) * tyres;
        this.spin += (s2 - this.spin) * tyres;
        f = Math.max(
          0,
          f - Math.abs(forceF * Math.sin(this.steer)) * tyres * dt,
        );
        const fast = clamp(v / 6, 0, 1);
        const over = (slip: number) =>
          clamp((Math.abs(slip) - BEST * 1.06) / 0.3, 0, 1) * fast;
        front += (over(at) - front) * tyres;
        rear += (over(back) - rear) * tyres;
      }
      const lets = dt * 6;
      this.slideFront = near(this.slideFront, front, lets);
      this.slideBack = near(this.slideBack, rear, lets);
      this.slide = Math.max(this.slideFront, this.slideBack);
      this.spinning = near(
        this.spinning,
        c.gas > 0.9 && f > 0.3 && f < 3.4 && spec.pull > 3.5 && !back
          ? 0.65 * (1 - f / 3.4)
          : 0,
        dt * 7,
      );
      const rubs =
        c.hand && Math.abs(f) > 1.5
          ? clamp(Math.abs(f) / 9, 0.25, 1)
          : this.locked * clamp(Math.abs(f) / 7, 0, 1);
      this.scrub = near(this.scrub, Math.max(this.spinning, rubs), dt * 7);
    }
    this.engine(f, dt, c, gas);

    // New direction, same speed over the ground: that is what makes it slide.
    this.vx = f * cos + s * sin;
    this.vz = -f * sin + s * cos;
    this.move(dt, env);
    const way = this.ahead * dt;
    this.way += way;
    // A car is pulled by its front wheels, a motorbike by the one at the back.
    const slips = this.spinning * 7 * dt;
    this.roll +=
      (way * (1 - 0.9 * this.locked) + (bike ? 0 : slips)) / spec.wheel;
    this.rollBack += c.hand ? 0 : (way + (bike ? slips : 0)) / spec.wheel;
    const push = (this.ahead - before) / dt;
    // Left is where the nose goes in a left turn; what a wall does is no weight.
    const pulled = bike
      ? this.ahead * this.spin
      : this.ahead * this.spin - (this.side - aside) / dt;
    this.surge += (clamp(push, -12, 12) - this.surge) * ease(9, dt);
    this.sway += (clamp(pulled, -12, 12) - this.sway) * ease(12, dt);
    this.springs(push, bike ? pulled : this.sway, dt);
    this.remember(dt);
  }

  /** Is it still in a wall or in somebody's place, after all has pushed it out? */
  private wedged(env: Surroundings): boolean {
    const n = env.contacts(this, list);
    for (let i = 0; i < n; i += 1) {
      const k = list[i]!;
      if ((k.what === 'person' || k.what === '') && k.depth > 0.02) return true;
    }
    return false;
  }

  /**
   * On by one small step, out of all it touches, and down to the ground. True: the
   * last look still found something.
   */
  private move(dt: number, env: Surroundings): boolean {
    this.dt = dt;
    this.x += this.vx * dt;
    this.z += this.vz * dt;
    this.yaw += this.spin * dt;

    this.clear += dt;
    this.backed = Math.max(0, this.backed - dt);
    if (!this.airborne) this.edges(env);
    let tight = true;
    for (let pass = 0; pass < 3; pass += 1) {
      const n = env.contacts(this, list);
      if (!n) {
        tight = false;
        break;
      }
      // Walls come first in the list. Where vehicles push each other they have the last word.
      let back = this.slid;
      for (let i = 0; i < n; i += 1) back ||= list[i]!.mass !== undefined;
      for (let i = 0; i < n; i += 1)
        this.push(list[back ? n - 1 - i : i]!, pass === 0, env);
    }
    this.settle(env, dt);

    const c1 = Math.cos(this.yaw),
      s1 = Math.sin(this.yaw);
    this.ahead = this.vx * c1 - this.vz * s1;
    this.side = this.vx * s1 + this.vz * c1;
    return tight;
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
    want = Math.max(want, 0.95 * this.spinning);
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
        const rise = there ? under.y - last : -9;
        if (
          rise < STEP_UP &&
          rise > -STEP_DOWN &&
          Math.abs(under.y - here) < STEP_UP + STEEP * far
        ) {
          last = under.y;
          continue;
        }
        if (this.kerb(env, x, w, last)) return;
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
    this.push(step, true, env);
    return true;
  }

  private push(k: Contact, first: boolean, env: Surroundings): void {
    const heavy = k.mass === undefined;
    const out = heavy ? k.depth : Math.min(k.depth * APART, APART_MOST);
    this.x += k.nx * out;
    this.z += k.nz * out;
    if (heavy) {
      this.backX = k.nx;
      this.backZ = k.nz;
      this.backed = BACKED;
    }
    this.clear = 0;
    const rx = k.px - this.x,
      rz = k.pz - this.z;
    // The point there moves with the vehicle and its turning.
    const ux = k.vx ?? 0,
      uz = k.vz ?? 0;
    const vx = this.vx + this.spin * rz - ux,
      vz = this.vz - this.spin * rx - uz;
    const into = vx * k.nx + vz * k.nz;
    if (into >= 0) return;
    const { mass } = this.spec,
      { inertia } = this;
    const arm = rz * k.nx - rx * k.nz;
    const person = k.what === 'person';
    const bounce = person ? 0 : into < -2 ? 0.22 : 0;
    const j =
      (-(1 + bounce) * into) /
      (1 / mass + (arm * arm) / inertia + (heavy ? 0 : 1 / k.mass!));
    this.vx += (j * k.nx) / mass;
    this.vz += (j * k.nz) / mass;
    this.spin = clamp(this.spin + (arm * j) / inertia, -3.2, 3.2);
    // Scraping along costs speed.
    const tx = -k.nz,
      tz = k.nx,
      along = (this.vx - ux) * tx + (this.vz - uz) * tz,
      rub = near(along, 0, (0.18 * j) / mass) - along;
    this.vx += tx * rub;
    this.vz += tz * rub;
    if (!heavy)
      env.gave?.(
        k,
        -j * k.nx - tx * rub * mass,
        -j * k.nz - tz * rub * mass,
        this,
      );
    if (first) this.hit(-into, j / mass, k);
  }

  private hit(speed: number, felt: number, k: Contact): void {
    if (speed < 0.35 || this.hits.length > 7) return;
    this.hits.push({
      speed,
      x: k.px,
      z: k.pz,
      nx: k.nx,
      nz: k.nz,
      what: k.what,
      kind: k.kind,
      felt,
    });
  }

  /** Height and slope from the ground under the wheels. */
  private settle(env: Surroundings, dt: number): void {
    const { spec, under: h } = this;
    let found = 0;
    for (let i = 0; i < 4; i += 1) {
      const z = i % 2 ? spec.track : -spec.track;
      if (!spec.track && i % 2) {
        h[i] = h[i - 1]!;
        continue;
      }
      const x = i < 2 ? spec.front : spec.rear;
      // On a stair the wheels in front stand far higher than the middle.
      const from = this.y + Math.max(0.6, this.slope * x + 0.4);
      if (env.ground(this.worldX(x, z), this.worldZ(x, z), from, under)) {
        // How quickly it throws the wheel up or lets it fall.
        const step = Math.abs(under.y - h[i]!);
        if (step > 0.012 && step < STEP_DOWN && dt < 0.5) {
          const kick =
            step * clamp(this.speed, 1, 14) * (under.y > h[i]! ? 1 : -0.6);
          this.jolt = Math.max(this.jolt, Math.abs(kick));
          this.heaveV += 0.16 * kick;
          this.nodV += (i < 2 ? 0.22 : -0.22) * kick;
          this.leanV += (i % 2 ? -0.18 : 0.18) * kick;
        }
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
    const k = ease(20, dt);
    const base = spec.front - spec.rear;
    // The axles follow the ground at once, the body on its springs a moment later.
    const rises = (Math.atan2((a + b - c - d) / 2, base) - this.slope) * k;
    this.slope += rises;
    if (dt < 0.5) this.nod = clamp(this.nod - rises * 0.55, -0.11, 0.11);
    if (spec.track) {
      const tips =
        (Math.atan2((a + c - b - d) / 2, spec.track * 2) - this.bank) * k;
      this.bank += tips;
      if (dt < 0.5) this.lean = clamp(this.lean - tips * 0.6, -0.14, 0.14);
    }
    const y0 = this.y;
    if (this.y - goal > 0.07 && dt < 0.5) {
      this.airborne = true;
      this.vy -= GRAVITY * dt;
      this.y = Math.max(goal, this.y + this.vy * dt);
      if (this.y > goal + 0.001) {
        this.drop.fill(-HANGS);
        return;
      }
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
    this.heave = clamp(this.heave - (this.y - y0) * 0.8, -0.09, 0.09);
    if (!spec.track) return;
    for (let i = 0; i < 4; i += 1) {
      const x = i < 2 ? spec.front : spec.rear,
        z = i % 2 ? spec.track : -spec.track;
      const plane = this.y + this.slope * x - this.bank * z;
      this.drop[i] = clamp(h[i]! - plane, -HANGS, GIVES);
    }
  }

  private springs(push: number, turn: number, dt: number): void {
    const { spec } = this;
    const bike = spec.track === 0;
    const a = clamp(push, -11, 8);
    // Lawn and dirt shake it, a road only murmurs.
    const shaken =
      ROUGH[this.surface] *
      (this.airborne ? 0 : clamp(Math.abs(this.ahead) / 6, 0, 1));
    const q = this.way;
    const w = bike ? 13 : 9.5,
      damp = bike ? 0.7 : 0.42;
    this.nodV +=
      (w *
        w *
        (a * spec.pitch + 0.5 * shaken * Math.sin(q * 2.3 + 1) - this.nod) -
        2 * damp * w * this.nodV) *
      dt;
    this.nod += this.nodV * dt;
    const goal = shaken * (Math.sin(q * 1.9) + 0.6 * Math.sin(q * 3.1 + 2));
    this.heaveV +=
      (190 * (goal - this.heave) - 2 * 0.36 * 13.8 * this.heaveV) * dt;
    this.heave = clamp(this.heave + this.heaveV * dt, -0.1, 0.1);
    if (bike) {
      if (this.down) {
        this.lean += (this.down - this.lean) * ease(6, dt);
        this.leanV = 0;
        return;
      }
      // A bike lies into the curve: the left side goes down in a left turn. Its
      // weight and the rider take their time: softly in, softly out, and from
      // side to side through the upright.
      const want = -clamp(
        Math.atan(turn / GRAVITY) * LIE.share,
        -LIE.most,
        LIE.most,
      );
      // Standing it is only set upright by its rider.
      const stands = Math.abs(this.ahead) < 1,
        quick = stands ? 7 : LIE.quick,
        pace = stands ? 3 : LIE.pace;
      this.leanV +=
        (quick * quick * (want - this.lean) - 2 * quick * this.leanV) * dt;
      this.leanV = clamp(this.leanV, -pace, pace);
      this.lean += this.leanV * dt;
      return;
    }
    const want =
      clamp(turn, -11, 11) * spec.roll + 0.8 * shaken * Math.sin(q * 1.7 + 4);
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
