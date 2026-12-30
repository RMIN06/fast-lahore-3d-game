import { Quaternion, Vector3 } from 'three';
import { smooth } from '../systems/bodies/spring';
import type { Clip, Skeleton59 } from './people-clips';

// The clips of sitting were made for someone in jeans: hands lie right on the
// thighs. A long kameez and heavy legs stand higher, and the hands would vanish
// under the cloth. Here a clip is changed once per body, so that both hands lie on
// top of what that body wears. Costs nothing per frame. Unit tested.

/** What is needed of one body: its joints at rest (59 x 3) and the surface of its clothes. */
export interface LapBody {
  joints: Float32Array;
  surface: ArrayLike<number>;
}

/** Half the thickness of a hand, less what cloth gives way under it (m). */
const HAND = 0.008;
/** Nobody needs more than this (m); more would be an arm in the air. */
const MOST = 0.12;
/** Hands further above the thigh than this are not lying there (m). */
const RESTING = 0.16;

/** Thighs count as a lap from here on, and wholly there (their upper side, 1 is level). */
const LEVEL = [0.35, 0.75] as const;
/** While sitting down and getting up a hand comes up so many pictures ahead. */
const AHEAD = 4;

const at = (list: ArrayLike<number>, i: number) =>
  new Vector3(list[i * 3], list[i * 3 + 1], list[i * 3 + 2]);
const X = new Vector3(1, 0, 0);

/** How far the clothes stand out in front of the right thigh at each tenth from knee to hip (m). */
function cover({ joints, surface }: LapBody, knee: number, hip: number) {
  const from = at(joints, knee),
    to = at(joints, hip);
  return Array.from({ length: 11 }, (_, k) => {
    const p = from.clone().lerp(to, k / 10);
    let out = 0;
    for (let i = 0; i < surface.length; i += 3)
      if (
        Math.abs(surface[i]! - p.x) < 0.07 &&
        Math.abs(surface[i + 1]! - p.y) < 0.04
      )
        out = Math.max(out, p.z - surface[i + 2]!);
    return out;
  });
}

/** Up in good time and without a corner: the highest nearby, then the mean. */
function eased(list: Float32Array): Float32Array {
  const near = (from: Float32Array, f: number) =>
    from.subarray(Math.max(f - AHEAD, 0), f + AHEAD + 1);
  const high = list.map((_, f) => Math.max(...near(list, f)));
  return high.map((_, f) => {
    const part = near(high, f);
    return part.reduce((a, b) => a + b, 0) / part.length;
  });
}

/** The same clip with hands that lie on the lap of this body, or the clip itself if they do already. */
export function onLap(clip: Clip, skeleton: Skeleton59, body: LapBody): Clip {
  const { names, parents } = skeleton;
  const n = names.length;
  const id = (name: string) => names.indexOf(name);
  const thick = cover(body, id('calf_r'), id('thigh_r'));
  const rotations = clip.rotations.slice();
  const turns = names.map(() => new Quaternion());
  const points = names.map(() => new Vector3());
  let changed = false;
  const local = (f: number, b: number) =>
    new Quaternion().fromArray(rotations, (f * n + b) * 4);
  const pose = (f: number) => {
    for (let b = 0; b < n; b += 1) {
      const p = parents[b]!;
      if (p < 0) continue;
      const step = at(body.joints, b).sub(at(body.joints, p));
      turns[b]!.copy(turns[p]!).multiply(local(f, b));
      points[b]!.copy(points[p]!).add(step.applyQuaternion(turns[p]!));
    }
  };
  const armOf = (side: string) =>
    [
      `upperarm_${side}`,
      `lowerarm_${side}`,
      `hand_${side}`,
      `thigh_${side}`,
      `calf_${side}`,
      `middle_02_${side}`,
    ].map(id) as [number, number, number, number, number, number];
  const arms = [armOf('l'), armOf('r')];
  const lifts = arms.map(() => new Float32Array(clip.frames));
  const upOf = (hip: number, knee: number) => {
    const along = points[hip]!.clone().sub(points[knee]!);
    const up = X.clone().cross(along).normalize();
    return up.y < 0 ? up.negate() : up;
  };
  for (let f = 0; f < clip.frames; f += 1) {
    pose(f);
    arms.forEach(([, , hand, hip, knee, tip], i) => {
      const a = points[knee]!,
        along = points[hip]!.clone().sub(a);
      const up = upOf(hip, knee);
      let lift = 0,
        lowest = RESTING;
      for (const joint of [hand, tip]) {
        const p = points[joint]!.clone().sub(a);
        const share = p.dot(along) / along.lengthSq();
        const high = p.dot(up);
        if (share < 0 || share > 1 || high > RESTING) continue;
        lowest = Math.min(lowest, high);
        lift = Math.max(lift, thick[Math.round(share * 10)]! + HAND - high);
      }
      if (!clip.loop) lift *= smooth((up.y - LEVEL[0]) / (LEVEL[1] - LEVEL[0]));
      // In the deep bow of getting up the clip has the hands far down between the thighs.
      const most = clip.loop ? MOST : Math.max(MOST, RESTING - lowest);
      lifts[i]![f] = Math.min(lift, most);
    });
  }
  if (!clip.loop) for (const list of lifts) list.set(eased(list));
  for (let f = 0; f < clip.frames; f += 1) {
    pose(f);
    for (const [i, [arm, fore, hand, hip, knee]] of arms.entries()) {
      const up = upOf(hip, knee);
      const lift = lifts[i]![f]!;
      if (lift < 0.005) continue;
      changed = true;
      // The elbow bends and the shoulder gives way until the wrist is that much higher.
      const goal = points[hand]!.clone().addScaledVector(up, lift);
      const shoulder = points[arm]!;
      const l1 = points[fore]!.distanceTo(shoulder),
        l2 = points[hand]!.distanceTo(points[fore]!);
      const reach = goal.clone().sub(shoulder);
      const d = Math.min(reach.length(), (l1 + l2) * 0.999);
      reach.normalize();
      const share = (l1 * l1 - l2 * l2 + d * d) / (2 * d);
      const pole = points[fore]!.clone().sub(shoulder);
      pole.addScaledVector(reach, -pole.dot(reach)).normalize();
      const elbow = shoulder
        .clone()
        .addScaledVector(reach, share)
        .addScaledVector(pole, Math.sqrt(Math.max(0, l1 * l1 - share * share)));
      const swing = (p: Vector3, q: Vector3) =>
        new Quaternion().setFromUnitVectors(p.normalize(), q.normalize());
      const armTurn = swing(
        points[fore]!.clone().sub(shoulder),
        elbow.clone().sub(shoulder),
      ).multiply(turns[arm]!);
      const foreTurn = swing(
        points[hand]!.clone().sub(points[fore]!),
        goal.clone().sub(elbow),
      ).multiply(turns[fore]!);
      const set = (b: number, q: Quaternion) =>
        q.normalize().toArray(rotations, (f * n + b) * 4);
      set(arm, turns[parents[arm]!]!.clone().invert().multiply(armTurn));
      set(fore, armTurn.clone().invert().multiply(foreTurn));
      set(hand, foreTurn.clone().invert().multiply(turns[hand]!));
    }
  }
  return changed ? { ...clip, rotations } : clip;
}
