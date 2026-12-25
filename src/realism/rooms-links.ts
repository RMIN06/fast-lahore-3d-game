import * as THREE from 'three';
import {
  DOOR_WIDTH,
  floorAt,
  inRect,
  toLocal,
  toWorld,
} from '../systems/interior';
import type { InteriorLayout, Rect } from '../systems/interior';

/**
 * A passage joins two blocks, and drawing both costs twice as much. These helpers tell
 * when the other block can really be seen: a straight line from the eye has to go through
 * every opening on the way there. Pure maths on the ground plan.
 */

/** A line across a way, world x, z of both ends. */
export type Gate = readonly [number, number, number, number];

/** One end of a passage, for somebody in that block. */
export interface LinkView {
  id: string;
  buildingId: string;
  floorId: string;
  /** What is seen at the other end. */
  far: { buildingId: string; floorId: string };
  /** Openings on the way out, the nearest one first. */
  gates: readonly Gate[];
  /** This block builds the passage; from the other one its walls are seen before the floor behind it. */
  builds: boolean;
  /** Pieces of the passage; who stands in piece i has `gates.slice(i + 1)` before them. */
  pieces: readonly Rect[];
  /** Where the corridor that leads there leaves the hall. */
  hall: Gate;
  /** The passage opens into the hall itself. */
  fromHall: boolean;
  /** The last opening, to test against the camera. */
  ball: THREE.Sphere;
}

/** Closer to an opening than this the eye is in it (m). */
const AT = 0.35;

function gateOf(
  l: InteriorLayout,
  u0: number,
  v0: number,
  u1: number,
  v1: number,
): Gate {
  const a = toWorld(l.frame, u0, v0),
    b = toWorld(l.frame, u1, v1);
  return [a[0], a[1], b[0], b[1]];
}
/** The line on one side of a rectangle. */
const edge = (l: InteriorLayout, r: Rect, side: 'u0' | 'u1' | 'v0' | 'v1') =>
  side.startsWith('u')
    ? gateOf(l, r[side], r.v0, r[side], r.v1)
    : gateOf(l, r.u0, r[side], r.u1, r[side]);
const FACING = { u0: 'u1', u1: 'u0', v0: 'v1', v1: 'v0' } as const;

/** Both ends of every passage. */
export function linkViews(layouts: readonly InteriorLayout[]): LinkView[] {
  const ends = endsOf(layouts);
  // The openings of a passage are known where it is built; from the other side they come in turn.
  for (const end of ends) {
    const other = !end.builds && ends.find((x) => x.builds && x.id === end.id);
    if (other) end.gates = [...other.gates].reverse();
  }
  return ends;
}

function endsOf(layouts: readonly InteriorLayout[]): LinkView[] {
  return layouts.flatMap((l) =>
    l.links.map((link): LinkView => {
      const { side, from, to, way, legs = [], mouth } = link,
        floor = l.floors.find((f) => f.floorId === link.floorId)!,
        at = l.interior[side];
      const opening: Rect = side.startsWith('u')
        ? { u0: at, u1: at, v0: from, v1: to }
        : { u0: from, u1: to, v0: at, v1: at };
      const pieces = [...(way ? [way] : []), ...legs.map((g) => g.rect)];
      const gates: Gate[] = [
        ...(way ? [edge(l, way, FACING[side])] : []),
        edge(l, opening, side),
      ];
      legs.forEach(({ rect: a }, i) => {
        const b = legs[i + 1]?.rect;
        if (b) {
          // The line that two legs share.
          const u0 = Math.max(a.u0, b.u0),
            u1 = Math.min(a.u1, b.u1),
            v0 = Math.max(a.v0, b.v0),
            v1 = Math.min(a.v1, b.v1);
          gates.push(gateOf(l, u0, v0, u1, v1));
        } else if (mouth) {
          const { side: s, at: m, from: p, to: q } = mouth;
          gates.push(
            s.startsWith('u') ? gateOf(l, m, p, m, q) : gateOf(l, p, m, q, m),
          );
        }
      });
      const { hall } = l,
        band = floor.corridors?.[0] ?? hall,
        low = (way ? (from + to) / 2 : at) < hall.u0;
      const last = gates.at(legs.length ? -1 : 0)!;
      return {
        id: link.id,
        buildingId: l.buildingId,
        floorId: link.floorId,
        far: link.leads,
        gates,
        builds: legs.length > 0,
        pieces,
        // Not in line with a corridor: it opens into the hall itself.
        fromHall: !way && !(from > band.v0 - 0.1 && to < band.v1 + 0.1),
        hall: gateOf(
          l,
          low ? hall.u0 : hall.u1,
          band.v0,
          low ? hall.u0 : hall.u1,
          band.v1,
        ),
        ball: new THREE.Sphere(
          new THREE.Vector3(
            (last[0] + last[2]) / 2,
            floor.base + 1.4,
            (last[1] + last[3]) / 2,
          ),
          Math.hypot(last[2] - last[0], last[3] - last[1]) / 2 + 1.2,
        ),
      };
    }),
  );
}

