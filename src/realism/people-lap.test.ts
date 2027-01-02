import { beforeAll, expect, test } from 'vitest';
import { Vector3 } from 'three';
import { Mannequin } from '../dev/people/cloth';
import { PEOPLE } from './people';
import type { PersonAsset, PersonId } from './people';
import type { ClipSet } from './people-clips';
import { installStandIns, openBodies, realClips } from './people-fixture';

// On a chair the hands lie on top of the clothes, whatever somebody wears.

let clips: ClipSet;
let open: (id: PersonId) => PersonAsset;
beforeAll(async () => {
  clips = realClips();
  installStandIns(clips);
  open = await openBodies(clips);
});

const STUDENTS = (Object.keys(PEOPLE) as PersonId[]).filter((id) =>
  id.startsWith('student'),
);

test.each(STUDENTS)('%s keeps both hands above the lap', (id) => {
  const asset = open(id);
  const who = new Mannequin(id, asset, clips);
  const P = who.pose({ name: '', clip: 'SitIdle', at: 0 });
  const joint = (name: string) => {
    const out = new Vector3();
    expect(who.rig.joint(name, out)).toBe(true);
    return out;
  };
  const { names } = clips.skeleton;
  const bones = asset.geometry.getAttribute('skinIndex').array;
  const weights = asset.geometry.getAttribute('skinWeight').array;
  const legs = new Set(
    names.flatMap((n, i) => (/^(thigh|calf|pelvis)/.test(n) ? [i] : [])),
  );
  /** Followed mostly by the legs: trousers, kameez and skin of the lap. */
  const ofLap = (v: number) => {
    let share = 0;
    for (let k = 0; k < 4; k += 1)
      if (legs.has(bones[v * 4 + k]!)) share += weights[v * 4 + k]!;
    return share > 128;
  };
  const index = asset.geometry.getIndex()!.array;
  const { start, count } = asset.ranges[0]!;
  /** The highest cloth right above or below a joint; nothing if it is beside the thigh. */
  const topAt = (x: number, z: number) => {
    let top = -1;
    for (let i = start; i < start + count; i += 3) {
      const [a, b, c] = [0, 1, 2].map((k) => index[i + k]! * 3) as [
        number,
        number,
        number,
      ];
      if (!ofLap(a / 3) || !ofLap(b / 3) || !ofLap(c / 3)) continue;
      const side = (p: number, q: number) =>
        (P[p]! - x) * (P[q + 2]! - z) - (P[q]! - x) * (P[p + 2]! - z);
      const u = side(b, c),
        v = side(c, a),
        w = side(a, b);
      if (Math.min(u, v, w) < 0 && Math.max(u, v, w) > 0) continue;
      const sum = u + v + w;
      if (Math.abs(sum) < 1e-9) continue;
      top = Math.max(
        top,
        (u * P[a + 1]! + v * P[b + 1]! + w * P[c + 1]!) / sum,
      );
    }
    return top;
  };
  const near: number[] = [];
  for (const side of ['l', 'r'])
    for (const name of [`hand_${side}`, `middle_01_${side}`]) {
      const at = joint(name);
      const top = topAt(at.x, at.z);
      if (top < 0) continue;
      near.push(at.y - top);
      expect(at.y - top, `${name} above the cloth`).toBeGreaterThan(0);
    }
  // They lie on it and do not float; at the edge of a thigh there is less below.
  expect(near.length).toBeGreaterThan(1);
  // A wide skirt sinks in between the thighs.
  expect(Math.min(...near)).toBeLessThan(id === 'student_f5' ? 0.09 : 0.06);
  // The clip of everybody else is left alone.
  expect(clips.clips.SitIdle.rotations).not.toBe(
    asset.seated!.SitIdle.rotations,
  );
  who.rig.dispose();
});

test('the hands stay on top while somebody sits down and gets up', () => {
  const who = new Mannequin('student_m3', open('student_m3'), clips);
  const at = (name: string) => {
    const out = new Vector3();
    who.rig.joint(name, out);
    return out;
  };
  for (const clip of ['SitDown', 'StandUp'] as const)
    for (let t = 0; t <= 1; t += 0.05) {
      who.pose({ name: '', clip, at: t });
      const knee = at('calf_r');
      const thigh = at('thigh_r').sub(knee);
      const up = new Vector3(1, 0, 0).cross(thigh).normalize();
      if (up.y < 0) up.negate();
      // Only where the thighs are a lap; his kameez lies about 10 cm over the bone.
      if (up.y < 0.85) continue;
      const high = at('hand_r').sub(knee).dot(up);
      expect(high, `${clip} ${t.toFixed(2)}`).toBeGreaterThan(0.09);
    }
  who.rig.dispose();
});
