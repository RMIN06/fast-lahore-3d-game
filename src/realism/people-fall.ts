import { knockAt, newMoment, planKnock } from '../systems/bodies/knock';
import type { Knock, KnockPlan } from '../systems/bodies/knock';
import { smooth } from '../systems/bodies/spring';
import { mixClip } from './people-clips';
import type { ClipSet, PoseBuffer, Skeleton59 } from './people-clips';

// What the body of somebody does who is thrown up a little: arms out in the air,
// then on the feet and deep into the knees, or rolled up and once over the
// shoulders, and up again. The way of it is src/systems/bodies/knock.ts; here are
// the limbs, made from the recorded landing. Nothing is allocated per picture.

/** Deepest moment of the recorded landing, as a share of its length. */
const DEEP = 0.24;
/** The landing is shown a little faster than recorded. */
const PACE = 1.18;
/** From what one did into the flight, and from the landing into standing (s). */
const IN = 0.1,
  OUT = 0.3;
/** Rolled up: more of a ball than somebody who lands (rad). */
const CURL: readonly (readonly [string, number])[] = [
  ['spine_01', -0.3],
  ['spine_03', -0.35],
  ['neck_01', -0.35],
  ['head', -0.3],
  ['thigh_l', 0.35],
  ['thigh_r', 0.75],
  ['calf_l', -0.5],
  ['calf_r', -0.55],
];
/** How thick the body is around a joint (m): what keeps it above the ground. */
const THICK: readonly (readonly [string, number])[] = [
  ['head', 0.05],
  ['neck_01', 0.09],
  ['spine_03', 0.13],
  ['spine_01', 0.12],
  ['pelvis', 0.13],
  ['calf_l', 0.06],
  ['calf_r', 0.06],
  ['foot_l', 0.07],
  ['foot_r', 0.07],
  ['ball_l', 0.01],
  ['ball_r', 0.01],
  ['hand_l', 0.03],
  ['hand_r', 0.03],
];
/** Their mean is the middle of the body. */
const MIDDLE = ['pelvis', 'spine_03', 'head', 'calf_l', 'calf_r'];

interface Ids {
  curl: Int8Array;
  thick: Int8Array;
  middle: Int8Array;
}
const known = new WeakMap<Skeleton59, Ids>();
function idsOf(skeleton: Skeleton59): Ids {
  let ids = known.get(skeleton);
  if (!ids) {
    const of = (names: readonly string[]) =>
      Int8Array.from(names, (n) => skeleton.names.indexOf(n));
    ids = {
      curl: of(CURL.map((c) => c[0])),
      thick: of(THICK.map((c) => c[0])),
      middle: of(MIDDLE),
    };
    known.set(skeleton, ids);
  }
  return ids;
}

export class Fall {
  private plan: KnockPlan | undefined;
  private t = 0;
  private readonly now = newMoment();
  /** Height over the lowest place the body could have; dies away on the ground. */
  private gap = 0;
  private dt = 0;

  begin(knock: Knock): KnockPlan {
    this.plan = planKnock(knock);
    this.t = this.gap = 0;
    return this.plan;
  }

  /** Seconds until he stands again. */
  get left(): number {
    return this.plan ? Math.max(this.plan.seconds - this.t, 0) : 0;
  }
  /** Not only a step aside: the whole body is taken. */
  get flies(): boolean {
    return this.left > 0 && this.plan!.kind !== 'stumble';
  }
  /** Time goes on; true in the picture in which it is over. */
  tick(dt: number): void {
    this.dt = dt;
    if (!this.plan) return;
    this.t += dt;
    if (this.t >= this.plan.seconds) this.plan = undefined;
  }

