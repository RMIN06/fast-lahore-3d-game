import { BOARD, POCKETS } from './physics';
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
  /** Which way the striker goes on after it has met the coin (unit length). */
  after?: [number, number];
}

/** What a disc pushed along a straight line would come to first. */
export interface Run {
  /** How far it gets (m). */
  length: number;
  /** It goes into this pocket. */
  pocket?: readonly [number, number];
}

/** Way of a coin from its place: to the frame, to another disc, or into a pocket. */
export function coinRun(
  discs: readonly Disc[],
  id: number,
  x: number,
  z: number,
  dx: number,
  dz: number,
): Run {
  const limit = BOARD.half - BOARD.coin;
  let length = Math.min(
    dx ? (Math.sign(dx) * limit - x) / dx : Infinity,
    dz ? (Math.sign(dz) * limit - z) / dz : Infinity,
  );
  for (const d of discs) {
    if (d.out || d.id === id || d.id === STRIKER) continue;
    const ox = d.x - x,
      oz = d.z - z,
      along = ox * dx + oz * dz;
    if (along <= 0) continue;
    const near = d.r + BOARD.coin,
      off = ox * ox + oz * oz - along * along;
    if (off < near * near)
      length = Math.min(length, along - Math.sqrt(near * near - off));
  }
  for (const pocket of POCKETS) {
    const ox = pocket[0] - x,
      oz = pocket[1] - z,
      along = ox * dx + oz * dz;
    // Well inside the mouth: a line that only shaves the edge is no promise.
    const off = Math.abs(ox * dz - oz * dx);
    if (along > 0 && off < BOARD.pocket * 0.6 && along < length + BOARD.pocket)
      return { length: along, pocket };
  }
  return { length: Math.max(0, length) };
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
      const l = Math.hypot(hit.x - x, hit.z - z) || 1,
        nx = (hit.x - x) / l,
        nz = (hit.z - z) / l;
      // Along the line between them the heavier striker keeps about half its
      // speed (masses 15 and 5.4, bounce 0.9); across it, all of it.
      const along = dx * nx + dz * nz,
        ax = dx - nx * along * 0.5,
        az = dz - nz * along * 0.5,
        left = Math.hypot(ax, az) || 1;
      return {
        points,
        coin: { id: hit.id, x: hit.x, z: hit.z, dx: nx, dz: nz },
        after: [ax / left, az / left],
      };
    }
    if (leg >= bounces) return { points };
    if (wall === 'x') dx = -dx;
    else dz = -dz;
  }
}
