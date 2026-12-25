import type { NavMeshQuery } from 'recast-navigation';
import { outdoorBaseAt } from '../../../world/interiors';
import type { Vec3 } from '../../types';
import { ground } from '../routes';

/** A tree that keeps rain off: middle (x, z) and half its width (m). */
export type Crown = readonly [number, number, number];

/** 0 open sky .. 1 dry under the trees at (x, z); the rim of a crown drips. */
export function crownCover(
  crowns: readonly Crown[],
  x: number,
  z: number,
): number {
  let best = 0;
  for (const [cx, cz, half] of crowns) {
    const share = Math.hypot(x - cx, z - cz) / half;
    if (share < 1) best = Math.max(best, Math.min(1, (1 - share) / 0.3));
  }
  return best;
}

/** Dry places under the trees where one can stand, `apart` metres from each other. */
export function dryUnderTrees(
  query: NavMeshQuery,
  crowns: readonly Crown[],
  apart: number,
): Vec3[] {
  const out: Vec3[] = [];
  for (const [x, z, half] of crowns) {
    const at = ground(query, [x, 0, z], half * 0.6);
    if (!at) continue;
    const high = at[1] - outdoorBaseAt(at[0], at[2]);
    if (high > 0.5 || high < -0.3) continue;
    if (out.every((o) => Math.hypot(o[0] - at[0], o[2] - at[2]) >= apart))
      out.push(at);
  }
  return out;
}
