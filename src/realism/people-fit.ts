import { Quaternion, Vector3 } from 'three';
import type { Touches } from './acts/types';
import type { Clip, Skeleton59 } from './people-clips';

// Clips are made for one body. On a taller or shorter one the hand would miss
// the cup, the table or the mouth by some centimetres. Here the arms of a clip
// are bent anew for one body: near the table the hands are where the table is,
// near the mouth they are where this mouth is, anywhere else they stay as they
// were. Done once per body and act, then played like any other clip.

export interface FitBody {
  /** Joint positions of this body (59 x 3). */
  joints: Float32Array;
  /** As in PersonRig: leg length against the reference body, hip and ankle heights, arm tuck. */
  legScale: number;
  hipDrop: readonly number[];
  tuck: number;
}

/** Top of the cafe tables above the floor (m), as in art/acts_cafe.py. */
export const TABLE_TOP = 0.755;
/** Hands this much above the table are quite at the table, or on their way (m). */
const TABLE_NEAR = 0.09,
  TABLE_FAR = 0.26;
/** The same around the mouth. */
const MOUTH_NEAR = 0.17,
  MOUTH_FAR = 0.33;
/** Below the table and nearer than its edge hands lie in the lap (m). */
const UNDER = 0.66,
  EDGE = 0.2;
/** Out of the palm to the middle of a closed hand, as in people.ts (m). */
const GRIP_OUT = 0.03;

const smooth = (x: number, a: number, b: number) => {
  const t = Math.min(Math.max((x - a) / (b - a), 0), 1);
  return t * t * (3 - 2 * t);
};

/** From the wrist to the place where the hand closes, at rest. */
export function gripStep(
  names: readonly string[],
  joints: Float32Array,
  side: string,
) {
  const at = (name: string) =>
    new Vector3().fromArray(joints, names.indexOf(`${name}_${side}`) * 3);
  const along = at('middle_01').sub(at('hand'));
  const x = along.clone().normalize();
  const y = at('index_01').sub(at('pinky_01'));
  y.addScaledVector(x, -y.dot(x)).normalize();
  const out = new Vector3().crossVectors(x, y);
  return along
    .multiplyScalar(0.9)
    .addScaledVector(out, side === 'r' ? -GRIP_OUT : GRIP_OUT);
}

/** Joints and turns of one frame, as PersonRig.solve works them out. */
export class Figure {
  readonly points: Vector3[];
  readonly turns: Quaternion[];
  private readonly offsets: Vector3[];

  constructor(
    private readonly skeleton: Skeleton59,
    private readonly body: FitBody,
  ) {
    const { names, parents } = skeleton;
    const at = (i: number) => new Vector3().fromArray(body.joints, i * 3);
    this.offsets = names.map((_, i) =>
      parents[i]! < 0 ? at(i) : at(i).sub(at(parents[i]!)),
    );
    this.points = names.map(() => new Vector3());
    this.turns = names.map(() => new Quaternion());
    const lean = (angle: number) =>
      new Quaternion(0, 0, angle, Math.sqrt(1 - angle * angle));
    this.tucks = new Map([
      [names.indexOf('upperarm_l'), lean(body.tuck)],
      [names.indexOf('upperarm_r'), lean(-body.tuck)],
    ]);
  }
  readonly tucks: ReadonlyMap<number, Quaternion>;

  set(clip: Clip, frame: number): void {
    const { parents } = this.skeleton;
    const { legScale, hipDrop } = this.body;
    const [refDrop, refAnkle, drop, ankle] = hipDrop as [
      number,
      number,
      number,
      number,
    ];
    const n = parents.length;
    const step = new Vector3();
    for (let i = 0; i < n; i += 1) {
      const turn = this.turns[i]!.fromArray(
        clip.rotations,
        (frame * n + i) * 4,
      );
      const p = parents[i]!;
      if (p < 0) {
        this.points[i]!.set(0, 0, 0);
        continue;
      }
      if (i === 1)
        step
          .fromArray(clip.pelvis, frame * 3)
          .multiplyScalar(legScale)
          .setY(
            (clip.pelvis[frame * 3 + 1]! - refDrop - refAnkle) * legScale +
              drop +
              ankle,
          );
      else step.copy(this.offsets[i]!);
      this.points[i]!.copy(step)
        .applyQuaternion(this.turns[p]!)
        .add(this.points[p]!);
      turn.premultiply(this.turns[p]!);
      const tuck = this.tucks.get(i);
      if (tuck) turn.premultiply(tuck);
      turn.normalize();
    }
  }
}

