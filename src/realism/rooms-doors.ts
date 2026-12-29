import * as THREE from 'three';
import type { InteriorLayout } from '../systems/interior';
import { cellStyleOf } from './rooms-style';

/**
 * From outside, a hall can only be seen through its open doors. These helpers tell which
 * halls that is true for, so the other halls and their furniture are not drawn at all.
 */
export interface HallDoor {
  ball: THREE.Sphere;
  /** Unit direction out of the building, on the ground plan. */
  out: readonly [number, number];
}

export function hallDoors(l: InteriorLayout): HallDoor[] {
  const f = l.frame;
  return l.doors.map((door) => {
    const { u0, u1, v0, v1 } = door.vestibule,
      cu = (u0 + u1) / 2,
      cv = (v0 + v1) / 2,
      [x, z] = door.position;
    const dx = x - (f.origin[0] + f.u[0] * cu + f.v[0] * cv),
      dz = z - (f.origin[1] + f.u[1] * cu + f.v[1] * cv),
      d = Math.hypot(dx, dz) || 1;
    return {
      ball: new THREE.Sphere(
        new THREE.Vector3(x, l.ground + door.height / 2, z),
        Math.hypot(door.width, door.height) / 2 + 1.5,
      ),
      out: [dx / d, dz / d],
    };
  });
}

/** Is one of the doors in view and seen from its outer side? Right at a door the answer is always yes. */
export function seesHall(
  doors: readonly HallDoor[],
  eye: { x: number; z: number },
  view: THREE.Frustum,
): boolean {
  for (const { ball, out } of doors) {
    const dx = eye.x - ball.center.x,
      dz = eye.z - ball.center.z;
    if (dx * dx + dz * dz < 36) return true;
    if (dx * out[0] + dz * out[1] > -1 && view.intersectsSphere(ball))
      return true;
  }
  return false;
}

/** Is this wooden door quite shut, so that only the pane over it lets one look in? Set by Fixtures. */
export const leaves: { shut: (id: string) => boolean } = { shut: () => false };

/** Black frame round clear glass, or one frosted sheet with a long steel handle. */
export type GlassLook = 'clear' | 'frosted';

/** Doors that hang in a glass front (`front` of a hall structure, of a shop or of frosted offices) and the look of their leaves. */
export const glassDoors = (
  layouts: readonly Pick<InteriorLayout, 'buildingId' | 'floors' | 'screens'>[],
): Map<string, GlassLook> => {
  const out = new Map<string, GlassLook>();
  for (const l of layouts)
    for (const f of l.floors)
      f.rooms.forEach((r, i) => {
        const { front } = cellStyleOf(l.buildingId, r.kind);
        if (front === 'frosted') out.set(`door:${r.spaceId}`, 'frosted');
        else if (
          front === 'counter' ||
          (i === 0 && l.screens.some((s) => s.floorId === f.floorId))
        )
          out.set(`door:${r.spaceId}`, 'clear');
      });
  return out;
};

/**
 * Halls that show right now, each with the floor one looks into: '' = the ground floor,
 * else "building:floor" (from a terrace). Written by Interiors, read by Fixtures. `version` goes up on every change.
 * `light` = share of their light that reaches the viewer's eye (seenFromOutside), a uniform of what stands in them.
 */
export const halls = {
  seen: new Map<string, string>(),
  /** "block:floor" seen through a passage from the block the viewer is in. */
  through: [] as readonly string[],
  version: 0,
  light: { value: 1 },
};

const NONE: readonly string[] = [];
/** What a passage shows right now; one at a time. */
export function setThrough(of?: readonly string[]): void {
  halls.through = of ?? NONE;
}

export function setHallSeen(id: string, seen: boolean, floor = ''): void {
  if (halls.seen.get(id) === (seen ? floor : undefined)) return;
  if (seen) halls.seen.set(id, floor);
  else halls.seen.delete(id);
  halls.version += 1;
}
