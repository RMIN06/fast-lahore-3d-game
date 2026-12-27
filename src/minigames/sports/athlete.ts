import { Group, MathUtils, Matrix4, Quaternion, Vector3 } from 'three';
import type { Object3D } from 'three';
import { BodySolver, newPosture } from './body';
import type { Feet, Posture } from './body';
import type { Figure } from './players';

// A player on a court: steps with planted feet, holds a stance and plays
// motions (strokes, kicks, dives) that reach for the real ball.

// ---------------------------------------------------------------- motions

/** Rows of [time, values…]; what a motion leaves out stays as the stance. */
export interface Tracks {
  hip?: number[][];
  turn?: number[][];
  spine?: number[][];
  head?: number[][];
  handL?: number[][];
  handR?: number[][];
  elbowL?: number[][];
  elbowR?: number[][];
  dir?: number[][];
  face?: number[][];
  footL?: number[][];
  footR?: number[][];
  /** [left, right] */
  step?: number[][];
  toe?: number[][];
  curl?: number[][];
  /** [left, right] */
  wrist?: number[][];
  twist?: number[][];
  reach?: number[][];
  /** [both hands on the handle, gap] */
  both?: number[][];
}
export interface Motion {
  seconds: number;
  /** When the ball is met (s). */
  contact: number;
  /** Seconds to blend in and out. */
  fade?: [number, number];
  /** What meets the ball: a point on the held thing, a foot or the hands. */
  meet?: {
    with: 'prop' | 'footR' | 'footL' | 'hands' | 'handR' | 'handL';
    along?: number;
  };
  tracks: Tracks;
}

const VEC: [keyof Tracks, (p: Posture) => Vector3][] = [
  ['hip', (p) => p.hip],
  ['turn', (p) => p.hipTurn],
  ['spine', (p) => p.spine],
  ['head', (p) => p.head],
  ['handL', (p) => p.hands[0]],
  ['handR', (p) => p.hands[1]],
  ['elbowL', (p) => p.elbows[0]],
  ['elbowR', (p) => p.elbows[1]],
  ['dir', (p) => p.propDir],
  ['face', (p) => p.propFace],
  ['footL', (p) => p.feet[0]],
  ['footR', (p) => p.feet[1]],
];

/** One value of a track at time t: smooth curve through its rows. */
export function sample(rows: number[][], t: number, col: number): number {
  const n = rows.length;
  const first = rows[0]!,
    last = rows[n - 1]!;
  if (n === 1 || t <= first[0]!) return first[col]!;
  if (t >= last[0]!) return last[col]!;
  let i = 0;
  while (rows[i + 1]![0]! < t) i += 1;
  const p1 = rows[i]!,
    p2 = rows[i + 1]!,
    p0 = rows[i - 1] ?? p1,
    p3 = rows[i + 2] ?? p2;
  const h = p2[0]! - p1[0]!,
    u = (t - p1[0]!) / h;
  const m1 = p2 === p0 ? 0 : ((p2[col]! - p0[col]!) / (p2[0]! - p0[0]!)) * h,
    m2 = p3 === p1 ? 0 : ((p3[col]! - p1[col]!) / (p3[0]! - p1[0]!)) * h;
  const u2 = u * u,
    u3 = u2 * u;
  return (
    (2 * u3 - 3 * u2 + 1) * p1[col]! +
    (u3 - 2 * u2 + u) * (i === 0 ? 0 : m1) +
    (-2 * u3 + 3 * u2) * p2[col]! +
    (u3 - u2) * (i + 2 >= n ? 0 : m2)
  );
}

const mixTo = (v: Vector3, rows: number[][], t: number, w: number) => {
  v.x += (sample(rows, t, 1) - v.x) * w;
  v.y += (sample(rows, t, 2) - v.y) * w;
  v.z += (sample(rows, t, 3) - v.z) * w;
};
const pairTo = (
  p: [number, number],
  rows: number[][],
  t: number,
  w: number,
) => {
  p[0] += (sample(rows, t, 1) - p[0]) * w;
  p[1] += (sample(rows, t, 2) - p[1]) * w;
};

