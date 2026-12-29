import { beforeAll, describe, expect, test } from 'vitest';
import { Vector3 } from 'three';
import { Inspector, Mannequin, MOMENTS, VIEWS } from '../dev/people/cloth';
import { PEOPLE, PersonRig } from './people';
import type { PersonAsset, PersonId } from './people';
import type { ClipSet } from './people-clips';
import { CLOTH_AT, clothStep, Drape, MOST } from './people-cloth';
import { isWoman } from './people-covered';
import { installStandIns, openBodies, realClips } from './people-fixture';
import { headCloth, shoesOf } from './people-socks';

// Hems swing (people-cloth.ts), and nobody shows more than when they hang still.

let clips: ClipSet;
let open: (id: PersonId) => PersonAsset;
beforeAll(async () => {
  clips = realClips();
  installStandIns(clips);
  open = await openBodies(clips);
});
const IDS = Object.keys(PEOPLE) as PersonId[];
/** Both legs back, both to the front, one each way and aside. */
const WAYS = [
  [MOST, MOST, 0, 0],
  [-MOST, -MOST, 0, 0],
  [MOST, -MOST, 0.036, 0.02],
];

describe('which cloth moves', () => {
  test.each(IDS)(
    '%s: only below the waist, never skin, shoes or scarf',
    (id) => {
      const { geometry } = open(id);
      const at = geometry.getAttribute('position').array;
      const mask = geometry.getAttribute('mask').array;
      const wear = geometry.getAttribute('wear').array;
      const isShoe = shoesOf(geometry),
        isScarf = headCloth(geometry);
      let most = 0;
      for (let v = 0; v < at.length / 3; v += 1) {
        const much = wear[v * 4 + 2]!;
        most = Math.max(most, much);
        if (much)
          expect(
            at[v * 3 + 1]! < 1.04 &&
              mask[v * 4 + 1]! < 128 &&
              !isShoe(v) &&
              !isScarf(v),
          ).toBe(true);
      }
      // Every kameez of a woman hangs free; a uniform shirt does not.
      if (isWoman(id)) expect(most).toBeGreaterThan(200);
      if (id === 'guard') expect(most).toBe(0);
    },
  );
});

test('cloth only goes away from the body, and never further than its limit', () => {
  for (const numbers of [...WAYS, [0.2, -0.3, 0.2, 0.1]])
    for (let way = 0; way < 256; way += 5)
      for (const phase of [0, 2, 4]) {
        const far = clothStep([...numbers, phase], 255, way, 0.1, 0.6);
        expect(far).toBeGreaterThanOrEqual(0);
        expect(far).toBeLessThanOrEqual(MOST);
      }
  expect(clothStep([MOST, MOST, 0, 0, 0], 0, 60, 0, 0.5)).toBe(0);
});

test('a hem trails behind, swings on after a stop, comes to rest, and is still when told', () => {
  const cloth = new Drape();
  const out = new Float32Array(5);
  const go = (seconds: number, back: number, wanted = 1, dt = 1 / 60) => {
    let least = 9;
    for (let t = 0; t < seconds; t += dt) {
      cloth.update(dt, 0, 0, 0, back, 0, wanted);
      cloth.write(out, 0);
      least = Math.min(least, out[0]!);
      expect(Math.abs(out[0]!)).toBeLessThan(MOST);
    }
    return least;
  };
  go(2, 5);
  expect(out[0]).toBeGreaterThan(0.012);
  expect(go(1, 0)).toBeLessThan(-0.002);
  go(4, 0);
  expect(Math.abs(out[0]!)).toBeLessThan(0.001);
  go(2, 5);
  go(1.5, 5, 0);
  expect([...out.slice(0, 4)]).toEqual([0, 0, 0, 0]);
  // A slow computer, and somebody who was put elsewhere.
  go(3, 6, 1, 0.1);
  cloth.forget();
  cloth.update(1 / 60, 0.4, -0.4, 0, 0, 0, 1);
  cloth.write(out, 0);
  expect(Math.abs(out[0]!)).toBeLessThan(0.05);
});

