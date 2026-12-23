import type { NavMeshQuery } from 'recast-navigation';
import type { Vec3 } from '../types';

// Ways over the campus on the walking map: around walls, plants and water.

const xyz = ([x, y, z]: readonly number[]) => ({ x: x!, y: y!, z: z! });
/** The same limits as people use (src/systems/npc-sim.ts). */
const NEAR = { x: 2, y: 1.5, z: 2 },
  POLYS = 1024;

/** The nearest place where one can walk, or nothing within `reach` metres. */
export function ground(
  query: NavMeshQuery,
  at: readonly number[],
  reach = 8,
): Vec3 | undefined {
  const r = query.findClosestPoint(xyz(at), {
    halfExtents: { x: reach, y: 2, z: reach },
  });
  if (!r.success) return undefined;
  const { x, y, z } = r.point;
  return Math.hypot(x - at[0]!, z - at[2]!) <= reach ? [x, y, z] : undefined;
}

/** The way people walk from a to b, or nothing when there is none. */
export function walk(
  query: NavMeshQuery,
  from: Vec3,
  to: Vec3,
): Vec3[] | undefined {
  const r = query.computePath(xyz(from), xyz(to), {
    halfExtents: NEAR,
    maxPathPolys: POLYS,
    maxStraightPathPoints: POLYS,
  });
  const end = r.path.at(-1);
  if (!r.success || !end || Math.hypot(end.x - to[0], end.z - to[2]) > 1.5)
    return undefined;
  return r.path.map(({ x, y, z }): Vec3 => [x, y, z]);
}

/** A way through several places. */
export function walkVia(
  query: NavMeshQuery,
  stops: readonly Vec3[],
): Vec3[] | undefined {
  const out: Vec3[] = [];
  for (let i = 1; i < stops.length; i += 1) {
    const leg = walk(query, stops[i - 1]!, stops[i]!);
    if (!leg) return undefined;
    out.push(...(i > 1 ? leg.slice(1) : leg));
  }
  return out;
}

export const wayLength = (path: readonly Vec3[]): number => {
  let sum = 0;
  for (let i = 1; i < path.length; i += 1)
    sum += Math.hypot(
      path[i]![0] - path[i - 1]![0],
      path[i]![2] - path[i - 1]![2],
    );
  return sum;
};

/** The point `d` metres along the way, with the direction there as a yaw. */
export function pointAlong(
  path: readonly Vec3[],
  d: number,
): { at: Vec3; yaw: number } {
  let left = Math.max(0, d);
  for (let i = 1; i < path.length; i += 1) {
    const a = path[i - 1]!,
      b = path[i]!;
    const dx = b[0] - a[0],
      dz = b[2] - a[2],
      l = Math.hypot(dx, dz);
    if (left <= l || i === path.length - 1) {
      const t = l > 0 ? Math.min(1, left / l) : 0;
      return {
        at: [a[0] + dx * t, a[1] + (b[1] - a[1]) * t, a[2] + dz * t],
        yaw: Math.atan2(-dx, -dz),
      };
    }
    left -= l;
  }
  return { at: [...path[0]!], yaw: 0 };
}

/** Where somebody is on the way: metres from its start, and metres beside it. */
export function progressOn(
  path: readonly Vec3[],
  x: number,
  z: number,
): { along: number; aside: number } {
  let best = Infinity,
    along = 0,
    sum = 0;
  for (let i = 1; i < path.length; i += 1) {
    const a = path[i - 1]!,
      b = path[i]!;
    const dx = b[0] - a[0],
      dz = b[2] - a[2],
      l2 = dx * dx + dz * dz,
      l = Math.sqrt(l2);
    const t = l2
      ? Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[2]) * dz) / l2))
      : 0;
    const d = Math.hypot(a[0] + dx * t - x, a[2] + dz * t - z);
    if (d < best) {
      best = d;
      along = sum + t * l;
    }
    sum += l;
  }
  return { along, aside: best };
}

/** Angle to turn from where one looks to a target: 0 ahead, positive to the right. */
export function bearing(
  feet: readonly number[],
  yaw: number,
  target: readonly number[],
): number {
  const to = Math.atan2(target[0]! - feet[0]!, -(target[2]! - feet[2]!));
  const d = to + yaw;
  return Math.atan2(Math.sin(d), Math.cos(d));
}
