import { Quaternion, Vector3 } from 'three';
import type { ClipSet, PoseBuffer } from './people-clips';
import { reachArm } from './people-meet';

// Down on the seat, whatever its height. The clips of sitting are made for one
// chair and one body; a small person would sink into a high chair and a tall one
// would hang over a low bench. Here the hips of a pose are moved until the
// trousers rest on the real seat. The feet stay where they are, soles on the
// floor, so the legs bend a little more or less; short legs on a high chair come
// up on the balls of the feet. Hands that lie in the lap go with it. Unit tested.

/** Chairs that nobody has measured are taken for this high (m), like those of the classrooms. */
export const SEAT = 0.46;
/** Trousers and seat give way this much (m). */
const PRESS = 0.01;
/**
 * In the clip SitIdle: the underside of the trousers under the hips, and the
 * soles, above the floor (m). Measured on the finished bodies (people-seat.test.ts).
 */
export const SITTING: Readonly<
  Record<string, readonly [under: number, sole: number] | undefined>
> = {
  student_m1: [0.458, 0.01],
  student_m2: [0.44, 0.004],
  student_m3: [0.486, 0.017],
  student_m4: [0.471, 0.02],
  student_m5: [0.457, 0.008],
  student_m6: [0.445, -0.006],
  student_f1: [0.421, 0.003],
  student_f2: [0.393, 0.001],
  student_f3: [0.43, 0.014],
  student_f4: [0.416, 0.002],
  student_f5: [0.433, 0.003],
  teacher: [0.445, -0.006],
  guard: [0.507, 0.013],
  cafe: [0.443, 0.004],
  gardener: [0.44, -0.014],
};

/** Raised by more than this one comes up on the balls of the feet (m), at most so far. */
const FLAT = 0.03,
  TIPTOE = 0.06;
/** Hands this near over the thigh lie on it; further up they are free (m). */
const LYING = 0.2,
  FREE = 0.28;

/** What is needed of one body, as in PersonRig. */
export interface SeatBody {
  /** Steps from joint to joint at rest (59 x 3). */
  offsets: Float32Array;
  legScale: number;
  hipDrop: readonly number[];
  /** Sine of half the angle the arms are brought closer to the body. */
  tuck: number;
}

const smooth = (x: number, a: number, b: number) => {
  const t = Math.min(Math.max((x - a) / (b - a), 0), 1);
  return t * t * (3 - 2 * t);
};

const from = new Vector3();
const step = new Vector3();
const along = new Vector3();
const up = new Vector3();
const goal = new Vector3();
const kept = new Vector3();
const turn = new Quaternion();
const before = new Quaternion();
const after = new Quaternion();
const swing = new Quaternion();
const local = new Quaternion();
const part = new Quaternion();
const X = new Vector3(1, 0, 0);
const NONE = new Quaternion();
/** The two turns that reachArm works out. */
const made = new Float32Array(8);

interface Limb {
  bones: readonly [number, number, number];
  /** Ball of the foot; for an arm the collar bone. */
  other: number;
  /** Turn that brings the arms of slim people closer. */
  tuck: Quaternion;
}

export class SeatFit {
  /** How far the hips of the last pose were moved (m, and in the measure of the clip). */
  moved = 0;
  movedInClip = 0;
  private readonly parents: Int8Array;
  private readonly points: Float32Array;
  private readonly turns: Float32Array;
  /** Hips, legs and arms, parents first. */
  private readonly order: readonly number[];
  private readonly legs: readonly Limb[];
  private readonly arms: readonly Limb[];
  private readonly tucked: ReadonlyMap<number, Quaternion>;
  /** Height of the hips in the clips: standing before a chair, and on it. */
  private readonly high: number;
  private readonly low: number;
  private readonly under: number;
  private readonly sole: number;

  constructor(
    person: string,
    { skeleton, clips }: ClipSet,
    private readonly body: SeatBody,
  ) {
    const { names, parents } = skeleton;
    const id = (name: string) => names.indexOf(name);
    [this.under, this.sole] = SITTING[person] ?? [
      clips.SitIdle.pelvis[1]! * body.legScale - 0.1,
      0,
    ];
    this.points = new Float32Array(names.length * 3);
    this.turns = new Float32Array(names.length * 4);
    this.high = clips.SitDown.pelvis[1]!;
    this.low = clips.SitIdle.pelvis[1]!;
    const limbs = (a: string, b: string, c: string, d: string) =>
      ['l', 'r'].map((side): Limb => {
        const s = side === 'l' ? body.tuck : -body.tuck;
        return {
          bones: [id(`${a}_${side}`), id(`${b}_${side}`), id(`${c}_${side}`)],
          other: id(`${d}_${side}`),
          tuck: new Quaternion(0, 0, s, Math.sqrt(1 - s * s)),
        };
      });
    this.legs = limbs('thigh', 'calf', 'foot', 'ball');
    this.arms = limbs('upperarm', 'lowerarm', 'hand', 'clavicle');
    this.tucked = new Map(this.arms.map((a) => [a.bones[0], a.tuck]));
    const needed = new Set<number>();
    for (const { bones, other } of [...this.legs, ...this.arms])
      for (const tip of [bones[2], other])
        for (let i = tip; i >= 0; i = parents[i]!) needed.add(i);
    this.order = [...needed].sort((a, b) => a - b);
    this.parents = parents;
  }

  /** How far this body has to be moved to sit on a seat this high (m). */
  shift(seat: number): number {
    return seat - PRESS - this.under;
  }