/** `clip` for one body: its hands meet the table and the mouth like those of the reference body. */
export function fitClip(
  skeleton: Skeleton59,
  clip: Clip,
  body: FitBody,
  touches: Touches,
): Clip {
  const { names, joints } = skeleton;
  const bones = names.length;
  const id = (name: string) => names.indexOf(name);
  const height = (name: string) => joints[id(name) * 3 + 1]!;
  const drop = height('pelvis') - height('thigh_l');
  const ankle = height('foot_l');
  const model = new Figure(skeleton, {
    joints,
    legScale: 1,
    hipDrop: [drop, ankle, drop, ankle],
    tuck: 0,
  });
  const own = new Figure(skeleton, body);
  const mouth = id('jaw');
  const arms = ['l', 'r'].map((side) => ({
    collar: id(`clavicle_${side}`),
    upper: id(`upperarm_${side}`),
    lower: id(`lowerarm_${side}`),
    hand: id(`hand_${side}`),
    modelGrip: gripStep(names, joints, side),
    grip: gripStep(names, body.joints, side),
  }));
  const rotations = clip.rotations.slice();
  const want = new Vector3(),
    held = new Vector3(),
    to = new Vector3(),
    dir = new Vector3(),
    pole = new Vector3(),
    elbow = new Vector3(),
    was = new Vector3();
  const turn = new Quaternion(),
    swing = new Quaternion(),
    hand = new Quaternion();
  const write = (frame: number, bone: number, q: Quaternion) => {
    const at = (frame * bones + bone) * 4;
    // On the side of the frame before, so that a plain blend is safe.
    const from = at - bones * 4;
    let dot = 0;
    if (frame > 0)
      for (let k = 0; k < 4; k += 1)
        dot += rotations[from + k]! * q.toArray()[k]!;
    if (dot < 0) q.set(-q.x, -q.y, -q.z, -q.w);
    q.toArray(rotations, at);
  };

  for (let frame = 0; frame < clip.frames; frame += 1) {
    model.set(clip, frame);
    own.set(clip, frame);
    for (const arm of arms) {
      const { collar, upper, lower } = arm;
      const grip = arm.modelGrip
        .clone()
        .applyQuaternion(model.turns[arm.hand]!)
        .add(model.points[arm.hand]!);
      const face = model.points[mouth]!;
      const eats = 1 - smooth(grip.distanceTo(face), MOUTH_NEAR, MOUTH_FAR);
      let rests =
        touches === 'mouth'
          ? 0
          : (1 - smooth(grip.y - TABLE_TOP, TABLE_NEAR, TABLE_FAR)) *
            smooth(grip.y, UNDER, TABLE_TOP) *
            smooth(-grip.z, EDGE, EDGE + 0.1);
      rests = Math.min(rests, 1 - eats);
      const k = eats + rests;
      if (k <= 0) continue;

      // Where this body's hand is now, and where it should be.
      const loose = own.turns[arm.hand]!;
      held.copy(arm.grip).applyQuaternion(loose).add(own.points[arm.hand]!);
      want
        .copy(held)
        .multiplyScalar(1 - k)
        .addScaledVector(grip, k)
        .addScaledVector(own.points[mouth]!, eats)
        .addScaledVector(face, -eats);
      hand.copy(loose).slerp(model.turns[arm.hand]!, k);
      want.sub(to.copy(arm.grip).applyQuaternion(hand));

      // Bend the arm there, the elbow stays on its side.
      const shoulder = own.points[upper]!;
      const l1 = shoulder.distanceTo(own.points[lower]!);
      const l2 = own.points[lower]!.distanceTo(own.points[arm.hand]!);
      dir.copy(want).sub(shoulder);
      const d = Math.min(dir.length(), (l1 + l2) * 0.998);
      dir.normalize();
      pole.copy(own.points[lower]!).sub(shoulder);
      pole.addScaledVector(dir, -pole.dot(dir)).normalize();
      const along = (l1 * l1 - l2 * l2 + d * d) / (2 * d);
      elbow
        .copy(shoulder)
        .addScaledVector(dir, along)
        .addScaledVector(pole, Math.sqrt(Math.max(0, l1 * l1 - along * along)));
      want.copy(shoulder).addScaledVector(dir, d);

      was.copy(own.points[lower]!).sub(shoulder).normalize();
      to.copy(elbow).sub(shoulder).normalize();
      const upperTurn = swing
        .setFromUnitVectors(was, to)
        .multiply(own.turns[upper]!)
        .clone();
      was.copy(own.points[arm.hand]!).sub(own.points[lower]!).normalize();
      to.copy(want).sub(elbow).normalize();
      const lowerTurn = swing
        .setFromUnitVectors(was, to)
        .multiply(own.turns[lower]!)
        .clone();

      // Back to turns against the bone before; the rig tucks the arm in by itself.
      turn
        .copy(own.turns[collar]!)
        .invert()
        .multiply(own.tucks.get(upper)!.clone().invert())
        .multiply(upperTurn);
      write(frame, upper, turn);
      write(frame, lower, turn.copy(upperTurn).invert().multiply(lowerTurn));
      write(frame, arm.hand, turn.copy(lowerTurn).invert().multiply(hand));
    }
  }
  return { ...clip, rotations };
}