/** Moves posture `p` towards a motion at time t with weight w. */
function applyMotion(p: Posture, tracks: Tracks, t: number, w: number) {
  for (let i = 0; i < VEC.length; i += 1) {
    const [key, of] = VEC[i]!;
    const rows = tracks[key];
    if (rows) mixTo(of(p), rows, t, w);
  }
  if (tracks.step) pairTo(p.step, tracks.step, t, w);
  if (tracks.toe) pairTo(p.toeDown, tracks.toe, t, w);
  if (tracks.curl) pairTo(p.curl, tracks.curl, t, w);
  if (tracks.wrist) pairTo(p.wrist, tracks.wrist, t, w);
  if (tracks.twist) pairTo(p.twist, tracks.twist, t, w);
  if (tracks.reach) pairTo(p.reach, tracks.reach, t, w);
  if (tracks.both) {
    p.both += (sample(tracks.both, t, 1) - p.both) * w;
    p.gap += (sample(tracks.both, t, 2) - p.gap) * w;
  }
}

function copyPosture(to: Posture, from: Posture) {
  for (let i = 0; i < VEC.length; i += 1) {
    const of = VEC[i]![1];
    of(to).copy(of(from));
  }
  for (const s of [0, 1] as const) {
    to.step[s] = from.step[s];
    to.toeDown[s] = from.toeDown[s];
    to.curl[s] = from.curl[s];
    to.wrist[s] = from.wrist[s];
    to.twist[s] = from.twist[s];
    to.reach[s] = from.reach[s];
  }
  to.hold = from.hold;
  to.both = from.both;
  to.gap = from.gap;
}

/** How somebody stands between strokes. */
export interface Stance {
  tracks: Tracks;
  /** Half the distance between the feet, and how far the right one is back. */
  width: number;
  stagger: number;
  hold?: boolean;
  /** Toes turned out (rad). */
  splay?: number;
}

// ---------------------------------------------------------------- walking

const smooth = (t: number) => t * t * (3 - 2 * t);
const clamp = MathUtils.clamp;

/** Plants feet on the ground and swings them forward; no sliding. */
export class Steps implements Feet {
  at: [Vector3, Vector3] = [new Vector3(), new Vector3()];
  yaw: [number, number] = [0, 0];
  pitch: [number, number] = [0, 0];
  /** Arm swing −1…1 and how much of a run it is. */
  swing = 0;
  run = 0;
  bob = 0;
  phase = 0;
  /** Set for one frame when a foot lands (0 none, 1 walk … 2 run). */
  landed = 0;
  private x: [number, number] = [0, 0];
  private z: [number, number] = [0, 0];
  private turn: [number, number] = [0, 0];
  private h: [number, number] = [0, 0];
  private fx: [number, number] = [0, 0];
  private fz: [number, number] = [0, 0];
  private ft: [number, number] = [0, 0];
  private up: [boolean, boolean] = [false, false];
  private idle: [number, number] = [1, 1];
  private effort = 0;
  private going = false;

  constructor(private readonly scale: number) {}

  reset(px: number, pz: number, yaw: number, width: number, stagger: number) {
    for (const s of [0, 1] as const) {
      const o = s ? 1 : -1;
      const dx = o * width * this.scale,
        dz = (s ? stagger : -stagger) * this.scale * 0.5;
      this.x[s] = px + Math.cos(yaw) * dx + Math.sin(yaw) * dz;
      this.z[s] = pz - Math.sin(yaw) * dx + Math.cos(yaw) * dz;
      this.turn[s] = yaw;
      this.h[s] = 0;
      this.up[s] = false;
      this.idle[s] = 1;
      this.pitch[s] = 0;
    }
  }

