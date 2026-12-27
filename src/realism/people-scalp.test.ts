import { beforeAll, expect, test } from 'vitest';
import { BufferAttribute, BufferGeometry } from 'three';
import { PEOPLE } from './people';
import type { PersonAsset, PersonId } from './people';
import { isWoman } from './people-covered';
import { installStandIns, openBodies, realClips } from './people-fixture';
import { markScalp, SCALP } from './people-scalp';

// The cap and the scarves: every woman is covered.
const COVERED = (id: PersonId): boolean => id === 'student_m3' || isWoman(id);
const bodies = new Map<PersonId, PersonAsset>();
beforeAll(async () => {
  const clips = realClips();
  installStandIns(clips);
  const open = await openBodies(clips);
  for (const id of Object.keys(PEOPLE) as PersonId[]) bodies.set(id, open(id));
}, 60_000);

const scalpOf = ({ geometry, ranges }: PersonAsset, level: number) => {
  const { start, count } = ranges[level]!;
  const mask = geometry.getAttribute('mask').array;
  const p = geometry.getAttribute('position').array;
  const seen = new Set<number>(
    Array.from(geometry.getIndex()!.array.slice(start, start + count)),
  );
  return [...seen]
    .filter((v) => mask[v * 4 + 1] === SCALP)
    .map((v) => [p[v * 3]!, p[v * 3 + 1]!, p[v * 3 + 2]!] as const);
};

test('the students have a scalp in the two bodies that are seen from near', () => {
  for (const [id, body] of bodies) {
    // A cap or a scarf leaves no loose hair that could show the skin.
    if (!id.startsWith('student') || COVERED(id)) continue;
    const top = Math.max(...scalpOf(body, 0).map((v) => v[1]));
    for (const level of [0, 1]) {
      const scalp = scalpOf(body, level);
      expect(scalp.length, `${id}, level ${level}`).toBeGreaterThan(15);
      // Only on the head: nothing of hands, neck or chest.
      for (const [x, y] of scalp) {
        expect(y, id).toBeGreaterThan(top - 0.27);
        expect(Math.abs(x), id).toBeLessThan(0.12);
      }
    }
  }
});

test('marking twice changes nothing more', () => {
  for (const { geometry } of bodies.values())
    expect(markScalp(geometry)).toBe(0);
});

test('skin without hair near it, like a beard or a hand, stays skin', () => {
  const g = new BufferGeometry();
  // hair, grown skin under it, grown skin far from it, plain skin under it
  g.setAttribute(
    'position',
    new BufferAttribute(
      new Float32Array([0, 1.7, 0, 0, 1.69, 0, 0, 1.5, -0.1, 0.01, 1.69, 0]),
      3,
    ),
  );
  g.setAttribute(
    'mask',
    new BufferAttribute(
      new Uint8Array([
        173, 0, 0, 0, 224, 255, 0, 0, 224, 255, 0, 0, 168, 255, 0, 0,
      ]),
      4,
    ),
  );
  expect(markScalp(g)).toBe(1);
  const m = g.getAttribute('mask').array;
  expect([m[5], m[9], m[13]]).toEqual([SCALP, 255, 255]);
});
