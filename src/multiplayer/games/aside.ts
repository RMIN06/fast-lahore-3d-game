import type { Vec3 } from '../../minigames/types';
import type { Campus } from '../../types/campus';
import { standingSpot } from '../../world/standing-spot';

// Friends come to a game, and play it, on one and the same spot. Here is where
// each of them stands instead.

/** Nobody stands closer to a friend than this (m). */
const APART = 1.3;

/** The place of the player with this number round the first one; the same on every computer. */
export function placeRound(
  campus: Campus,
  first: Vec3,
  index: number,
  allowed: (at: Vec3) => boolean = () => true,
): Vec3 {
  const places: Vec3[] = [first];
  for (let ring = 1; ring <= 4 && places.length <= index; ring += 1)
    for (let i = 0; i < 8 && places.length <= index; i += 1) {
      const a = (i * Math.PI) / 4;
      const free = standingSpot(campus, [
        first[0] + Math.cos(a) * ring * APART,
        first[1],
        first[2] + Math.sin(a) * ring * APART,
      ]);
      if (
        free &&
        allowed(free) &&
        places.every(
          (p) => Math.hypot(p[0] - free[0], p[2] - free[2]) > APART - 0.1,
        )
      )
        places.push(free);
    }
  return places[index] ?? first;
}

/**
 * After a game that had put everybody on the same spot. The spot itself stays
 * empty: somebody may still play there.
 */
export const placeAside = (campus: Campus, spot: Vec3, index: number) =>
  placeRound(campus, spot, index + 1);