  update(
    dt: number,
    px: number,
    pz: number,
    yaw: number,
    vx: number,
    vz: number,
    width: number,
    stagger: number,
    splay: number,
  ) {
    const speed = Math.hypot(vx, vz);
    const cos = Math.cos(yaw),
      sin = Math.sin(yaw);
    this.landed = 0;
    this.run +=
      (smooth(clamp((speed - 1.9) / 1.9, 0, 1)) - this.run) *
      Math.min(1, dt * 8);
    const moving = speed > 0.22;
    this.effort +=
      ((moving ? Math.min(1, speed / 1.5) : 0) - this.effort) *
      Math.min(1, dt * 7);
    const cycle =
      (speed < 2 ? 1.12 - 0.12 * speed : 0.88 - 0.065 * (speed - 2)) *
      Math.sqrt(this.scale);
    const T = Math.max(0.54, cycle);
    const duty = 0.6 - 0.33 * this.run;
    if (moving && !this.going) {
      // Set off with the foot that is further behind.
      const behind = (i: 0 | 1) =>
        (this.x[i] - px) * vx + (this.z[i] - pz) * vz;
      const s = behind(1) < behind(0) ? 1 : 0;
      this.phase = (duty - s * 0.5 + 1) % 1;
    }
    this.going = moving;
    if (moving) this.phase = (this.phase + dt / T) % 1;
    const narrow = moving
      ? 1 -
        (0.55 * Math.min(1, speed / 3) * Math.abs(-vx * sin - vz * cos)) /
          Math.max(speed, 0.01)
      : 1;
    for (const s of [0, 1] as const) {
      const o = s ? 1 : -1;
      const dx = o * width * narrow * this.scale,
        dz = (s ? stagger : -stagger) * this.scale * 0.5 * (moving ? 0.3 : 1);
      const hx = px + cos * dx + sin * dz,
        hz = pz - sin * dx + cos * dz;
      const want = yaw - o * splay;
      if (moving) {
        const lp = (this.phase + s * 0.5) % 1;
        this.idle[s] = 1;
        if (lp < duty) {
          if (this.up[s]) {
            this.up[s] = false;
            this.landed = 1 + this.run;
          }
          this.h[s] = 0;
          // The heel comes up at the end of the step on the ground.
          const e = clamp((lp / duty - 0.62) / 0.38, 0, 1);
          this.pitch[s] = e * e * (0.55 + 0.35 * this.run) * this.effort;
        } else {
          if (!this.up[s]) this.begin(s);
          const u = (lp - duty) / (1 - duty);
          const left = (1 - u) * (1 - duty) * T + duty * T * 0.43;
          const k = smooth(u);
          this.x[s] = this.fx[s] + (hx + vx * left - this.fx[s]) * k;
          this.z[s] = this.fz[s] + (hz + vz * left - this.fz[s]) * k;
          this.turn[s] = this.ft[s] + (want - this.ft[s]) * k;
          this.h[s] =
            Math.sin(Math.PI * u) *
            (0.07 + 0.2 * this.run) *
            this.scale *
            Math.min(1, speed);
          const forward = -(vx * sin + vz * cos) / speed;
          this.pitch[s] =
            (1 - u) * (1 - u) * (0.6 + 0.5 * this.run) -
            u * u * 0.22 * (1 - this.run) * Math.max(0, forward);
        }
      } else {
        const other = (1 - s) as 0 | 1;
        if (this.idle[s] < 1 || this.up[s]) {
          if (this.up[s] && this.idle[s] === 1) {
            this.begin(s);
            this.idle[s] = 0;
          }
          this.idle[s] = Math.min(1, this.idle[s] + dt / 0.24);
          const k = smooth(this.idle[s]);
          this.x[s] = this.fx[s] + (hx - this.fx[s]) * k;
          this.z[s] = this.fz[s] + (hz - this.fz[s]) * k;
          this.turn[s] = this.ft[s] + (want - this.ft[s]) * k;
          this.h[s] = Math.sin(Math.PI * this.idle[s]) * 0.05 * this.scale;
          this.pitch[s] *= 1 - Math.min(1, dt * 12);
          if (this.idle[s] === 1) this.up[s] = false;
        } else {
          this.h[s] = 0;
          this.pitch[s] *= 1 - Math.min(1, dt * 12);
          const far = Math.hypot(this.x[s] - hx, this.z[s] - hz) / this.scale;
          if (
            this.idle[other] === 1 &&
            !this.up[other] &&
            (far > 0.075 || Math.abs(this.turn[s] - want) > 0.3)
          ) {
            this.begin(s);
            this.idle[s] = 0;
          }
        }
      }
      const rx = this.x[s] - px,
        rz = this.z[s] - pz;
      this.at[s].set(cos * rx - sin * rz, this.h[s], sin * rx + cos * rz);
      this.yaw[s] = this.turn[s] - yaw;
    }
    this.swing = Math.sin(this.phase * Math.PI * 2 + 0.55) * this.effort;
    this.bob =
      Math.cos(this.phase * Math.PI * 4 + 0.6) *
      (0.012 + 0.024 * this.run) *
      this.effort;
  }

