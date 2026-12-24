import { floorAt, insideInterior, inRect, toLocal } from './interior';
import type { InteriorLayout } from './interior';
import type { Vec3 } from './npc';

/** Floors further apart than this are different ones (m); steps between blocks are lower. */
const FLOOR = 2.2;
/** Beside a railed opening one still sees the floor below (m). */
const RAIL = 4;

/** In the hall with the stairs or beside an open atrium one sees more than one floor. */
function seesOtherFloors(l: InteriorLayout, [x, , z]: Vec3): boolean {
  const [u, v] = toLocal(l.frame, [x, z]);
  return (
    inRect(l.hall, u, v, 1) || l.voids.some((o) => inRect(o.rect, u, v, RAIL))
  );
}

/**
 * Is a person hidden from somebody inside a block by a ceiling or by the walls of another
 * block? Such people need not be drawn. `through` is the block at the other end of a passage
 * that can be seen. People outdoors always count as seen, and so does everybody for a viewer
 * outdoors.
 *
 * @example
 * outOfSight(layouts, { id: 'C', at: [0, 3.8, 120] }, undefined, [0, 0.2, 120]); // true: one floor down
 */
export function outOfSight(
  layouts: readonly InteriorLayout[],
  viewer: { id: string | undefined; at: Vec3 },
  through: string | undefined,
  person: Vec3,
): boolean {
  if (!viewer.id) return false;
  const block = layouts.find((l) => insideInterior(l, [person[0], person[2]]));
  if (!block) return false;
  const other = block.buildingId !== viewer.id;
  if (other && block.buildingId !== through) return true;
  const apart = (a: Vec3, b: Vec3) =>
    Math.abs(floorAt(block, a[1]).base - floorAt(block, b[1]).base) > FLOOR;
  if (!apart(viewer.at, person)) return false;
  return (
    other ||
    !(seesOtherFloors(block, viewer.at) || seesOtherFloors(block, person))
  );
}