test.each(IDS.filter((id) => isWoman(id) || /m3|m5|gardener|cafe/.test(id)))(
  '%s: nothing shows when the hems swing as far as they can',
  (id) => {
    const who = new Mannequin(id, open(id), clips);
    const { data } = (who.rig as unknown as { bones: { data: Float32Array } })
      .bones;
    const inspector = new Inspector(who, 0);
    const sides = VIEWS.filter((_, i) => i % 3 === 0);
    for (const name of ['Walk 0.25', 'Walk 0.625', 'Run 0.5', 'Sprint 0.875']) {
      const moment = MOMENTS.find((m) => m.name === name)!;
      data.fill(0, CLOTH_AT, CLOTH_AT + 5);
      const still = inspector.count(moment, sides);
      for (const way of WAYS) {
        data.set(way, CLOTH_AT);
        const swung = inspector.count(moment, sides);
        // Skin first: none at all. Trousers in the side slits: a sliver (cm²).
        expect(swung.bare - still.bare, `${name}, skin`).toBeLessThan(0.3);
        expect(swung.through - still.through, name).toBeLessThan(
          isWoman(id) ? 3 : 8,
        );
      }
    }
    who.rig.dispose();
  },
  150_000,
);

describe('no movement jumps', () => {
  /** Most that the speed of a joint changes from one picture to the next (m/s). */
  function jolt(
    id: PersonId,
    joints: string[],
    seconds: number,
    each: (rig: PersonRig, t: number) => void,
  ): number {
    const rig = new PersonRig(id, 0.4);
    rig.attach(open(id), clips);
    rig.level = 0;
    const was = joints.map(() => [new Vector3(), new Vector3()]);
    const now = new Vector3();
    let most = 0;
    for (let i = 0; i < seconds * 60; i += 1) {
      each(rig, i / 60);
      joints.forEach((name, k) => {
        const [a, b] = was[k] as [Vector3, Vector3];
        rig.joint(name, now);
        if (i > 30)
          most = Math.max(
            most,
            60 *
              Math.hypot(
                ...[0, 1, 2].map(
                  (c) =>
                    now.getComponent(c) -
                    2 * b.getComponent(c) +
                    a.getComponent(c),
                ),
              ),
          );
        a.copy(b);
        b.copy(now);
      });
    }
    rig.dispose();
    return most;
  }
  const down = (z: number, soft: number) =>
    -0.15 *
    Math.max(
      0,
      Math.min(
        12,
        soft ? (-z - 1.5) / 0.3 + 0.5 : Math.floor((-z - 1.5) / 0.3) + 1,
      ),
    );
  const stairs = (rig: PersonRig, t: number) => {
    rig.ground = (_x, z) => down(z, 0);
    const z = -Math.max(0, t - 0.5) * 1.3;
    const { position } = rig.group;
    const distance = Math.abs(z - position.z);
    position.set(0, down(z, 1), z);
    rig.move({ state: distance ? 'walk' : 'idle', distance, dt: 1 / 60 });
  };

  test.each(['student_f1', 'gardener', 'student_m1'] as PersonId[])(
    '%s down the stairs: knees stay in front, the body does not drop',
    (id) => {
      // Were 54 and 3.4.
      expect(jolt(id, ['calf_l', 'calf_r'], 4.5, stairs)).toBeLessThan(12);
      expect(jolt(id, ['pelvis', 'head'], 4.5, stairs)).toBeLessThan(2.1);
    },
  );

  test('the first step sets off from rest', () => {
    const walk = (rig: PersonRig, t: number) => {
      const distance = t < 0.8 ? 0 : 1.3 / 60;
      rig.group.position.z -= distance;
      rig.move({ state: distance ? 'walk' : 'idle', distance, dt: 1 / 60 });
    };
    // Was 8.3.
    expect(jolt('gardener', ['foot_l', 'foot_r'], 3, walk)).toBeLessThan(4);
  });
});
