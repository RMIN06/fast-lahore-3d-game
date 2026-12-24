import { Quaternion, Vector3 } from 'three';
import type { PoseBuffer } from './people-clips';

// Hands that stay on the table. A clip turns the joints of a body of 1.76 m; on
// somebody smaller the same turns end a few centimetres lower and nearer, inside
// the desk or beside the keys. For acts at a table the arms are bent again here so
// that the wrists come to where the clip has them, at the height of the real top.

/** Clips at a table are made for a top at this height (m). */
export const TABLE_TOP = 0.76;
/** An arm is never quite straight. */
const STRETCH = 0.998;

/** What the maths needs of a body: its joints in rest, and where its hips are in a pose. */
export interface Limbs {
  joints: Float32Array;
  hips: (clip: Float32Array, out: Vector3) => Vector3;
}

interface Arm {
  /** Upper arm, forearm, hand. */
  bones: readonly [number, number, number];
  /** Everything from the hips to the collar bone. */
  chain: readonly number[];
  /** Turn that brings slim people's arms closer (PersonRig.solve adds it later). */
  tuck: Quaternion;
}

const at = new Vector3();
const mine = new Vector3();
const goal = new Vector3();
const step = new Vector3();
const upper = new Vector3();
const lower = new Vector3();
const way = new Vector3();
const pole = new Vector3();
const elbow = new Vector3();
const turn = new Quaternion();
const extra = new Quaternion();
const turnUpper = new Quaternion();
const turnLower = new Quaternion();
const turnHand = new Quaternion();
const wanted = new Quaternion();
const local = new Quaternion();

function bone(body: Limbs, from: number, to: number, out: Vector3): Vector3 {
  const { joints: j } = body;
  return out.set(
    j[to * 3]! - j[from * 3]!,
    j[to * 3 + 1]! - j[from * 3 + 1]!,
    j[to * 3 + 2]! - j[from * 3 + 2]!,
  );
}

export class ArmReach {
  private readonly arms: Record<'l' | 'r', Arm>;

  constructor(
    names: readonly string[],
    parents: ArrayLike<number>,
    /** The body the clips were made on, and the one that is drawn. */
    private readonly made: Limbs,
    private readonly own: Limbs,
    /** Sine of half the angle of the tuck. */
    tuck: number,
  ) {
    const arm = (side: 'l' | 'r'): Arm => {
      const id = (n: string) => names.indexOf(`${n}_${side}`);
      const bones = [id('upperarm'), id('lowerarm'), id('hand')] as const;
      const chain: number[] = [];
      for (let i = parents[bones[0]]!; i > 0; i = parents[i]!) chain.unshift(i);
      const s = side === 'l' ? tuck : -tuck;
      return {
        bones,
        chain,
        tuck: new Quaternion(0, 0, s, Math.sqrt(1 - s * s)),
      };
    };
    this.arms = { l: arm('l'), r: arm('r') };
  }

  /**
   * Bend one arm of the pose, `amount` (0..1) of the way.
   * @param lift how much higher the real table is than TABLE_TOP (m)
   */
  apply(pose: PoseBuffer, side: 'l' | 'r', amount: number, lift: number): void {
    if (amount <= 0) return;
    const { bones, chain, tuck } = this.arms[side];
    const [a, b, c] = bones;
    const { rotations } = pose;
    const { made, own } = this;
    made.hips(pose.pelvis, goal);
    own.hips(pose.pelvis, mine);
    // Both bodies turn alike, only their bones differ in length.
    turn.fromArray(rotations, 0);
    let before = -1;
    for (let i = 0; i < chain.length; i += 1) {
      const k = chain[i]!;
      if (before >= 0) {
        goal.add(bone(made, before, k, step).applyQuaternion(turn));
        mine.add(bone(own, before, k, step).applyQuaternion(turn));
      }
      turn.multiply(local.fromArray(rotations, k * 4));
      before = k;
    }
    goal.add(bone(made, before, a, step).applyQuaternion(turn));
    mine.add(bone(own, before, a, step).applyQuaternion(turn));
    turnUpper.copy(turn).multiply(local.fromArray(rotations, a * 4));
    turnLower.copy(turnUpper).multiply(local.fromArray(rotations, b * 4));
    turnHand.copy(turnLower).multiply(local.fromArray(rotations, c * 4));
    // Where the clip has the wrist …
    goal.add(bone(made, a, b, step).applyQuaternion(turnUpper));
    goal.add(bone(made, b, c, step).applyQuaternion(turnLower));
    goal.y += lift;
    wanted.copy(turnHand);
    // … and where this body would have it.
    turnUpper.premultiply(tuck);
    turnLower.premultiply(tuck);
    turnHand.premultiply(tuck).slerp(wanted, amount);
    bone(own, a, b, upper).applyQuaternion(turnUpper);
    bone(own, b, c, lower).applyQuaternion(turnLower);
    at.copy(mine).add(upper).add(lower);
    goal.lerpVectors(at, goal, amount);
    // Shoulder, elbow, wrist: a triangle, with the elbow on the side where it was.
    const la = upper.length();
    const lb = lower.length();
    way.subVectors(goal, mine);
    const far = way.length();
    if (far < 0.05) return;
    way.divideScalar(far);
    const d = Math.min(far, (la + lb) * STRETCH);
    pole.copy(upper).addScaledVector(way, -upper.dot(way));
    if (pole.lengthSq() < 1e-8) return;
    pole.normalize();
    const x = (la * la - lb * lb + d * d) / (2 * d);
    elbow
      .copy(way)
      .multiplyScalar(x)
      .addScaledVector(pole, Math.sqrt(Math.max(la * la - x * x, 0)));
    step.copy(way).multiplyScalar(d).sub(elbow).normalize();
    extra.setFromUnitVectors(upper.normalize(), elbow.normalize());
    turnUpper.premultiply(extra);
    extra.setFromUnitVectors(lower.normalize(), step);
    turnLower.premultiply(extra);
    // Back to turns from the parent; the tuck comes on top again later.
    local.copy(turnLower).invert().multiply(turnHand).normalize();
    local.toArray(rotations, c * 4);
    local.copy(turnUpper).invert().multiply(turnLower).normalize();
    local.toArray(rotations, b * 4);
    extra.copy(tuck).invert().multiply(turnUpper);
    local.copy(turn).invert().multiply(extra).normalize();
    local.toArray(rotations, a * 4);
  }
}
