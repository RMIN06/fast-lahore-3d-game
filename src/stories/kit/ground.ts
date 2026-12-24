import { pointInPolygon } from '../../systems/campus-geometry';
import type { StaticCollider } from '../../systems/campus-geometry';
import { floorAt, insideInterior } from '../../systems/interior';
import { loadedCampus } from '../../world/campus';
import {
  campusPhysics,
  interiorLayouts,
  outdoorGroundAt,
} from '../../world/interiors';
import type { Vec3 } from '../../minigames/types';

// Where people and tables of a story can stand: free of walls, furniture and
// trees. Everything is read from the campus data, nothing is measured by hand.

type Box = Extract<StaticCollider, { kind: 'box' }>;
const CELL = 4;
const STEP = 0.35,
  HEAD = 1.6;

let grid: Map<string, Box[]> | undefined;
const cell = (x: number, z: number) =>
  `${Math.floor(x / CELL)}:${Math.floor(z / CELL)}`;

/** All solid boxes by the squares they touch; made once. */
function boxes(): Map<string, Box[]> {
  if (grid) return grid;
  grid = new Map();
  for (const c of campusPhysics(loadedCampus.campus).colliders) {
    if (c.kind !== 'box' || c.tiltZ) continue; // ramps are for walking on
    const cos = Math.abs(Math.cos(c.rotationY)),
      sin = Math.abs(Math.sin(c.rotationY));
    const [hx, , hz] = c.halfExtents;
    const w = hx * cos + hz * sin + 1,
      d = hx * sin + hz * cos + 1;
    for (
      let i = Math.floor((c.center[0] - w) / CELL);
      i <= Math.floor((c.center[0] + w) / CELL);
      i += 1
    )
      for (
        let k = Math.floor((c.center[2] - d) / CELL);
        k <= Math.floor((c.center[2] + d) / CELL);
        k += 1
      ) {
        const key = `${i}:${k}`;
        const list = grid.get(key);
        if (list) list.push(c);
        else grid.set(key, [c]);
      }
  }
  return grid;
}

/** Nobody of a story stands this near to a place of prayer (m). */
const RESPECT = 5;
/** Under the prayer tree and at the Masjid a story never takes place. */
export function isPrayerPlace(x: number, z: number, margin = RESPECT): boolean {
  return loadedCampus.campus.areas.some((a) => {
    if ((a.kind !== 'prayer' && a.kind !== 'masjid') || !a.polygon)
      return false;
    if (pointInPolygon([x, z], a.polygon)) return true;
    return a.polygon.some((p, i) => {
      const q = a.polygon![(i + 1) % a.polygon!.length]!;
      const dx = q[0] - p[0],
        dz = q[1] - p[1];
      const t = Math.min(
        1,
        Math.max(
          0,
          ((x - p[0]) * dx + (z - p[1]) * dz) / (dx * dx + dz * dz || 1),
        ),
      );
      return Math.hypot(p[0] + dx * t - x, p[1] + dz * t - z) < margin;
    });
  });
}

/** Nothing solid within `radius` of a point at walking height. */
export function isClear([x, y, z]: Vec3, radius = 0.3): boolean {
  for (const b of boxes().get(cell(x, z)) ?? []) {
    if (b.center[1] + b.halfExtents[1] < y + STEP) continue;
    if (b.center[1] - b.halfExtents[1] > y + HEAD) continue;
    const dx = x - b.center[0],
      dz = z - b.center[2];
    const c = Math.cos(b.rotationY),
      s = Math.sin(b.rotationY);
    if (
      Math.abs(dx * c - dz * s) < b.halfExtents[0] + radius &&
      Math.abs(dx * s + dz * c) < b.halfExtents[2] + radius
    )
      return false;
  }
  return true;
}

/** A straight way between two points, for somebody of this width. */
export function isOpenWay(a: Vec3, b: Vec3, radius = 0.25): boolean {
  const far = Math.hypot(b[0] - a[0], b[2] - a[2]);
  const n = Math.max(1, Math.ceil(far / 0.25));
  for (let i = 0; i <= n; i += 1) {
    const t = i / n;
    if (
      !isClear(
        [
          a[0] + (b[0] - a[0]) * t,
          a[1] + (b[1] - a[1]) * t,
          a[2] + (b[2] - a[2]) * t,
        ],
        radius,
      )
    )
      return false;
  }
  return true;
}

/** Floor or ground height under a point; `y` tells which floor. */
export function groundAt(x: number, z: number, y: number): number {
  const home = interiorLayouts(loadedCampus.campus).find((l) =>
    insideInterior(l, [x, z]),
  );
  return home ? floorAt(home, y + 0.3).base : outdoorGroundAt(x, z);
}

/**
 * The free point nearest to `at`, at least `from` metres away from it and with
 * an open way to it, keeping clear of the points in `avoid`.
 */
export function clearNear(
  at: Vec3,
  {
    from = 0,
    to = 4,
    radius = 0.35,
    avoid = [],
    apart = 0.9,
    facing,
    open = true,
  }: {
    from?: number;
    to?: number;
    radius?: number;
    avoid?: readonly Vec3[];
    apart?: number;
    /** Try this direction (yaw) first. */
    facing?: number;
    /** Whether a wall or table in between rules a point out. */
    open?: boolean;
  } = {},
): Vec3 | undefined {
  const TURNS = 16;
  for (let r = from; r <= to + 1e-6; r += 0.35)
    for (let k = 0; k < (r === 0 ? 1 : TURNS); k += 1) {
      const side = (k % 2 ? 1 : -1) * Math.ceil(k / 2);
      const a = (facing ?? 0) + (side * 2 * Math.PI) / TURNS;
      const x = at[0] - Math.sin(a) * r,
        z = at[2] - Math.cos(a) * r;
      const p: Vec3 = [x, groundAt(x, z, at[1]), z];
      if (Math.abs(p[1] - at[1]) > 0.5) continue;
      if (!isClear(p, radius) || isPrayerPlace(x, z, 2)) continue;
      if (avoid.some((q) => Math.hypot(q[0] - x, q[2] - z) < apart)) continue;
      if (open && r > 0.7 && !isOpenWay(at, p, 0.05)) continue;
      return p;
    }
  return undefined;
}

/** The nearest middle of a round open place of this radius, outdoors or in. */
export function openPlace(at: Vec3, radius: number, to = 24): Vec3 | undefined {
  const free = (x: number, z: number, y: number) => {
    if (isPrayerPlace(x, z, radius + RESPECT)) return false;
    for (let r = 0; r <= radius; r += 0.75) {
      const n = Math.max(1, Math.round((2 * Math.PI * r) / 0.75));
      for (let k = 0; k < n; k += 1) {
        const a = (k / n) * 2 * Math.PI;
        const px = x + Math.cos(a) * r,
          pz = z + Math.sin(a) * r;
        const h = groundAt(px, pz, y);
        if (Math.abs(h - y) > 0.12 || !isClear([px, h, pz], 0.4)) return false;
      }
    }
    return true;
  };
  for (let r = 0; r <= to; r += 1) {
    const n = Math.max(1, Math.round(2 * Math.PI * r));
    for (let k = 0; k < n; k += 1) {
      const a = (k / n) * 2 * Math.PI;
      const x = at[0] + Math.cos(a) * r,
        z = at[2] + Math.sin(a) * r;
      const y = groundAt(x, z, at[1]);
      if (Math.abs(y - at[1]) < 0.6 && free(x, z, y)) return [x, y, z];
    }
  }
  return undefined;
}
