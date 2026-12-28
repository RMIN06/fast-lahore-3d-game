import type { NavMeshQuery } from 'recast-navigation';
import type { Campus } from '../../types/campus';
import { outdoorBaseAt } from '../../world/interiors';
import type { Vec3 } from '../types';
import { placeAt } from '../world/data';
import { ground, pointAlong, walk, walkVia, wayLength } from '../world/routes';
import { blockOf, outOf } from './block';
import type { CoverKind } from './covers';
import { bombData } from './data';
import type { Block } from './wreck/show';

// All places of the game, worked out from data/bombfblock.json and the campus.

export interface Hide {
  id: string;
  where: string;
  /** The box itself; `lift` is in it already. */
  at: Vec3;
  /** Ground under the box, and the direction from which one comes (yaw of its front). */
  foot: Vec3;
  yaw: number;
  /** Where one stands to take it. */
  stand: Vec3;
  /** Somewhere near: the arrow leads here and no farther. */
  area: Vec3;
  cover: CoverKind;
  lift: number;
}
export interface Corner {
  name: string;
  /** Where the box goes, and the direction (yaw) one looks while putting it down. */
  at: Vec3;
  yaw: number;
}
export interface Places {
  block: Block;
  start: Vec3;
  hides: Hide[];
  corners: Corner[];
  /** The guard's round, closed. */
  round: Vec3[];
  line: Vec3;
  /** Yaw from the line to the block. */
  toBlock: number;
  /** In front of the gate: where one stands when the siren begins. */
  gate: Vec3;
  /** Where one stands again when the dust has settled. */
  back: Vec3;
  /** Doors through which people come out, with their ways to the line. */
  outs: Vec3[];
  middle: Vec3;
  /** Trees or roofs around, for birds. */
  round4: Vec3[];
  cars: Vec3;
}

const onGround = (query: NavMeshQuery, at: Vec3, reach = 8): Vec3 =>
  ground(query, [at[0], outdoorBaseAt(at[0], at[2]), at[2]], reach) ?? [
    at[0],
    outdoorBaseAt(at[0], at[2]),
    at[2],
  ];

/** How far the arrow may lead beside the box (m). */
export const ASIDE = 6;

function hideOf(
  campus: Campus,
  query: NavMeshQuery,
  start: Vec3,
  h: (typeof bombData.hides)[number],
  n: number,
): Hide {
  const foot = onGround(query, placeAt(campus, h.at), 10),
    way = walk(query, start, foot) ?? [start, foot],
    // From a few steps before one looks at the front of the cover.
    from = pointAlong(way, wayLength(way) - 4).at;
  const dx = from[0] - foot[0],
    dz = from[2] - foot[2],
    d = Math.hypot(dx, dz) || 1,
    lift = h.lift ?? 0;
  const stand =
    ground(
      query,
      [foot[0] + (dx / d) * 1.2, foot[1], foot[2] + (dz / d) * 1.2],
      1,
    ) ?? foot;
  // Another side for every place, but the same one every time.
  let area = stand;
  for (let i = 0; i < 9; i += 1) {
    const a = n * 2.4 + i * 0.7,
      p = ground(
        query,
        [foot[0] + Math.sin(a) * 4.8, foot[1], foot[2] + Math.cos(a) * 4.8],
        1,
      );
    const there = p && walk(query, p, stand);
    if (!there || wayLength(there) > 9) continue;
    area = p;
    break;
  }
  return {
    id: h.id,
    where: h.where,
    at: [foot[0], foot[1] + lift, foot[2]],
    foot,
    yaw: Math.atan2(dx, dz),
    stand,
    area,
    cover: h.cover,
    lift,
  };
}

export function placesOf(
  campus: Campus,
  query: NavMeshQuery,
  hides = bombData.hides,
): Places {
  const block = blockOf(campus, bombData.block),
    [x0, x1, z0, z1] = block.plan.room;
  const spot = (x: number, z: number, reach = 6) =>
    onGround(query, outOf(block, x, 0, z), reach);
  const corners = bombData.corners.map(
    ({ name, end: [a, b], beside = bombData.beside }): Corner => {
      const sx = a ? 1 : -1,
        sz = b ? 1 : -1;
      const at = spot(
        (a ? x1 : x0) + sx * beside,
        (b ? z1 : z0) + sz * beside,
        9,
      );
      const inside = outOf(block, a ? x1 - 3 : x0 + 3, 0, b ? z1 - 3 : z0 + 3);
      return {
        name,
        at,
        yaw: Math.atan2(-(inside[0] - at[0]), -(inside[2] - at[2])),
      };
    },
  );
  // Round the block, through the middles of the sides as well.
  const w = bombData.guard.beside,
    stops = (
      [
        [x0 - w, z0 - w],
        [(x0 + x1) / 2, z0 - w - 3],
        [x1 + w, z0 - w],
        [x1 + w, (z0 + z1) / 2],
        [x1 + w, z1 + w],
        [(x0 + x1) / 2, z1 + w],
        [x0 - w, z1 + w],
        [x0 - w, (z0 + z1) / 2],
      ] as const
    ).map(([x, z]) => spot(x, z, 12));
  const round = walkVia(query, [...stops, stops[0]!]) ??
    // Some part of it is closed: he goes to and fro in front.
    walkVia(query, [stops[0]!, stops[1]!, stops[2]!, stops[1]!, stops[0]!]) ?? [
      stops[0]!,
      stops[1]!,
      stops[0]!,
    ];
  const line = onGround(query, placeAt(campus, bombData.line)),
    middle = outOf(block, (x0 + x1) / 2, 0, (z0 + z1) / 2);
  const doors = (
    campus.buildings.find((b) => b.id === bombData.block)?.entries ?? []
  ).flatMap(({ position: p }): Vec3[] =>
    p ? [[p[0], outdoorBaseAt(p[0], p[1]), p[1]]] : [],
  );
  const outs = doors.filter((d) => walk(query, d, line));
  const start = onGround(query, placeAt(campus, bombData.start));
  return {
    block,
    start,
    hides: hides.map((h, n) => hideOf(campus, query, start, h, n)),
    corners,
    round,
    line,
    toBlock: Math.atan2(-(middle[0] - line[0]), -(middle[2] - line[2])),
    gate: spot((x0 + x1) / 2 - 2, z0 - 17),
    back: spot((x0 + x1) / 2 - 1, z0 - 27),
    outs: outs.length ? outs : [spot((x0 + x1) / 2, z0 - 6)],
    middle,
    round4: (
      [
        [x0 - 12, z0 - 8],
        [x1 + 14, z0 - 6],
        [x1 + 16, z1],
        [x0 - 14, z1 + 6],
        [(x0 + x1) / 2, z1 + 16],
      ] as const
    ).map(([x, z]) => outOf(block, x, 0, z)),
    cars: placeAt(campus, bombData.cars),
  };
}