  /**
   * Changes the pose. `sits` (0..1): how much of it belongs to sitting.
   * `reachL`, `reachR`: how much each hand is held at a table anyway.
   */
  apply(
    pose: PoseBuffer,
    seat: number,
    sits: number,
    reachL: number,
    reachR: number,
  ): void {
    // On the way down and up as much as the hips are down.
    const down =
      sits *
      Math.min(
        Math.max((this.high - pose.pelvis[1]!) / (this.high - this.low), 0),
        1,
      );
    this.moved = this.shift(seat) * down;
    this.movedInClip = this.moved / this.body.legScale;
    if (down <= 0) return;
    this.solve(pose);
    pose.pelvis[1] = pose.pelvis[1]! + this.movedInClip;
    const heel = Math.min(Math.max(this.moved - FLAT * down, 0), TIPTOE);
    this.legs.forEach((leg, i) => {
      this.leg(pose, leg, heel, this.sole * down);
      this.lap(pose, this.arms[i]!, leg, 1 - (i ? reachR : reachL));
    });
  }

  /** Joints and turns of the pose as it is. */
  private solve({ rotations, pelvis }: PoseBuffer): void {
    const { points, turns, parents, body } = this;
    const [refDrop, refAnkle, drop, ankle] = body.hipDrop as [
      number,
      number,
      number,
      number,
    ];
    for (const i of this.order) {
      const p = parents[i]!;
      turn.fromArray(rotations, i * 4);
      if (p < 0) {
        points.fill(0, i * 3, i * 3 + 3);
      } else {
        before.fromArray(turns, p * 4);
        if (i === 1)
          step.set(
            pelvis[0]! * body.legScale,
            (pelvis[1]! - refDrop - refAnkle) * body.legScale + drop + ankle,
            pelvis[2]! * body.legScale,
          );
        else step.fromArray(body.offsets, i * 3);
        step.applyQuaternion(before).add(from.fromArray(points, p * 3));
        step.toArray(points, i * 3);
        turn.premultiply(before);
        const tuck = this.tucked.get(i);
        if (tuck) turn.premultiply(tuck);
      }
      turn.normalize().toArray(turns, i * 4);
    }
  }

  /** Writes a turn in the world back as a turn from the bone before. */
  private write(
    pose: PoseBuffer,
    bone: number,
    parent: Quaternion,
    world: Quaternion,
  ): void {
    local
      .copy(parent)
      .invert()
      .multiply(world)
      .normalize()
      .toArray(pose.rotations, bone * 4);
  }

  /** Hip up or down, foot on the floor: the knee finds its place between them. */
  private leg(pose: PoseBuffer, leg: Limb, heel: number, sole: number): void {
    const { points, turns, moved } = this;
    const [thigh, calf, foot] = leg.bones;
    // The heel comes up round the ball of the foot, which stays.
    goal.fromArray(points, foot * 3);
    kept.fromArray(points, leg.other * 3);
    step.subVectors(goal, kept);
    const long = Math.hypot(step.y, step.z);
    const tip =
      Math.asin(Math.min((step.y + heel) / long, 0.95)) -
      Math.asin(Math.min(step.y / long, 0.95));
    swing.setFromAxisAngle(X, -tip);
    goal.copy(kept).add(step.applyQuaternion(swing));
    goal.y -= sole;
    points[thigh * 3 + 1] = points[thigh * 3 + 1]! + moved;
    points[calf * 3 + 1] = points[calf * 3 + 1]! + moved;
    points[foot * 3 + 1] = points[foot * 3 + 1]! + moved;
    // The turn of the thigh is kept for the hands on it.
    part.fromArray(turns, thigh * 4);
    reachArm(points, turns, leg.bones, goal.x, goal.y, goal.z, made, 0);
    this.write(
      pose,
      thigh,
      before.fromArray(turns, this.parents[thigh]! * 4),
      turn.fromArray(made, 0),
    );
    this.write(pose, calf, turn, after.fromArray(made, 4));
    turn.fromArray(turns, foot * 4).premultiply(swing);
    this.write(pose, foot, after, turn);
    // The toes stay flat.
    this.write(pose, leg.other, turn, after.fromArray(turns, leg.other * 4));
  }

  /** A hand on the thigh stays on it. */
  private lap(pose: PoseBuffer, arm: Limb, leg: Limb, free: number): void {
    const { points, turns, moved } = this;
    const [upper, lower, hand] = arm.bones;
    const [thigh] = leg.bones;
    // The hip is where it is now, the arm still where it was.
    from.fromArray(points, thigh * 3);
    from.y -= moved;
    goal.fromArray(points, hand * 3);
    step.subVectors(goal, from);
    along.fromArray(points, leg.bones[1] * 3);
    along.y -= moved;
    along.sub(from);
    const share = step.dot(along) / along.lengthSq();
    up.crossVectors(along, X).normalize();
    if (up.y < 0) up.negate();
    const lies =
      free *
      (1 - smooth(step.dot(up), LYING, FREE)) *
      smooth(share, -0.1, 0.1) *
      (1 - smooth(share, 1.05, 1.3));
    if (lies <= 0.001) return;
    // How the thigh has turned, and as much of it as the hand lies on it.
    swing.fromArray(made, 0).multiply(before.copy(part).invert()).normalize();
    before.copy(NONE).slerp(swing, lies);
    step.applyQuaternion(before);
    from.y += moved;
    goal.copy(from).add(step);
    for (const b of arm.bones) points[b * 3 + 1] = points[b * 3 + 1]! + moved;
    after.fromArray(turns, hand * 4).premultiply(before);
    reachArm(points, turns, arm.bones, goal.x, goal.y, goal.z, made, 0);
    turn.fromArray(made, 0);
    // The rig brings the arm closer by itself: that part is left out here.
    before.copy(arm.tuck).multiply(part.fromArray(turns, arm.other * 4));
    this.write(pose, upper, before, turn);
    before.fromArray(made, 4);
    this.write(pose, lower, turn, before);
    this.write(pose, hand, before, after);
  }
}
