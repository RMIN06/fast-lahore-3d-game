import { expect, test } from 'vitest';
import { loadedCampus } from '../world/campus';
import { interiorLayouts } from '../world/interiors';
import { leafCut } from './leaves-out';
import type { LeafCut } from './leaves-out';

const layouts = interiorLayouts(loadedCampus.campus);
/** The same sum as in the shader. */
const isCut = (c: LeafCut, x: number, y: number, z: number) => {
  const dx = x - c.origin[0],
    dz = z - c.origin[1];
  const u = dx * c.u[0] + dz * c.u[1],
    v = dz * c.u[0] - dx * c.u[1];
  const [u0, u1, v0, v1] = c.size;
  return y < c.top && u > u0 && u < u1 && v > v0 && v < v1;
};

test.each(layouts.map((l) => [l.buildingId, l] as const))(
  'block %s: no leaves in the hall behind a door, all of them outside',
  (_id, l) => {
    const { u, v, origin } = l.frame;
    for (const door of l.doors) {
      const [x, z] = door.position;
      const q = door.vestibule;
      const mu = (q.u0 + q.u1) / 2,
        mv = (q.v0 + q.v1) / 2;
      // From the door through the middle of its passage.
      const px = origin[0] + u[0] * mu + v[0] * mv - x,
        pz = origin[1] + u[1] * mu + v[1] * mv - z;
      const n = Math.hypot(px, pz);
      const at = (m: number) => [x + (px / n) * m, z + (pz / n) * m] as const;
      const outside = leafCut(l, false);
      const [ix, iz] = at(2 * n + 1),
        [ox, oz] = at(-0.5);
      expect(isCut(outside, ix, l.ground + 2, iz)).toBe(true);
      expect(isCut(outside, ox, l.ground + 2, oz)).toBe(false);
      // The crown over the roof is seen from the garden.
      expect(isCut(outside, ix, l.floors.at(-1)!.top + 1, iz)).toBe(false);
    }
  },
);