  private begin(s: 0 | 1) {
    this.up[s] = true;
    this.fx[s] = this.x[s];
    this.fz[s] = this.z[s];
    this.ft[s] = this.turn[s];
  }
}

// ---------------------------------------------------------------- the player

const turnTo = (from: number, to: number) => {
  let d = (to - from) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d < -Math.PI) d += Math.PI * 2;
  return d;
};

const tmp = new Vector3(),
  tmp2 = new Vector3(),
  way = new Vector3();

interface Worn {
  o: Object3D;
  joint: string;
  to: string | undefined;
  offset: Vector3 | undefined;
  /** From the thing's own axes to the joint's, for the body it was fitted to. */
  turn: Quaternion;
  fits: BodySolver | undefined;
}

/** Fits a worn thing to the body once. */
function fit(w: Worn, s: BodySolver) {
  w.fits = s;
  const from = s.joints.get(w.joint),
    to = w.to ? s.joints.get(w.to) : undefined;
  w.o.visible = Boolean(from);
  w.o.scale.setScalar(s.scale);
  if (!from || !to) return;
  const y = new Vector3().subVectors(from.rest, to.rest).normalize();
  const front = new Vector3(0, 0, -1);
  if (w.joint.startsWith('hand')) {
    const i = s.joints.get(w.joint.replace('hand', 'index_01')),
      k = s.joints.get(w.joint.replace('hand', 'pinky_01'));
    if (i && k) {
      front.subVectors(i.rest, k.rest).cross(y).normalize();
      if (front.x * from.rest.x < 0) front.negate();
    }
  }
  const z = front.negate().addScaledVector(y, -front.dot(y)).normalize();
  w.turn.setFromRotationMatrix(
    new Matrix4().makeBasis(new Vector3().crossVectors(y, z), y, z),
  );
}

/**
 * A match begins when everybody can be seen, at most `left` seconds late. Unit
 * tests have no canvas and no bodies: they do not wait.
 */
export class Arrival {
  private left = 15;
  get over(): boolean {
    return this.left <= 0;
  }

  waits(dt: number, all: readonly Athlete[], canvas: unknown): boolean {
    if (this.left <= 0) return false;
    this.left -= dt;
    if (!canvas || all.every((who) => who.here)) this.left = 0;
    return this.left > 0;
  }
}

