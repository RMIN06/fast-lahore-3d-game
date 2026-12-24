import { Crowd, NavMeshQuery } from 'recast-navigation';
import type { NavMesh } from 'recast-navigation';
import type { Campus } from '../types/campus';
import { interiorLayouts } from './interiors';
import { ACTIVE_CAP, ACTIVE_RADIUS, NpcSim } from '../systems/npc-sim';
import { entryGates } from '../systems/npc';
import type { Vec3 } from '../systems/npc';
import type { Counter } from '../systems/npc-sim';
import { PATH_AREA, preferPaths } from '../systems/navmesh';

/** Counters with queues: the cafe counter and the library desk (rooms from data). */
export function counters(
  campus: Campus,
): Partial<Record<'cafe' | 'library', Counter>> {
  const out: Partial<Record<'cafe' | 'library', Counter>> = {};
  for (const layout of interiorLayouts(campus))
    for (const floor of layout.floors)
      for (const room of floor.rooms) {
        const key =
          room.spaceId === 'F-G-CAFE'
            ? 'cafe'
            : room.spaceId === 'E-G-LIBRARY'
              ? 'library'
              : undefined;
        if (key)
          out[key] = {
            position: room.anchor,
            direction: [layout.frame.u[0], layout.frame.u[1]],
          };
      }
  return out;
}

/** NPC simulation on an imported campus navmesh. */
export function createNpcSim(
  navMesh: NavMesh,
  campus: Campus,
  { activeCap = ACTIVE_CAP, activeRadius = ACTIVE_RADIUS } = {},
) {
  // The default search limit (2048 nodes) misses about 30 of the 120 rooms.
  const query = new NavMeshQuery(navMesh, { maxNodes: 16384 });
  // +1 agent slot for the player obstacle.
  const crowd = new Crowd(navMesh, {
    maxAgents: activeCap + 1,
    maxAgentRadius: 0.6,
  });
  // Planned routes and the crowd's own routes both keep to the paths.
  preferPaths(query.defaultFilter);
  preferPaths(crowd.getFilter(0));
  const nearest = ([x, y, z]: Vec3) =>
    query.findNearestPoly(
      { x, y, z },
      { halfExtents: { x: 0.3, y: 0.6, z: 0.3 } },
    );
  const onPath = (poly: number) => navMesh.getPolyArea(poly).area === PATH_AREA;
  const start = nearest(entryGates(campus)[0]!.position);
  /** Paved, and so is the whole way there: a slab in a lawn is no picnic place. */
  const paved = (spot: Vec3) => {
    const near = nearest(spot);
    if (!near.success || !near.nearestRef || !onPath(near.nearestRef))
      return false;
    // Asked thousands of times for the plan of a day, about the same few slabs.
    const known = reached.get(near.nearestRef);
    if (known !== undefined) return known;
    const answer = pavedAllTheWay(near);
    reached.set(near.nearestRef, answer);
    return answer;
  };
  const reached = new Map<number, boolean>();
  const pavedAllTheWay = (near: ReturnType<typeof nearest>) => {
    const { success, polys } = query.findPath(
      start.nearestRef,
      near.nearestRef,
      start.nearestPoint,
      near.nearestPoint,
      { maxPathPolys: 1024 },
    );
    if (!success) return false;
    for (let i = 0; i < polys.size; i += 1)
      if (!onPath(polys.get(i))) return false;
    return true;
  };
  const sim = new NpcSim(
    query,
    crowd,
    { campus, layouts: interiorLayouts(campus), paved },
    counters(campus),
    { activeCap, activeRadius },
  );
  return { sim, query, crowd };
}

/** The way between two places for the player's guide, or undefined when cut off. */
export function wayBetween(
  query: NavMeshQuery,
  from: readonly [number, number, number],
  to: readonly [number, number, number],
): Vec3[] | undefined {
  const { success, path } = query.computePath(
    { x: from[0], y: from[1], z: from[2] },
    { x: to[0], y: to[1], z: to[2] },
    {
      halfExtents: { x: 2, y: 1.5, z: 2 },
      maxPathPolys: 1024,
      maxStraightPathPoints: 1024,
    },
  );
  const end = path?.at(-1);
  return success && end && Math.hypot(end.x - to[0], end.z - to[2]) <= 2.5
    ? path.map((p): Vec3 => [p.x, p.y, p.z])
    : undefined;
}
