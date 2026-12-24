import type { Campus, Vec2 } from '../types/campus';
import { toLocal, toWorld } from './interior';
import type { InteriorLayout, LinkCut, LinkLeg, Rect } from './interior';

// Passages between blocks (`links` in data/campus.json). The data only names the two
// corridors; where they meet follows from the layouts of both blocks. The block that has
// the link builds the passage, the other one only opens its wall.

/** Highest step between the two floors that people and the player take (m). */
const STEP = 0.16;
/** Two walls count as parallel when the gap between them differs by less than this (m). */
const SKEW = 0.1;

/** The end of a corridor nearest to a point: its two corners, world [x, z]. */
function corridorEnd(l: InteriorLayout, floorId: string, near: Vec2) {
  const floor = l.floors.find((f) => f.floorId === floorId),
    corridor = floor?.corridors?.[0];
  if (!floor || !corridor || floor.corridors!.length > 1)
    throw new Error(`${l.buildingId}: floor ${floorId} has no plain corridor`);
  const [u] = toLocal(l.frame, near);
  const side = u < (l.interior.u0 + l.interior.u1) / 2 ? 'u0' : 'u1';
  return {
    floor,
    corridor,
    side,
    corners: [corridor.v0, corridor.v1].map((v) =>
      toWorld(l.frame, l.interior[side], v),
    ) as [Vec2, Vec2],
  } as const;
}

const middleOf = (l: InteriorLayout) =>
  toWorld(
    l.frame,
    (l.interior.u0 + l.interior.u1) / 2,
    (l.interior.v0 + l.interior.v1) / 2,
  );

/**
 * What every passage cuts out of the two blocks it joins, by building id. `layouts` are
 * the blocks as they are without passages.
 *
 * @example
 * linkCuts(campus, plain).get('C'); // [{ id: 'c-d-1', side: 'v0', from: 39.7, to: 42.1, … }]
 */
export function linkCuts(
  campus: Campus,
  layouts: readonly InteriorLayout[],
): Map<string, LinkCut[]> {
  const out = new Map<string, LinkCut[]>();
  const put = (id: string, cut: LinkCut) =>
    out.set(id, [...(out.get(id) ?? []), cut]);
  for (const building of campus.buildings)
    for (const link of building.links ?? []) {
      const own = layouts.find((l) => l.buildingId === building.id),
        other = layouts.find((l) => l.buildingId === link.to);
      const floor = own?.floors.find((f) => f.floorId === link.floor);
      if (!own || !other || !floor)
        throw new Error(`${building.id}: passage ${link.id} leads nowhere`);
      const end = corridorEnd(other, link.toFloor, middleOf(own));
      const [p, q] = end.corners.map((c) => toLocal(own.frame, c)) as [
        [number, number],
        [number, number],
      ];
      // The outside wall of this block that the corridor of the other one runs into.
      const { interior } = own;
      const beyond = {
        u0: interior.u0 - Math.max(p[0], q[0]),
        u1: Math.min(p[0], q[0]) - interior.u1,
        v0: interior.v0 - Math.max(p[1], q[1]),
        v1: Math.min(p[1], q[1]) - interior.v1,
      };
      const side = (['u0', 'u1', 'v0', 'v1'] as const).reduce((a, b) =>
        beyond[b] > beyond[a] ? b : a,
      );
      const across = side.startsWith('u') ? 0 : 1,
        along = 1 - across;
      const from = Math.min(p[along]!, q[along]!),
        to = Math.max(p[along]!, q[along]!),
        rise = end.floor.base - floor.base;
      if (beyond[side] < 0 || Math.abs(p[across]! - q[across]!) > SKEW)
        throw new Error(
          `${building.id}: passage ${link.id} does not run straight into block ${link.to}`,
        );
      if (Math.abs(rise) > 2 * STEP)
        throw new Error(
          `${building.id}: passage ${link.id} would need stairs (${rise.toFixed(2)} m)`,
        );
      // One floor between the walls, half as high as the difference: a low step at each end.
      const at = (p[across]! + q[across]!) / 2,
        out = side.endsWith('0');
      const low = out ? at : interior[side],
        high = out ? interior[side] : at;
      const rect: Rect = across
        ? { u0: from, u1: to, v0: low, v1: high }
        : { u0: low, u1: high, v0: from, v1: to };
      const legs: LinkLeg[] = [{ rect, rise: rise / 2 }];
      put(building.id, {
        id: link.id,
        floorId: link.floor,
        leads: { buildingId: link.to, floorId: link.toFloor },
        words: link.signs[0],
        side,
        from,
        to,
        legs,
        mouth: { side, at },
        up: rise / 2,
      });
      put(link.to, {
        id: link.id,
        floorId: link.toFloor,
        leads: { buildingId: building.id, floorId: link.floor },
        words: link.signs[1],
        side: end.side,
        from: end.corridor.v0,
        to: end.corridor.v1,
      });
    }
  return out;
}