export class Athlete {
  /** Stands at the feet, turned with the body; everything worn is inside. */
  readonly root = new Group();
  /** Bat, gloves, helmet: drawn only when the body is there to wear them. */
  private readonly gear = new Group();
  readonly at = new Vector3();
  yaw = 0;
  vx = 0;
  vz = 0;
  /** World point the eyes follow. */
  readonly look = new Vector3(0, 1.5, -10);
  /** Height above the ground while jumping. */
  hop = 0;
  /** Set for one frame when a foot lands. */
  footfall = 0;
  motion: Motion | undefined;
  /** Seconds into the motion. */
  t = 0;
  /** 1 plays at normal speed. */
  rate = 1;
  /** The motion waits here (s), wound up, until it is let go. */
  private pause = Infinity;
  /** World point the racket, bat, foot or hands should meet at contact. */
  readonly aim = new Vector3();
  aiming = false;
  readonly posture = newPosture();
  readonly steps: Steps;
  private readonly base = newPosture();
  private stance: Stance;
  private readonly held: Object3D[] = [];
  private readonly worn: Worn[] = [];
  private readonly lookIn = new Vector3(0, 0, -1);
  private readonly lookNow = new Vector3(0, 0, -1);
  private readonly lean = { f: 0, s: 0 };
  private hold = 0;
  private breath = Math.random() * 6;
  /** Whole-body weight of the present motion. */
  private weight = 0;

  constructor(
    public figure: Figure,
    stance: Stance,
  ) {
    this.root.add(figure.group, this.gear);
    this.stance = stance;
    this.steps = new Steps(figure.solver.scale);
    this.toStance(1);
  }

  get solver(): BodySolver {
    return this.figure.solver;
  }

  /** The body has been loaded. */
  get here(): boolean {
    return this.figure.ready !== false;
  }

  stand(stance: Stance) {
    this.stance = stance;
  }

  /** Has something in the right hand. */
  get holds(): boolean {
    return this.held.some((o) => o.visible);
  }
  /** Something in the right hand: tip along +Y, front face +Z. */
  holdThing(o: Object3D) {
    this.held.push(o);
    this.gear.add(o);
    this.hold = 1;
  }
  /**
   * Something worn on a joint (pads, helmet). With `to` it hangs along that
   * limb: −Y points to the next joint and −Z to the front (hands: to the back
   * of the hand). Hidden until the body has been loaded.
   */
  wear(o: Object3D, joint: string, to?: string, offset?: Vector3) {
    o.visible = false;
    this.worn.push({
      o,
      joint,
      to,
      offset,
      turn: new Quaternion(),
      fits: undefined,
    });
    this.gear.add(o);
  }

  place(x: number, y: number, z: number, yaw: number) {
    this.at.set(x, y, z);
    this.yaw = yaw;
    this.vx = this.vz = 0;
    this.hop = 0;
    this.motion = undefined;
    this.weight = 0;
    this.aiming = false;
    this.steps.reset(x, z, yaw, this.stance.width, this.stance.stagger);
    this.look.set(x - Math.sin(yaw) * 8, y + 1.3, z - Math.cos(yaw) * 8);
  }

  play(motion: Motion, at = 0, rate = 1) {
    this.motion = motion;
    this.t = at;
    this.rate = rate;
    this.pause = Infinity;
    this.aiming = false;
  }
  /** Wind up and wait `before` seconds ahead of the contact. */
  windUp(motion: Motion, before: number) {
    this.play(motion);
    this.pause = Math.max(0.05, motion.contact - before);
  }
  /** Start a motion so that its contact happens `seconds` from now. */
  playFor(motion: Motion, seconds: number) {
    if (this.pause < Infinity && this.motion?.contact === motion.contact) {
      // Already wound up: only the swing itself is left.
      this.motion = motion;
      this.rate = clamp(
        (motion.contact - this.t) / Math.max(seconds, 0.03),
        0.6,
        3.2,
      );
      this.pause = Infinity;
      return;
    }
    const rate = clamp(motion.contact / Math.max(seconds, 0.05), 0.75, 1.9);
    this.play(motion, Math.max(0, motion.contact - seconds * rate), rate);
  }
  /** Seconds until contact at the present rate (negative after it). */
  get untilContact() {
    return this.motion ? (this.motion.contact - this.t) / this.rate : Infinity;
  }
  get busy() {
    return this.motion !== undefined;
  }
  get waiting() {
    return this.motion !== undefined && this.pause < Infinity;
  }
  /** Let a wound-up motion go without a swing. */
  relax() {
    if (!this.waiting) return;
    this.pause = Infinity;
    this.t = Math.max(
      this.t,
      this.motion!.seconds - (this.motion!.fade?.[1] ?? 0.25),
    );
  }

