import type { InteriorLayout } from '../systems/interior';

/** A box on the ground plan of the campus in which no leaves are drawn. */
export interface LeafCut {
  origin: readonly [number, number];
  u: readonly [number, number];
  /** u0, u1, v0, v1 (m from the origin). */
  size: readonly [number, number, number, number];
  /** Leaves above this height stay: the crowns over the roof. */
  top: number;
}

/** Inside, the branches in the walls themselves show as well. */
const WALL = 0.35;

/**
 * Trees stand close to the blocks, and their branches reach through the walls. The
 * walls hide that, except for somebody in the rooms and for somebody who looks in
 * through an open door.
 */
export function leafCut(
  { frame, interior: r, floors }: InteriorLayout,
  inside: boolean,
): LeafCut {
  const w = inside ? WALL : 0;
  return {
    origin: frame.origin,
    u: frame.u,
    size: [r.u0 - w, r.u1 + w, r.v0 - w, r.v1 + w],
    top: floors.at(-1)!.top,
  };
}
