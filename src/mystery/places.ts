import cafe from '../../data/details/cafe.json';
import courtyard from '../../data/details/courtyard.json';
import extras from '../../data/details/extras.json';
import north from '../../data/details/north.json';
import south from '../../data/details/south.json';
import { findCell } from '../realism/rooms-view';
import { campusFixtures, campusFurniture } from '../systems/fixtures';
import { insideInterior, roomAt, toLocal, toWorld } from '../systems/interior';
import type { InteriorLayout } from '../systems/interior';
import type { Campus, Vec2 } from '../types/campus';
import { interiorLayouts, outdoorGroundAt } from '../world/interiors';
import type { At } from './schema';

/**
 * Finds the spot that a reference in data/mystery/*.json means. The mystery
 * never has coordinates of its own: it points at a bench, shelf, lamp or room
 * that other data already describes, plus a small step to the side of it.
 *
 * @example
 * resolveAt(campus, { fixture: 'shelf:E-G-LIBRARY:14', out: 0.3, up: 1.2 });
 */
export interface Spot {
  position: [number, number, number];
  /** Yaw of the thing it hangs on; 0 faces -Z. */
  yaw: number;
  /** Height of the floor or ground below it. */
  floor: number;
  buildingId?: string;
  floorId?: string;
  spaceId?: string;
}

const PLANS: Record<string, unknown> = {
  north,
  courtyard,
  cafe,
  south,
  extras,
};
type Axes = { origin: Vec2; a: Vec2; b: Vec2 };
const axesOf = (plan: string, campusUnits: boolean): Axes => {
  if (plan === 'extras' || campusUnits)
    return { origin: [0, 0], a: [1, 0], b: [0, 1] };
  const frame = (PLANS[plan] as { frame: Record<string, number[]> }).frame;
  const u = (frame.u ?? frame.axis) as Vec2;
  return {
    origin: frame.origin as Vec2,
    a: u,
    b: (frame.v as Vec2 | undefined) ?? [-u[1], u[0]],
  };
};

/** Follows "benches.3.at" through a detail file. */
export function detail(plan: string, path: string): unknown {
  let value: unknown = PLANS[plan];
  for (const key of path.split('.'))
    value = (value as Record<string, unknown> | undefined)?.[key];
  if (value === undefined)
    throw new Error(`data/details/${plan}.json has no "${path}"`);
  return value;
}

/** The first two numbers of a place in a detail file, and if they are campus metres. */
function planPoint(plan: string, path: string): { p: Vec2; campus: boolean } {
  let value = detail(plan, path);
  let campus = false;
  if (value && typeof value === 'object' && !Array.isArray(value)) {
    const o = value as Record<string, unknown>;
    campus = 'campus' in o;
    value = o.at ?? o.uv ?? o.campus;
  }
  if (path.includes('.campus')) campus = true;
  const list = value as number[];
  if (typeof list?.[0] !== 'number' || typeof list[1] !== 'number')
    throw new Error(`data/details/${plan}.json "${path}" is not a place`);
  return { p: [list[0], list[1]], campus };
}

const homeOf = (layouts: readonly InteriorLayout[], p: Vec2) =>
  layouts.find((l) => insideInterior(l, p));

export function resolveAt(campus: Campus, at: At): Spot {
  const layouts = interiorLayouts(campus);
  const right = at.right ?? 0,
    out = at.out ?? 0,
    up = at.up ?? 0,
    turn = ((at.turn ?? 0) * Math.PI) / 180;
  const from = (
    base: readonly [number, number, number],
    yaw: number,
    indoor: { buildingId?: string; floorId?: string; spaceId?: string },
  ): Spot => {
    const x = base[0] + Math.cos(yaw) * right - Math.sin(yaw) * out,
      z = base[2] - Math.sin(yaw) * right - Math.cos(yaw) * out;
    const floor = indoor.buildingId ? base[1] : outdoorGroundAt(x, z);
    return {
      position: [x, floor + up, z],
      yaw: yaw + turn,
      floor,
      ...(indoor.buildingId ? { buildingId: indoor.buildingId } : {}),
      ...(indoor.floorId ? { floorId: indoor.floorId } : {}),
      ...(indoor.spaceId ? { spaceId: indoor.spaceId } : {}),
    };
  };
  if ('fixture' in at) {
    const f = campusFixtures(campus, layouts).find((x) => x.id === at.fixture);
    if (!f) throw new Error(`No fixture "${at.fixture}"`);
    return from(f.position, f.yaw, f);
  }
  if ('item' in at) {
    const [building, floor] = at.item.split('/');
    const f = campusFurniture(campus, layouts).filter(
      (i) =>
        i.model === at.model &&
        (floor
          ? i.buildingId === building && i.floorId === floor && !i.spaceId
          : i.spaceId === at.item),
    )[at.n ?? 0];
    if (!f) throw new Error(`No ${at.model} ${at.n ?? 0} in ${at.item}`);
    return from(f.position, f.yaw, f);
  }
  if ('room' in at) {
    const cell = findCell(layouts, at.room);
    if (!cell) throw new Error(`No room "${at.room}"`);
    const { rect } = cell.cell,
      { frame, buildingId } = cell.layout;
    const u = rect.u0 + (rect.u1 - rect.u0) * at.u + right,
      v = rect.v0 + (rect.v1 - rect.v0) * at.v + out;
    const [x, z] = toWorld(frame, u, v);
    const room = roomAt(cell.layout, [x, z], cell.floor.floorId);
    return {
      position: [x, cell.floor.base + up, z],
      yaw: Math.atan2(-frame.v[0], -frame.v[1]) + turn,
      floor: cell.floor.base,
      buildingId,
      floorId: cell.floor.floorId,
      ...(room ? { spaceId: room.spaceId } : {}),
    };
  }
  const { p, campus: metres } = planPoint(at.plan, at.path);
  const { origin, a, b } = axesOf(at.plan, metres);
  const s = p[0] + right,
    t = p[1] + out;
  const x = origin[0] + a[0] * s + b[0] * t,
    z = origin[1] + a[1] * s + b[1] * t;
  const inside = homeOf(layouts, [x, z]);
  if (inside)
    throw new Error(
      `${at.plan} "${at.path}" lies in block ${inside.buildingId} at ${toLocal(inside.frame, [x, z]).join(', ')}`,
    );
  const floor = outdoorGroundAt(x, z);
  return {
    position: [x, floor + up, z],
    yaw: Math.atan2(-b[0], -b[1]) + turn,
    floor,
  };
}