/** What is left of the view after one more gate; `lo > hi` when nothing is. */
const cone = { lo: 0, hi: 0 };
function narrow(g: Gate, x: number, z: number, ahead: number): boolean {
  const dx = g[2] - g[0],
    dz = g[3] - g[1];
  const t = Math.min(
    1,
    Math.max(0, ((x - g[0]) * dx + (z - g[1]) * dz) / (dx * dx + dz * dz || 1)),
  );
  if (Math.hypot(x - g[0] - t * dx, z - g[1] - t * dz) < AT) return true;
  const turn = (px: number, pz: number) => {
    const a = Math.atan2(pz - z, px - x) - ahead;
    return Math.atan2(Math.sin(a), Math.cos(a));
  };
  const a = turn(g[0], g[1]),
    b = turn(g[2], g[3]);
  // On both sides of straight back: behind the eye.
  if (Math.abs(a - b) > Math.PI) return false;
  cone.lo = Math.max(cone.lo, Math.min(a, b));
  cone.hi = Math.min(cone.hi, Math.max(a, b));
  return cone.hi > cone.lo;
}

/** Is there a straight line from the eye through all these openings? */
export function seesThrough(
  x: number,
  z: number,
  gates: readonly Gate[],
  from = 0,
  before?: Gate,
): boolean {
  const last = gates.at(-1)!,
    ahead = Math.atan2(
      (last[1] + last[3]) / 2 - z,
      (last[0] + last[2]) / 2 - x,
    );
  cone.lo = -Math.PI;
  cone.hi = Math.PI;
  if (before && !narrow(before, x, z, ahead)) return false;
  for (let i = from; i < gates.length; i += 1)
    if (!narrow(gates[i]!, x, z, ahead)) return false;
  return true;
}

/** Doorway of every closed room, by space id. */
export const roomGates = (l: InteriorLayout): Map<string, Gate> =>
  new Map(
    l.floors.flatMap((f) =>
      f.rooms
        .filter((r) => !r.open)
        .map((r): [string, Gate] => {
          const { u, v } = r.door,
            w = DOOR_WIDTH / 2,
            { u: fu, v: fv } = r.doorFacing;
          return [
            r.spaceId,
            gateOf(l, u - fv * w, v - fu * w, u + fv * w, v + fu * w),
          ];
        }),
    ),
  );

/**
 * How much of the other block somebody in this one sees: nothing, the walls of the
 * passage that belongs to it, or the floor behind it as well.
 */
export function seesFar(
  view: LinkView,
  l: InteriorLayout,
  doors: ReadonlyMap<string, Gate>,
  eye: { x: number; y: number; z: number },
): 0 | 1 | 2 {
  const floor = floorAt(l, eye.y - 0.4);
  if (floor.floorId !== view.floorId) return 0;
  const [u, v] = toLocal(l.frame, [eye.x, eye.z]);
  const piece = view.pieces.findIndex((r) => inRect(r, u, v));
  const { x, z } = eye,
    { gates } = view;
  if (piece >= 0) return seesThrough(x, z, gates, piece + 1) ? 2 : 0;
  const room = floor.rooms.find((r) => inRect(r.rect, u, v));
  const inHall = !room && u > l.hall.u0 && u < l.hall.u1;
  const before = room
    ? doors.get(room.spaceId)
    : inHall && !view.fromHall
      ? view.hall
      : undefined;
  if (seesThrough(x, z, gates, 0, before)) return 2;
  return !view.builds && seesThrough(x, z, gates.slice(0, 1), 0, before)
    ? 1
    : 0;
}
