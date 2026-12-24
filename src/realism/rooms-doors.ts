import * as THREE from 'three';
import type { InteriorLayout } from '../systems/interior';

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

/** Ids of the doors that hang in a glass front (`front` of a hall structure); their leaves are glass too. */
export const glassDoors = (
  layouts: readonly Pick<InteriorLayout, 'floors' | 'screens'>[],
): Set<string> =>
  new Set(
    layouts.flatMap((l) =>
      l.floors
        .filter((f) => l.screens.some((s) => s.floorId === f.floorId))
        .flatMap((f) => f.rooms.slice(0, 1).map((r) => `door:${r.spaceId}`)),
    ),
  );

/**
 * Halls that show right now; written by Interiors, read by Fixtures. `version` goes up on every change.
 * `light` = share of their light that reaches the viewer's eye (seenFromOutside), a uniform of what stands in them.
 */
export const halls = {
  seen: new Set<string>(),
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

export function setHallSeen(id: string, seen: boolean): void {
  if (halls.seen.has(id) === seen) return;
  if (seen) halls.seen.add(id);
  else halls.seen.delete(id);
  halls.version += 1;
}
