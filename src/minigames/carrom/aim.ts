import { BOARD } from './physics';
import type { Disc } from './physics';
import { STRIKER } from './rules';

// The guide line: where the striker would go, what it meets first and which
// way that coin leaves. One bounce off the frame is shown, no more: the rest
// is up to the player.

export interface AimLine {
  /** Corners of the striker's way, x and z. */
  points: [number, number][];
  /** The coin it meets, and that coin's way out. */
  coin?: { id: number; x: number; z: number; dx: number; dz: number };
}

export function aimLine(
  discs: readonly Disc[],
  x: number,
  z: number,
  dx: number,
  dz: number,
  bounces = 1,
): AimLine {
  const points: [number, number][] = [[x, z]];
  const limit = BOARD.half - BOARD.striker;
  for (let leg = 0; ; leg += 1) {
    let t = Infinity,
      wall: 'x' | 'z' | undefined,
      hit: Disc | undefined;
    if (dx) {
      t = (Math.sign(dx) * limit - x) / dx;
      wall = 'x';
    }
    if (dz) {
      const w = (Math.sign(dz) * limit - z) / dz;
      if (w < t) {
        t = w;
        wall = 'z';
      }
    }
    for (const d of discs) {
      if (d.out || d.id === STRIKER) continue;
      const ox = d.x - x,
        oz = d.z - z,
        along = ox * dx + oz * dz;
      if (along <= 0) continue;
      const near = d.r + BOARD.striker,
        off = ox * ox + oz * oz - along * along;
      if (off >= near * near) continue;
      const at = along - Math.sqrt(near * near - off);
      if (at < t) {
        t = Math.max(0, at);
        hit = d;
      }
    }
    x += dx * t;
    z += dz * t;
    points.push([x, z]);
    if (hit) {
      const l = Math.hypot(hit.x - x, hit.z - z) || 1;
      return {
        points,
        coin: {
          id: hit.id,
          x: hit.x,
          z: hit.z,
          dx: (hit.x - x) / l,
          dz: (hit.z - z) / l,
        },
      };
    }
    if (leg >= bounces) return { points };
    if (wall === 'x') dx = -dx;
    else dz = -dz;
  }
}