  /** Walk or run towards a place, braking to stop there. Returns the distance left. */
  go(dt: number, x: number, z: number, top: number, grip = 14): number {
    const dx = x - this.at.x,
      dz = z - this.at.z;
    const d = Math.hypot(dx, dz);
    const v = Math.min(
      top,
      Math.sqrt(2 * grip * 0.45 * d),
      d / Math.max(dt, 1e-3),
    );
    this.push(
      dt,
      d > 1e-4 ? (dx / d) * v : 0,
      d > 1e-4 ? (dz / d) * v : 0,
      grip,
    );
    return d;
  }
  /** Steer towards a wanted speed; feet can only push so hard. */
  push(dt: number, wx: number, wz: number, grip = 14) {
    const ax = wx - this.vx,
      az = wz - this.vz;
    const a = Math.hypot(ax, az),
      k = a > grip * dt ? (grip * dt) / a : 1;
    this.vx += ax * k;
    this.vz += az * k;
    const inv = 1 / Math.max(dt, 1e-3);
    // Lean into the push: forward and to the side, in body directions.
    const fx = -Math.sin(this.yaw),
      fz = -Math.cos(this.yaw);
    const f = (ax * k * fx + az * k * fz) * inv,
      s = (ax * k * -fz + az * k * fx) * inv;
    const e = Math.min(1, dt * 6);
    this.lean.f += (f - this.lean.f) * e;
    this.lean.s += (s - this.lean.s) * e;
    this.at.x += this.vx * dt;
    this.at.z += this.vz * dt;
  }
  /** Goes where somebody else (the walking player) already is. */
  follow(dt: number, x: number, z: number) {
    const inv = 1 / Math.max(dt, 1e-3);
    const wx = (x - this.at.x) * inv,
      wz = (z - this.at.z) * inv;
    if (Math.hypot(wx, wz) < 16) {
      this.push(0, wx, wz, 0);
      const e = Math.min(1, dt * 16);
      this.vx += (wx - this.vx) * e;
      this.vz += (wz - this.vz) * e;
    } else this.vx = this.vz = 0;
    this.at.x = x;
    this.at.z = z;
  }
  /** Turn towards a yaw at most `rate` rad/s. */
  face(dt: number, yaw: number, rate = 9) {
    const d = turnTo(this.yaw, yaw);
    this.yaw += clamp(d * Math.min(1, dt * 12), -rate * dt, rate * dt);
  }

  /** World place → this player's own space. */
  local(p: Vector3, out: Vector3): Vector3 {
    const x = p.x - this.at.x,
      z = p.z - this.at.z;
    const c = Math.cos(this.yaw),
      s = Math.sin(this.yaw);
    return out.set(c * x - s * z, p.y - this.at.y - this.hop, s * x + c * z);
  }
  world(p: Vector3, out: Vector3): Vector3 {
    const c = Math.cos(this.yaw),
      s = Math.sin(this.yaw);
    return out.set(
      this.at.x + c * p.x + s * p.z,
      this.at.y + this.hop + p.y,
      this.at.z - s * p.x + c * p.z,
    );
  }
  /** Where the held thing's point `along` metres from the grip is now. */
  tip(along: number, out: Vector3): Vector3 {
    tmp2
      .set(0, along, 0)
      .applyQuaternion(this.solver.propTurn)
      .add(this.solver.propAt);
    return this.world(tmp2, out);
  }
  palm(s: 0 | 1, out: Vector3): Vector3 {
    return this.world(this.solver.handAt(s, tmp2), out);
  }

