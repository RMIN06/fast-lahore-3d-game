import type { Campus, Vec2 } from '../types/campus';
import { pointInPolygon } from '../systems/campus-geometry';
import { REACH } from '../systems/interaction';
import { toWorld } from '../systems/interior';
import type { InteriorLayout, RoomLayout } from '../systems/interior';
import { standingSpot } from '../world/standing-spot';
import { matchesRoom } from './data';
import { yawTo } from './kit';
import { nearPlace } from './places';
import type { VenueRef } from './schema';
import { venueOf, venuePoint } from './venue';
import type { Venue } from './venue';

// Where to stand when somebody wants to play: just inside the court or behind
// the door of the room, on free ground, looking at the middle of the place.
// Everything comes from the venue in data/minigames.json.

type Spot = [number, number, number];
export interface Arrival {
  position: Spot;
  yaw: number;
}

/** A floor up or down counts like this many metres more to walk. */
const PER_FLOOR = 18;
/** Metres inside the edge of a court, and behind a door. */
const INSET = 1.4,
  BEHIND_DOOR = 1.3;

const roomsOf = (layouts: InteriorLayout[]) =>
  layouts.flatMap((layout) =>
    layout.floors.flatMap((f) => f.rooms.map((room) => ({ layout, room }))),
  );

/** The matching room that is nearest to the player. */
export function nearestRoom(
  layouts: InteriorLayout[],
  ref: VenueRef,
  [x, y, z]: readonly [number, number, number],
): { layout: InteriorLayout; room: RoomLayout } | undefined {
  let best: ReturnType<typeof nearestRoom>,
    least = Infinity;
  for (const r of roomsOf(layouts)) {
    if (!matchesRoom(ref, r.room)) continue;
    const [rx, ry, rz] = r.room.anchor;
    const d = Math.hypot(rx - x, rz - z) + (Math.abs(ry - y) / 3.5) * PER_FLOOR;
    if (d < least) {
      least = d;
      best = r;
    }
  }
  return best;
}

/** Starting places round the court: the long sides first, the nearest of them first. */
function rim(venue: Venue, from: readonly number[]): Spot[] {
  const a = venue.length / 2 - INSET,
    b = venue.width / 2 - INSET;
  const sides: [number, number][] = [
    [0, b],
    [0, -b],
    [a, 0],
    [-a, 0],
    [a / 2, b],
    [-a / 2, b],
    [a / 2, -b],
    [-a / 2, -b],
    [0, b / 2],
    [0, -b / 2],
    [0, 0],
  ];
  const far = (p: Spot) => Math.hypot(p[0] - from[0]!, p[2] - from[2]!);
  const near = ([p, q]: [[number, number], [number, number]]) =>
    [p, q]
      .map((s) => venuePoint(venue, s[0], s[1]))
      .sort((m, n) => far(m) - far(n));
  return [
    ...near([sides[0]!, sides[1]!]),
    ...near([sides[2]!, sides[3]!]),
    ...sides.slice(4).map((s) => venuePoint(venue, s[0], s[1])),
  ];
}

/** Beside the table or counter where E starts the game, within reach of it. */
function beside(
  campus: Campus,
  ref: VenueRef,
  spot: Spot,
  from: readonly number[],
  inside: (p: Vec2) => boolean,
): Arrival | undefined {
  const towards = Math.atan2(from[2]! - spot[2], from[0]! - spot[0]);
  for (const far of [1.5, 1.9])
    for (const turn of [0, 1, -1, 2, -2, 3, -3, 4]) {
      const a = towards + (turn * Math.PI) / 4;
      const free = standingSpot(campus, [
        spot[0] + Math.cos(a) * far,
        spot[1],
        spot[2] + Math.sin(a) * far,
      ]);
      if (!free || Math.abs(free[1] - spot[1]) > 0.6) continue;
      const d = Math.hypot(free[0] - spot[0], free[2] - spot[2]);
      if (d < 0.8 || d > REACH - 0.15) continue;
      if (
        ref.place
          ? nearPlace(ref.place, free[0], free[2])
          : inside([free[0], free[2]])
      )
        return { position: free, yaw: yawTo(free, spot) };
    }
  return undefined;
}

/**
 * Undefined for games that start anywhere, and when nothing is free there.
 * `spot`: the table, counter or place where E starts this game.
 */
export function arrivalAt(
  campus: Campus,
  layouts: InteriorLayout[],
  ref: VenueRef,
  from: readonly [number, number, number],
  spot?: Spot,
): Arrival | undefined {
  if (ref.place) return spot && beside(campus, ref, spot, from, () => true);
  if (ref.area) {
    const polygon = campus.areas.find((a) => a.id === ref.area)?.polygon;
    const venue = venueOf(campus, layouts, { area: ref.area });
    if (!polygon || !venue) return undefined;
    const middle = venuePoint(venue, 0, 0);
    for (const spot of rim(venue, from)) {
      if (!pointInPolygon([spot[0], spot[2]], polygon)) continue;
      const free = standingSpot(campus, spot);
      if (free && pointInPolygon([free[0], free[2]], polygon))
        return {
          position: free,
          // In the very middle there is nothing to turn to.
          yaw:
            Math.hypot(free[0] - middle[0], free[2] - middle[2]) > 0.5
              ? yawTo(free, middle)
              : 0,
        };
    }
    return undefined;
  }
  const found = nearestRoom(layouts, ref, from);
  if (!found) return undefined;
  const { layout, room } = found;
  const { door, doorFacing: out, rect, anchor } = room;
  const inside = (p: Vec2) => pointInPolygon(p, room.polygon);
  const at = spot && beside(campus, ref, spot, from, inside);
  if (at) return at;
  const middle: [number, number] = [
    (rect.u0 + rect.u1) / 2,
    (rect.v0 + rect.v1) / 2,
  ];
  // From the door towards the middle of the room, until there is a free place.
  for (const part of [0, 0.25, 0.5, 0.75, 1]) {
    const u0 = door.u - out.u * BEHIND_DOOR,
      v0 = door.v - out.v * BEHIND_DOOR;
    const [x, z] = toWorld(
      layout.frame,
      u0 + (middle[0] - u0) * part,
      v0 + (middle[1] - v0) * part,
    );
    if (!inside([x, z])) continue;
    const free = standingSpot(campus, [x, anchor[1], z]);
    if (free && inside([free[0], free[2]]))
      return { position: free, yaw: yawTo(free, anchor) };
  }
  return undefined;
}
