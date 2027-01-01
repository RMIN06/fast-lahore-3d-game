import drawn from '../../data/details/seats.json';
import type { Campus } from '../types/campus';
import { campusFurniture } from './fixtures';
import type { FurnitureItem, FurnitureKind, Vec3 } from './fixtures';
import type { InteriorLayout } from './interior';

// What is under somebody who sits: how high the seat is and which piece of
// furniture it belongs to. Bodies come down exactly to it (people-seat.ts) and
// nobody is shown on a chair that is not drawn.

/**
 * Height of the seat above the floor (m), where the hips rest, and how far out
 * from its middle one can sit (m along x). people-seat.test.ts measures both in
 * public/world/furniture.glb.
 */
export const SEATS: Partial<
  Record<FurnitureKind, readonly [top: number, half: number]>
> = {
  chair_shell: [0.46, 0.1],
  chair_tablet: [0.46, 0.1],
  chair_swivel: [0.499, 0.1],
  chair_office: [0.514, 0.1],
  chair_bent: [0.49, 0.1],
  chair_cafe: [0.438, 0.1],
  aud_seat: [0.494, 0.1],
  seat_class: [0.46, 0.1],
  sofa_two: [0.428, 0.55],
  sofa_one: [0.428, 0.15],
  sofa_cream: [0.428, 0.8],
  bench_steel: [0.428, 0.65],
  bench_wood: [0.46, 0.65],
  bench_park: [0.456, 0.6],
  stool_low: [0.466, 0.05],
  stool_lab: [0.5, 0.05],
};
/** Cushions give way (m). */
const SOFT = 0.02;
const CUSHIONS: ReadonlySet<FurnitureKind> = new Set([
  'sofa_two',
  'sofa_one',
  'sofa_cream',
]);
/** The stool drawn under people who sit anywhere in a room (m). */
export const STOOL = 0.45;

export interface Under {
  /** What the hips rest on, above `floor` (m). */
  height: number;
  floor: number;
  /** The piece of furniture; missing outdoors, where the seat is part of the ground models. */
  item?: FurnitureItem;
}

/** Chairs stand a little askew: this far from the plan they are still the same one (m). */
const NEAR = 0.2;
/** The walking mesh, which some positions come from, lies this much off the floor at most (m). */
const LEVEL = 0.3;

/**
 * Finds the seat at a place; asking again with the same position costs nothing.
 * @example const under = seatFinder(campus, layouts)(fixture.position)
 */
export function seatFinder(
  campus: Campus,
  layouts: InteriorLayout[],
): (position: Readonly<Vec3>) => Under | undefined {
  const known = new WeakMap<Readonly<Vec3>, { under: Under | undefined }>();
  let items: FurnitureItem[] | undefined;
  const search = ([x, y, z]: Readonly<Vec3>): Under | undefined => {
    items ??= campusFurniture(campus, layouts).filter((i) => SEATS[i.model]);
    let best: Under | undefined,
      least = Infinity;
    for (const item of items) {
      const [ix, iy, iz] = item.position;
      if (Math.abs(ix - x) > 1 || Math.abs(iz - z) > 1) continue;
      if (Math.abs(iy - y) > LEVEL) continue;
      const [top, half] = SEATS[item.model]!;
      const c = Math.cos(item.yaw),
        s = Math.sin(item.yaw),
        along = (x - ix) * c - (z - iz) * s,
        deep = (x - ix) * s + (z - iz) * c;
      const off = Math.hypot(Math.max(0, Math.abs(along) - half), deep);
      if (off > NEAR || off >= least) continue;
      least = off;
      const height = top - (CUSHIONS.has(item.model) ? SOFT : 0);
      best = { height, floor: iy, item };
    }
    if (best) return best;
    for (const spot of drawn.spots as {
      x: number;
      y: number;
      z: number;
      top?: number;
    }[])
      if (
        spot.top &&
        Math.hypot(spot.x - x, spot.z - z) < NEAR &&
        Math.abs(spot.y - y) < LEVEL
      )
        return { height: spot.top, floor: spot.y };
    return undefined;
  };
  return (position) => {
    let found = known.get(position);
    if (!found) known.set(position, (found = { under: search(position) }));
    return found.under;
  };
}
