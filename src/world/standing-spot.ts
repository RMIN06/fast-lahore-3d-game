import { pointInPolygon } from '../systems/campus-geometry';
import type { StaticCollider } from '../systems/campus-geometry';
import {
  floorAt,
  inRect,
  insideInterior,
  toLocal,
  toWorld,
} from '../systems/interior';
import type { Campus } from '../types/campus';
import { campusPhysics, interiorLayouts, outdoorGroundAt } from './interiors';

type Spot = [number, number, number];
type Box = Extract<StaticCollider, { kind: 'box' }>;

/** Slightly slimmer than the player, so standing against a wall is fine. */
const RADIUS = 0.22;
const STEP = 0.35;
const HEAD = 1.6;

const blocks = (b: Box, [x, y, z]: Spot) => {
  const dx = x - b.center[0],
    dz = z - b.center[2];
  const c = Math.cos(b.rotationY),
    s = Math.sin(b.rotationY),
    along = dx * c - dz * s,
    tilt = b.tiltZ ?? 0;
  // A rail beside stairs is as high as the step next to it.
  const middle = b.center[1] + along * Math.tan(tilt),
    half = b.halfExtents[1] / Math.cos(tilt);
  if (middle + half < y + STEP || middle - half > y + HEAD) return false;
  return (
    Math.abs(along) < b.halfExtents[0] * Math.cos(tilt) + RADIUS &&
    Math.abs(dx * s + dz * c) < b.halfExtents[2] + RADIUS
  );
};

/**
 * A saved position made safe for today's campus: on the floor or ground, not
 * inside a tree, wall or desk that was added since. Undefined when nothing
 * within three metres is free.
 */
export function standingSpot(campus: Campus, saved: Spot): Spot | undefined {
  const layouts = interiorLayouts(campus);
  const inside = (x: number, z: number) =>
    layouts.find((l) => insideInterior(l, [x, z]));
  const [x0, savedY, z0] = saved;
  const home = inside(x0, z0);
  // A floor may lie higher today than when the game was saved: the whole
  // F Block went up by a metre on 23 December.
  const raised = home?.floors.find(
    (f) => f.base > savedY + 0.05 && f.base < savedY + 1.2,
  );
  // The same for a step of the stairs.
  const [u, v] = home ? toLocal(home.frame, [x0, z0]) : [0, 0];
  const steps = (home?.ramps ?? [])
    .filter(({ rect }) => inRect(rect, u, v))
    .map(
      ({ rect, y0: a, y1: b }) =>
        a + ((u - rect.u0) / (rect.u1 - rect.u0)) * (b - a),
    )
    .filter((step) => step > savedY && step < savedY + 1.2);
  const y0 = Math.max(
    raised?.base ??
      (home && savedY > -0.3 && savedY < home.ground ? home.ground : savedY),
    ...steps,
  );
  // Stairs lie between two floors: only ever lift, never lower.
  const on = (x: number, z: number): Spot => [
    x,
    // Outdoors there is one ground, which may lie lower today (the garden of the CBD).
    home ? Math.max(y0, floorAt(home, y0).base) : outdoorGroundAt(x, z),
    z,
  ];
  // A room was here once, but its place is closed today: out into the corridor beside it.
  const floor = home && floorAt(home, y0),
    shut = floor?.shut?.find((r) => inRect(r, u, v)),
    way = shut && floor?.corridors?.find((c) => Math.abs(c.v0 - shut.v1) < 0.1);
  if (home && way) return on(...toWorld(home.frame, u, (way.v0 + way.v1) / 2));
  const first = on(x0, z0);
  const near = campusPhysics(campus).colliders.filter(
    (c): c is Box =>
      c.kind === 'box' &&
      // Stair ramps are for walking on, the rails beside them are not.
      (!c.tiltZ || c.id.includes(':rail:')) &&
      Math.hypot(c.center[0] - x0, c.center[2] - z0) <
        4 + Math.hypot(c.halfExtents[0], c.halfExtents[2]),
  );
  const polygon = campus.boundary.polygon ?? [];
  const free = (spot: Spot) =>
    inside(spot[0], spot[2]) === home &&
    pointInPolygon([spot[0], spot[2]], polygon) &&
    !near.some((b) => blocks(b, spot));
  if (free(first)) return first;
  for (let r = 0.3; r <= 3; r += 0.3)
    for (let i = 0; i < 16; i++) {
      const a = (i * Math.PI) / 8;
      const spot = on(x0 + Math.cos(a) * r, z0 + Math.sin(a) * r);
      if (free(spot)) return spot;
    }
  return undefined;
}