  /** Bend the pose, and turn the root (x, y, z, w; then its place, see `settle`). */
  step(
    out: PoseBuffer,
    { clips, skeleton }: ClipSet,
    yaw: number,
    root: Float32Array,
  ): void {
    const plan = this.plan!;
    const m = knockAt(plan, this.t, this.now);
    const { JumpAir, JumpLand } = clips;
    const deep = JumpLand.duration * DEEP;
    const into = smooth(this.t / IN);
    const over = 1 - smooth((OUT - this.left) / OUT);
    if (m.landed < 0) {
      mixClip(out, JumpAir, this.t, into);
      const k = plan.kind === 'roll' ? m.tuck : m.tuck * 0.5;
      if (k > 0) mixClip(out, JumpLand, deep, k);
    } else {
      const begin = plan.kind === 'roll' ? deep : 0;
      if (plan.kind === 'feet' && m.landed < 0.1) mixClip(out, JumpAir, 0, 1);
      mixClip(
        out,
        JumpLand,
        begin + m.landed * PACE,
        Math.min(over, plan.kind === 'feet' ? smooth(m.landed / 0.1) : 1),
      );
    }
    if (plan.kind === 'roll' && m.tuck > 0) {
      const { curl } = idsOf(skeleton);
      for (let i = 0; i < curl.length; i += 1)
        pitch(out.rotations, curl[i]! * 4, CURL[i]![1] * m.tuck);
    }
    // The way of the flight as the body sees it; forward is -z.
    const s = Math.sin(yaw),
      c = Math.cos(yaw);
    const dx = plan.dx * c - plan.dz * s,
      dz = plan.dx * s + plan.dz * c;
    const turn =
      (dz <= 0 ? Math.atan2(-dx, -dz) : Math.atan2(dx, dz)) * m.aligned;
    // Over the axis across the way, after the turn about the upright one.
    const a = Math.sin(m.angle / 2),
      ca = Math.cos(m.angle / 2);
    const ax = dz * a,
      az = -dx * a;
    const sy = Math.sin(turn / 2),
      cy = Math.cos(turn / 2);
    root[0] = ax * cy - az * sy;
    root[1] = ca * sy;
    root[2] = az * cy + ax * sy;
    root[3] = ca * cy;
    root[4] = root[5] = root[6] = 0;
  }

  /** The joints are turned about the feet: bring the body to its place over the ground. */
  settle(points: Float32Array, root: Float32Array, skeleton: Skeleton59): void {
    const m = this.now;
    const { thick, middle } = idsOf(skeleton);
    let x = 0,
      y = 0,
      z = 0;
    for (let i = 0; i < middle.length; i += 1) {
      const o = middle[i]! * 3;
      x += points[o]!;
      y += points[o + 1]!;
      z += points[o + 2]!;
    }
    x /= middle.length;
    y /= middle.length;
    z /= middle.length;
    // Where the middle was before the turn: it stays over that place.
    const qx = -root[0]!,
      qy = -root[1]!,
      qz = -root[2]!,
      qw = root[3]!;
    const tx = 2 * (qy * z - qz * y),
      ty = 2 * (qz * x - qx * z),
      tz = 2 * (qx * y - qy * x);
    const ox = x + qw * tx + qy * tz - qz * ty - x,
      oy = y + qw * ty + qz * tx - qx * tz,
      oz = z + qw * tz + qx * ty - qy * tx - z;
    let low = Infinity;
    for (let i = 0; i < thick.length; i += 1)
      low = Math.min(low, points[thick[i]! * 3 + 1]! - THICK[i]![1]);
    // On the ground the body lies on what is lowest; in the air it flies.
    const ground = Math.min(-low, 0.9);
    const flies = m.landed < 0 && this.t < this.plan!.air;
    let up: number;
    if (flies) {
      const high = m.free > 0 ? m.centre - 0.95 + oy - y : m.y;
      up = Math.max(high, ground);
      this.gap = up - ground;
    } else {
      this.gap *= Math.exp(-this.dt / 0.05);
      // Once the feet carry, the recorded landing knows its own height.
      const own = m.landed < 0 ? 1 : m.free;
      up = (ground + this.gap) * own + this.gap * (1 - own);
    }
    for (let i = 0; i < points.length; i += 3) {
      points[i]! += ox;
      points[i + 1]! += up;
      points[i + 2]! += oz;
    }
  }
}

/** A bone turned about the axis from side to side, before its own turn; negative is forward for the back. */
function pitch(r: Float32Array, i: number, by: number): void {
  const s = Math.sin(by / 2),
    c = Math.cos(by / 2);
  const x = r[i]!,
    y = r[i + 1]!,
    z = r[i + 2]!,
    w = r[i + 3]!;
  r[i] = c * x + s * w;
  r[i + 1] = c * y - s * z;
  r[i + 2] = c * z + s * y;
  r[i + 3] = c * w - s * x;
}
