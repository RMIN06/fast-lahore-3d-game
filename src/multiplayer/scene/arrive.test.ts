import { describe, expect, it } from 'vitest';
import campusJson from '../../../data/campus.json';
import type { Vec3 } from '../../minigames/types';
import { loadCampus } from '../../world/campus-loader';
import { stepAside } from './arrive';

const { campus } = loadCampus(campusJson, { mode: 'site-plan' });
/** Where a new game begins. */
const DOOR: Vec3 = [3.99, -0.43, 103.295];
/** The same place as another page hears it, rounded. */
const heard = (at: Vec3) => at.map((v) => Math.round(v * 100) / 100) as Vec3;
const far = (a: Vec3, b: Vec3) => Math.hypot(a[0] - b[0], a[2] - b[2]);

describe('coming in on the spot of a friend', () => {
  it.each([2, 5, 8])(
    '%i who arrive at the same moment end on places of their own',
    (n) => {
      // Each one sees the others still at the door when it steps aside.
      const ends = Array.from({ length: n }, (_, i) =>
        stepAside(
          campus,
          `p${i + 1}`,
          [DOOR[0] + i * 0.001, DOOR[1], DOOR[2] - i * 0.001],
          Array.from({ length: n - 1 }, () => heard(DOOR)),
        ),
      );
      ends.forEach((a, i) => {
        expect(a).toBeDefined();
        expect(far(a!, DOOR)).toBeGreaterThan(0.8);
        for (const b of ends.slice(i + 1))
          expect(far(a!, b!)).toBeGreaterThan(0.8);
      });
    },
  );
  it('a newcomer keeps clear of a friend who already stepped aside', () => {
    const first = stepAside(campus, 'p2', DOOR, [DOOR])!;
    // The tenth in this room has the place of the second.
    const later = stepAside(campus, 'p10', DOOR, [DOOR, first])!;
    expect(far(later, first)).toBeGreaterThan(0.8);
    expect(far(later, DOOR)).toBeGreaterThan(0.8);
  });
  it('whoever stands free stays', () => {
    const friend: Vec3 = [DOOR[0] + 0.9, DOOR[1], DOOR[2]];
    expect(stepAside(campus, 'p2', DOOR, [friend])).toBeUndefined();
    expect(stepAside(campus, 'p2', DOOR, [])).toBeUndefined();
  });
});
