import { Euler, Quaternion, Vector3 } from 'three';
import type { Walker } from '../../realism/run-fixture';

// Dev and tests only: reads the recorded gaits (clips.glb) once and writes them as
// a small table, so that athletes, who plant their feet by themselves, walk and run
// like everybody else (src/minigames/sports/gait-table.ts, checked by gait.test.ts).

/** Pictures of one cycle. */
export const PICTURES = 16;
const HZ = 480;
const BALL = 0.15;
export interface Gait {
  speed: number;
  /** Way of a whole cycle (m), share of it on the ground, and where the foot lands before the hips, as a share of the way. */
  stride: number;
  duty: number;
  lead: number;
  /** Half the distance between the feet (m). */
  width: number;
  /** On the ground, then in the air: height of the sole, toes down (rad), share of the way done. */
  stance: number[][];
  swing: number[][];
  /**
   * Whole cycle from the landing of the left foot: hips aside, up; hips lean, turn,
   * roll; chest on the hips lean, turn, roll; left hand from its shoulder (share of
   * the arm) to the right, up, back.
   */
  body: number[][];
}

const round = (x: number) => Math.round(x * 1000) / 1000 + 0;

export function bakeGait(w: Walker, speed: number): Gait {
  w.go(speed, 3, HZ);
  const stride = w.rig.motion!.stride();
  const n = Math.round((stride / speed) * HZ);
  const names = w.clips.skeleton.names;
  const rest = (j: string) =>
    new Vector3().fromArray(w.asset.joints, names.indexOf(j) * 3);
  const k = rest('pelvis').y / 0.947;
  const turns = (w.rig as unknown as { turns: Float32Array }).turns;
  const turn = (j: string) =>
    new Quaternion().fromArray(turns, names.indexOf(j) * 4);
  const angles = (q: Quaternion, side: number) => {
    const e = new Euler().setFromQuaternion(q, 'YXZ');
    return [-e.x, e.y * side, e.z * side];
  };
  const feet: { y: number; z: number; x: number; pitch: number }[][] = [[], []];
  const bodies: number[][][] = [[], []];
  for (let f = 0; f < n; f += 1) {
    (['l', 'r'] as const).forEach((s, i) => {
      // The right side is the left one in a mirror, half a cycle later.
      const side = i ? -1 : 1;
      const foot = w.joint(`foot_${s}`),
        q = turn(`foot_${s}`);
      const pitch = -new Euler().setFromQuaternion(q, 'YXZ').x;
      feet[i]!.push({
        x: foot.x * side,
        y:
          foot.y -
          rest(`foot_${s}`).y -
          Math.sin(Math.max(0, pitch)) * BALL * k,
        z: foot.z + (1 - Math.cos(pitch)) * BALL * k,
        pitch,
      });
      const hips = w.joint('pelvis').sub(rest('pelvis')).divideScalar(k);
      const chest = turn('spine_03');
      const arm = w
        .joint(`hand_${s}`)
        .sub(w.joint(`upperarm_${s}`))
        .applyQuaternion(chest.clone().invert());
      const long =
        rest(`upperarm_${s}`).distanceTo(rest(`lowerarm_${s}`)) +
        rest(`lowerarm_${s}`).distanceTo(rest(`hand_${s}`));
      arm.divideScalar(long);
      bodies[i]!.push([
        hips.x * side,
        hips.y,
        ...angles(turn('pelvis'), side),
        ...angles(turn('pelvis').invert().multiply(chest), side),
        arm.x * side,
        arm.y,
        arm.z,
      ]);
    });
    w.step(speed, stride / speed / n);
  }
  const at = <T>(list: T[], f: number) => list[((f % n) + n) % n]!;
  // Down: low, and going back under the body.
  const lands: number[] = [],
    lifts: number[] = [];
  for (const i of [0, 1]) {
    const down = feet[i]!.map((p, f) => {
      const back = (at(feet[i]!, f + 1).z - at(feet[i]!, f - 1).z) * (n / 2);
      return p.y < 0.02 && back > 0.5 * stride;
    });
    // The longest run of pictures on the ground.
    let best = 0;
    for (let f = 0; f < n; f += 1) {
      if (at(down, f - 1) || !down[f]) continue;
      let m = 0;
      while (m < n && at(down, f + m)) m += 1;
      if (m > best) {
        best = m;
        lands[i] = f;
        lifts[i] = f + m;
      }
    }
  }
  const mean = (get: (i: number) => number) => (get(0) + get(1)) / 2;
  const row = (from: number[], to: number[], u: number, way: boolean) => {
    const f = (i: number) =>
      at(feet[i]!, Math.round(from[i]! + (to[i]! - from[i]!) * u));
    const world = (i: number) => {
      const start = at(feet[i]!, from[i]!).z,
        end = at(feet[i]!, to[i]!).z;
      const time = ((to[i]! - from[i]!) / n) * stride;
      return (f(i).z - start - time * u) / Math.min(end - start - time, -1e-6);
    };
    return [
      Math.max(0, mean((i) => f(i).y) / k),
      mean((i) => f(i).pitch),
      way ? mean(world) : 0,
    ].map(round);
  };
  const steps = Array.from({ length: 9 }, (_, i) => i / 8);
  const again = lands.map((f) => f + n);
  return {
    speed,
    stride: round(stride / k),
    duty: round(mean((i) => (lifts[i]! - lands[i]!) / n)),
    lead: round(mean((i) => -at(feet[i]!, lands[i]!).z) / stride),
    width: round(
      mean((i) => -at(feet[i]!, Math.round((lands[i]! + lifts[i]!) / 2)).x) / k,
    ),
    stance: steps.map((u) => row(lands, lifts, u, false)),
    swing: steps.map((u) => row(lifts, again, u, true)),
    body: Array.from({ length: PICTURES }, (_, p) =>
      at(bodies[0]!, 0).map((_v, c) =>
        round(
          mean(
            (i) =>
              at(bodies[i]!, Math.round(lands[i]! + (p / PICTURES) * n))[c]!,
          ),
        ),
      ),
    ),
  };
}