  /** Body-space point where a motion meets the ball when nothing is corrected. */
  meetPoint(m: Motion, out: Vector3): Vector3 {
    const k = this.solver.scale;
    const { tracks: tr, contact: t, meet } = m;
    const row = (r: number[][] | undefined, d: Vector3) =>
      r
        ? out.set(sample(r, t, 1), sample(r, t, 2), sample(r, t, 3))
        : out.copy(d);
    if (meet?.with === 'footR')
      return row(tr.footR, this.base.feet[1])
        .multiplyScalar(k)
        .add(way.set(0, 0.09, -0.16));
    if (meet?.with === 'footL')
      return row(tr.footL, this.base.feet[0])
        .multiplyScalar(k)
        .add(way.set(0, 0.09, -0.16));
    if (meet?.with === 'handL')
      return row(tr.handL, this.base.hands[0]).multiplyScalar(k);
    row(tr.handR, this.base.hands[1]).multiplyScalar(k);
    if (meet?.with === 'hands') {
      const l = tr.handL;
      if (l)
        out
          .multiplyScalar(0.5)
          .add(
            way
              .set(sample(l, t, 1), sample(l, t, 2), sample(l, t, 3))
              .multiplyScalar(0.5 * k),
          );
      return out;
    }
    if (meet?.with === 'prop' && meet.along && tr.dir) {
      way
        .set(sample(tr.dir, t, 1), sample(tr.dir, t, 2), sample(tr.dir, t, 3))
        .normalize();
      out.addScaledVector(way, meet.along);
    }
    return out;
  }

  private toStance(e: number) {
    const b = this.base,
      s = this.stance;
    applyMotion(b, s.tracks, 0, e);
    b.hold += (((s.hold ?? this.hold > 0) ? 1 : 0) - b.hold) * e;
    if (!s.tracks.both) b.both *= 1 - e;
    if (!s.tracks.step) {
      b.step[0] *= 1 - e;
      b.step[1] *= 1 - e;
    }
    for (const i of [0, 1] as const) {
      if (!s.tracks.wrist) b.wrist[i] *= 1 - e;
      if (!s.tracks.twist) b.twist[i] *= 1 - e;
    }
    if (!s.tracks.reach) {
      b.reach[0] *= 1 - e;
      b.reach[1] *= 1 - e;
    }
    // The first four are the body itself; without a word they go upright.
    for (let i = 0; i < 4; i += 1)
      if (!s.tracks[VEC[i]![0]]) VEC[i]![1](b).multiplyScalar(1 - e);
  }

