import type { Campus } from '../../types/campus';
import { interiorLayouts } from '../../world/interiors';
import type { Vec3 } from '../types';
import type { Block } from './wreck/show';

/** What the demolition must know about a building, all of it from the plan of its rooms. */
export function blockOf(campus: Campus, id: string): Block {
  const layout = interiorLayouts(campus).find((l) => l.buildingId === id),
    building = campus.buildings.find((b) => b.id === id);
  if (!layout || !building?.footprint) throw new Error(`Unknown block ${id}`);
  const { u0, u1, v0, v1 } = layout.interior,
    up = layout.floors.filter((f) => f.level >= 0);
  return {
    id,
    footprint: building.footprint,
    frame: layout.frame,
    plan: {
      room: [u0, u1, v0, v1],
      levels: [...up.map((f) => f.base), up.at(-1)!.top],
      voids: layout.voids.map(
        ({ rect: r }) => [r.u0, r.u1, r.v0, r.v1] as const,
      ),
    },
  };
}
/** From the block's own coordinates to the campus. */
export const outOf = (
  { frame: { origin: o, u, v } }: Block,
  x: number,
  y: number,
  z: number,
): Vec3 => [o[0] + x * u[0] + z * v[0], y, o[1] + x * u[1] + z * v[1]];
/** And back. */
export const into = (
  { frame: { origin: o, u, v } }: Block,
  [x, y, z]: readonly [number, number, number],
): Vec3 => [
  (x - o[0]) * u[0] + (z - o[1]) * u[1],
  y,
  (x - o[0]) * v[0] + (z - o[1]) * v[1],
];
