import { beforeAll, describe, expect, test } from 'vitest';
import { Vector3 } from 'three';
import { SOCIAL_ACTS } from './acts/social';
import { PersonRig } from './people';
import { mixClip, parseMotions } from './people-clips';
import type { Clip, ClipSet, PoseBuffer } from './people-clips';
import { installStandIns, realClips, standIn } from './people-fixture';
import { beatAt, bowFor, leading, MOST_BOW, reachArm } from './people-meet';
import type { MeetSpec } from './people-meet';
import { readFileSync } from 'node:fs';

let clips: ClipSet;
let own: Record<string, Clip>;
beforeAll(() => {
  clips = realClips();
  installStandIns(clips);
  const file = readFileSync(
    new URL('../../public/world/people/acts-social.glb', import.meta.url),
  );
  own = parseMotions(new Uint8Array(file).buffer).clips;
});

interface Inside {
  pose: PoseBuffer;
  solve: () => void;
  points: Float32Array;
  turns: Float32Array;
  arms: Record<'l' | 'r', { bones: number[]; palm: Vector3 }>;
}
/** Two people who face each other, frozen at this second of an act. */
function pair(name: string, seconds: number, sizes: number[], apart: number) {
  const spec = SOCIAL_ACTS[`social.${name}`]!;
  const rigs = sizes.map((size, i) => {
    const rig = new PersonRig('student_m1', 0.4);
    rig.attach(standIn(clips, size), clips);
    rig.group.position.set(3, 1, 5 - i * apart);
    rig.group.rotation.y = i * Math.PI;
    return rig;
  });
  const inside = rigs as unknown as Inside[];
  rigs[0]!.partner = rigs[1];
  rigs[1]!.partner = rigs[0];
  for (const r of inside) {
    mixClip(r.pose, own[spec.clip]!, seconds, 1);
    r.solve();
  }
  // The second time round the shoulder of the other one is where it will be.
  rigs.forEach((r) => r.touch(spec.meet!, seconds));
  const palm = (i: number, side: 'l' | 'r') => {
    const { arms, points, turns } = inside[i]!;
    const [, , hand] = arms[side].bones;
    const [x, y, z, w] = turns.slice(hand! * 4);
    const out = arms[side].palm
      .clone()
      .applyQuaternion({ x, y, z, w } as never)
      .add(new Vector3().fromArray(points, hand! * 3));
    out.applyAxisAngle(new Vector3(0, 1, 0), i * Math.PI);
    return out.add(rigs[i]!.group.position);
  };
  return { rigs, palm };
}

describe('hands that meet', () => {
  const sizes = [
    [1, 1],
    [1.06, 0.93],
    [0.92, 1.05],
  ];
  test.each(['shake', 'shakeWarm', 'clap'])(
    '%s: palm in palm, for tall and short, near and far',
    (name) => {
      const [m] = SOCIAL_ACTS[`social.${name}`]!.meet!;
      for (const size of sizes)
        for (const apart of [0.8, 0.95, 1.15])
          for (const k of [0, 0.3, 0.7, 1]) {
            const at = m!.from + (m!.until - m!.from) * k;
            const { rigs, palm } = pair(name, at, size, apart);
            const gap = palm(0, 'r').distanceTo(palm(1, 'r'));
            expect(gap, `${size.join()} ${apart} m, ${at} s`).toBeLessThan(
              0.035,
            );
            rigs.forEach((r) => r.dispose());
          }
    },
  );

  test('the slap lands on the shoulder', () => {
    const m = SOCIAL_ACTS['social.slap']!.meet![0]!;
    for (const size of sizes) {
      const { rigs, palm } = pair('slap', m.beat!.from, size, 0.95);
      const shoulder = new Vector3();
      rigs[1]!.joint('upperarm_l', shoulder);
      expect(palm(0, 'r').distanceTo(shoulder), size.join()).toBeLessThan(0.12);
      rigs.forEach((r) => r.dispose());
    }
  });

  test('nothing jumps while a hand is led and let go', () => {
    const spec = SOCIAL_ACTS['social.shake']!;
    const last = new Vector3();
    const { duration } = own.Shake!;
    for (let t = 0; t < duration; t += 1 / 60) {
      const { rigs, palm } = pair('shake', t, [1.05, 0.95], 1.1);
      const now = palm(0, 'r');
      if (t > 0) expect(now.distanceTo(last), `${t} s`).toBeLessThan(0.06);
      last.copy(now);
      rigs.forEach((r) => r.dispose());
    }
    expect(spec.meet).toHaveLength(1);
  });
});