  /** Works out the pose of this frame. Call after moving. */
  update(dt: number) {
    const { steps, posture: p, stance } = this;
    const k = this.solver.scale;
    this.breath += dt;
    this.toStance(Math.min(1, dt * 9));
    copyPosture(p, this.base);
    const m = this.motion;
    let w = 0;
    if (m) {
      this.t = Math.min(this.t + dt * this.rate, Math.max(this.pause, this.t));
      // After the hit the arm swings out at its normal speed again.
      if (this.t > m.contact)
        this.rate += (1 - this.rate) * Math.min(1, dt * 14);
      const fin = m.fade ? m.fade[0] : 0.1,
        fout = m.fade ? m.fade[1] : 0.25;
      w =
        smooth(clamp(this.t / fin, 0, 1)) *
        smooth(clamp((m.seconds - this.t) / fout, 0, 1));
      // A motion that starts late (short warning) still blends in quickly.
      this.weight = Math.min(w, this.weight + dt / 0.07);
      w = this.weight;
      applyMotion(p, m.tracks, this.t, w);
      if (this.aiming && m.meet) {
        const near = Math.abs(this.t - m.contact);
        const g =
          smooth(clamp(1 - near / (this.t < m.contact ? 0.22 : 0.16), 0, 1)) *
          w;
        if (g > 0) {
          this.local(this.aim, tmp2);
          const x = tmp2.x,
            y = tmp2.y,
            z = tmp2.z;
          this.meetPoint(m, tmp);
          tmp
            .set(x - tmp.x, y - tmp.y, z - tmp.z)
            .clampLength(0, 0.55)
            .multiplyScalar(g / k);
          if (m.meet.with === 'footR') p.feet[1].add(tmp);
          else if (m.meet.with === 'footL') p.feet[0].add(tmp);
          else if (m.meet.with === 'handL') p.hands[0].add(tmp);
          else {
            p.hands[1].add(tmp);
            if (m.meet.with === 'hands' || p.both > 0.5) p.hands[0].add(tmp);
          }
        }
      }
      if (this.t >= m.seconds) {
        this.motion = undefined;
        this.weight = 0;
      }
    }
    steps.update(
      dt,
      this.at.x,
      this.at.z,
      this.yaw,
      this.vx,
      this.vz,
      stance.width,
      stance.stagger,
      stance.splay ?? 0.12,
    );
    this.footfall = this.hop > 0.02 ? 0 : steps.landed;
    // Body sways with the walk, leans into speed and breathes.
    const c = Math.cos(this.yaw),
      s = Math.sin(this.yaw);
    const fwd = -(this.vx * s + this.vz * c),
      side = this.vx * c - this.vz * s;
    const fade = 1 - 0.6 * w;
    p.hipTurn.x += clamp(fwd * 0.035 + this.lean.f * 0.012, -0.2, 0.32) * fade;
    p.hipTurn.z -= clamp(side * 0.018 + this.lean.s * 0.012, -0.2, 0.2) * fade;
    p.hipTurn.y -= steps.swing * 0.1 * fade;
    p.spine.y += steps.swing * (0.2 + 0.1 * steps.run) * fade;
    p.spine.x += Math.sin(this.breath * 1.7) * 0.008;
    p.hands[0].y += Math.sin(this.breath * 1.7) * 0.004;
    p.hands[1].y += Math.sin(this.breath * 1.7) * 0.004;
    p.hip.y += steps.bob;
    // Hips come down when the feet are far apart.
    const legs = this.solver.standing;
    let low = 0;
    for (const i of [0, 1] as const) {
      const f =
        p.step[i] > 0.5
          ? tmp.copy(p.feet[i]).multiplyScalar(k)
          : tmp.copy(steps.at[i]);
      const placed = p.step[i] > 0.5;
      const down = Math.max(0, placed ? p.toeDown[i] : steps.pitch[i]);
      const dx = f.x - (i ? 1 : -1) * this.solver.hipWidth - p.hip.x * k,
        dz = f.z - (1 - Math.cos(down)) * 0.15 * k - p.hip.z * k;
      const L = legs - this.solver.ankleHeight;
      const reach =
        Math.sqrt(Math.max(0.05, L * L - dx * dx - dz * dz)) +
        f.y +
        this.solver.ankleHeight +
        Math.sin(down) * 0.15 * k;
      low = Math.max(
        low,
        Math.min(legs - 0.01 - reach, placed ? 0.6 : 0.13 * k),
      );
    }
    // A jump or a dive leaves the ground: the legs trail instead.
    p.hip.y = Math.min(p.hip.y, -low / k);
    this.local(this.look, tmp);
    tmp.y -= this.solver.standing + 0.65 * k;
    this.lookIn.copy(tmp).normalize();
    this.lookNow.lerp(this.lookIn, Math.min(1, dt * 10)).normalize();
    this.solver.solve(p, steps, this.lookNow, steps.swing, steps.run);
    this.root.position.set(this.at.x, this.at.y + this.hop, this.at.z);
    this.root.rotation.y = this.yaw;
    this.gear.visible = this.here;
    for (let i = 0; i < this.held.length; i += 1) {
      const o = this.held[i]!;
      o.position.copy(this.solver.propAt);
      o.quaternion.copy(this.solver.propTurn);
    }
    for (let i = 0; i < this.worn.length; i += 1) {
      const w = this.worn[i]!;
      if (w.fits !== this.solver) fit(w, this.solver);
      const j = this.solver.joints.get(w.joint);
      if (!j) continue;
      w.o.position.copy(j.at);
      if (w.offset)
        w.o.position.add(
          tmp.copy(w.offset).multiplyScalar(k).applyQuaternion(j.q),
        );
      w.o.quaternion.copy(j.q).multiply(w.turn);
    }
    this.figure.tick?.(dt);
  }
}
