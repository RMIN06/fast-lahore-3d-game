import type { Campus, Vec2 } from '../types/campus';
import { buildingFrame, toLocal, toWorld } from '../systems/interior';
import type { InteriorLayout } from '../systems/interior';

// Where a mini-game is played: an oriented rectangle from an outdoor area's
// polygon or a room's rectangle (data references only; AGENTS.md rule 1).

export interface Venue {
  id: string;
  label: string;
  /** Floor height (m). */
  y: number;
  center: Vec2;
  /** Unit vector along the long side, and across it. */
  u: Vec2;
  v: Vec2;
  /** Full length (along u) and width (along v), metres. */
  length: number;
  width: number;
  spaceId?: string;
  areaId?: string;
}

/** World point from venue coordinates (a along u, b along v, from centre). */
export const venuePoint = (
  venue: Venue,
  a: number,
  b: number,
  y = 0,
): [number, number, number] => [
  venue.center[0] + venue.u[0] * a + venue.v[0] * b,
  venue.y + y,
  venue.center[1] + venue.u[1] * a + venue.v[1] * b,
];

/** Venue coordinates of a world point. */
export const venueLocal = (
  venue: Venue,
  p: readonly number[],
): [number, number] => {
  const dx = p[0]! - venue.center[0],
    dz = p[2]! - venue.center[1];
  return [dx * venue.u[0] + dz * venue.u[1], dx * venue.v[0] + dz * venue.v[1]];
};

/** three.js yaw that faces along +u (a) or −u. */
export const venueYaw = (venue: Venue, sign = 1) =>
  Math.atan2(-venue.u[0] * sign, -venue.u[1] * sign);

/** The largest venue-aligned rectangle's extents of a polygon (in its frame). */
function rectOf(polygon: Vec2[]) {
  const frame = buildingFrame(polygon);
  const local = polygon.map((p) => toLocal(frame, p));
  const us = local.map((p) => p[0]),
    vs = local.map((p) => p[1]);
  const u0 = Math.min(...us),
    u1 = Math.max(...us),
    v0 = Math.min(...vs),
    v1 = Math.max(...vs);
  const c = toWorld(frame, (u0 + u1) / 2, (v0 + v1) / 2);
  return { frame, center: c, length: u1 - u0, width: v1 - v0 };
}

export function venueOf(
  campus: Campus,
  layouts: InteriorLayout[],
  ref: { area?: string | undefined; space?: string | undefined },
): Venue | undefined {
  if (ref.area) {
    const area = campus.areas.find((a) => a.id === ref.area);
    if (!area?.polygon) return undefined;
    const r = rectOf(area.polygon);
    const long = r.length >= r.width;
    return {
      id: area.id,
      label: area.label,
      y: 0,
      center: r.center,
      u: long ? r.frame.u : r.frame.v,
      v: long ? r.frame.v : r.frame.u,
      length: Math.max(r.length, r.width),
      width: Math.min(r.length, r.width),
      areaId: area.id,
    };
  }
  if (ref.space)
    for (const layout of layouts)
      for (const floor of layout.floors)
        for (const room of floor.rooms) {
          if (room.spaceId !== ref.space) continue;
          const r = room.rect;
          const long = r.u1 - r.u0 >= r.v1 - r.v0;
          const f = layout.frame;
          return {
            id: room.spaceId,
            label: room.name,
            y: room.anchor[1],
            center: [room.anchor[0], room.anchor[2]],
            u: long ? f.u : f.v,
            v: long ? f.v : [-f.u[0], -f.u[1]],
            length: Math.max(r.u1 - r.u0, r.v1 - r.v0),
            width: Math.min(r.u1 - r.u0, r.v1 - r.v0),
            spaceId: room.spaceId,
          };
        }
  return undefined;
}

/** A square around the player, for games that start anywhere. */
export const venueAround = (
  [x, y, z]: readonly [number, number, number],
  label = 'Where you are',
  size = 60,
): Venue => ({
  id: 'here',
  label,
  y,
  center: [x, z],
  u: [1, 0],
  v: [0, 1],
  length: size,
  width: size,
});

/** Yaw that turns a box's local X axis along the venue's u (length). */
export const venueAxisYaw = (venue: Venue) =>
  Math.atan2(-venue.u[1], venue.u[0]);