test('a hand rests on a bigger belly, not in it', () => {
  const spec = SOCIAL_ACTS['social.belly']!;
  const wrist = (belly: number) => {
    const rig = new PersonRig('student_m1', 0.4);
    rig.attach(standIn(clips), clips);
    const inner = rig as unknown as Inside & { belly: number };
    inner.belly = belly;
    mixClip(inner.pose, own[spec.clip]!, 2, 1);
    inner.solve();
    rig.touch(spec.meet!, 2);
    const at = new Vector3();
    rig.joint('hand_r', at);
    rig.dispose();
    return at;
  };
  expect(wrist(0).z - wrist(0.1).z).toBeCloseTo(0.1, 2);
  expect(wrist(0.1).y).toBeCloseTo(wrist(0).y, 2);
});

describe('the sums', () => {
  test('a knee never folds backwards, however far the foot is held back', () => {
    const turns = new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1]);
    const out = new Float32Array(8);
    const thigh = new Vector3();
    // From a straight leg to a bent one, under the hip and behind it.
    for (const bent of [0, 0.001, 0.02, 0.1, 0.25])
      for (const behind of [-0.3, 0, 0.1, 0.2, 0.3, 0.4]) {
        const leg = new Float32Array([0, 0.9, 0, 0, 0.5, -bent, 0, 0.08, 0.1]);
        reachArm(leg, turns, [0, 1, 2], 0, 0.09, behind, out, 0, 0.9985, 0.03);
        thigh
          .set(0, -0.4, -bent)
          .applyQuaternion({ x: out[0]!, y: out[1]!, z: out[2]!, w: out[3]! });
        // In front of the line from the hip to the foot.
        const line = (behind * -thigh.y) / 0.81;
        expect(thigh.z, `${bent} ${behind}`).toBeLessThan(line + 1e-4);
        expect(Math.abs(thigh.x)).toBeLessThan(1e-4);
      }
  });

  const m: MeetSpec = {
    hand: 'r',
    to: 'middle',
    from: 1,
    until: 2,
    beat: { hz: 2, by: 0.03, from: 1, until: 2 },
  };
  test('a hand is led in, held and let go', () => {
    expect(leading(m, 0.5)).toBe(0);
    expect(leading(m, 0.9)).toBeGreaterThan(0.2);
    expect(leading(m, 1.5)).toBe(1);
    expect(leading(m, 2.5)).toBe(0);
  });
  test('shaking begins and ends at rest; a pat never goes through the shoulder', () => {
    expect(beatAt(m, 1)).toBe(0);
    expect(beatAt(m, 2)).toBe(0);
    const all = Array.from({ length: 50 }, (_, i) => beatAt(m, 1 + i / 50));
    expect(Math.min(...all)).toBeLessThan(-0.02);
    expect(Math.max(...all)).toBeGreaterThan(0.02);
    const pat = { ...m, beat: { ...m.beat!, pat: true } };
    for (let t = 0.9; t < 2.1; t += 0.03)
      expect(beatAt(pat, t)).toBeGreaterThanOrEqual(0);
  });
  test('the taller one bends to the shorter one, never too far', () => {
    expect(bowFor(0, 0.4, 0)).toBe(0);
    expect(bowFor(0, 0.4, 0.15)).toBeGreaterThan(0.08);
    expect(bowFor(0, 0.4, -0.15)).toBe(0);
    expect(bowFor(1, 0.4, 0.3)).toBe(MOST_BOW);
  });
});
