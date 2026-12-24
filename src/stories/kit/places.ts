import { pointInPolygon } from '../../systems/campus-geometry';
import { SEATING } from '../../systems/fixtures';
import type { Fixture } from '../../systems/fixtures';
import { loadedCampus } from '../../world/campus';
import { interiorLayouts } from '../../world/interiors';
import { npcFeet } from '../../state/npc-store';
import { taskData } from '../../state/task-store';
import type { Vec3 } from '../../minigames/types';
import { clearNear, groundAt, isPrayerPlace } from './ground';
import type { PlaceRef } from './schema';

// Places in story data are names of things on the campus, never coordinates:
// a room, an outdoor area or a gate, and which bench, seat or counter there.

export interface Spot {
  label: string;
  position: Vec3;
  /** Where somebody there looks (three.js yaw). */
  yaw: number;
  /** It is a seat. */
  sit: boolean;
}

/** Things of the asked kind at a place, in their fixed order. */
export function fixturesAt(ref: PlaceRef): Fixture[] {
  return taskData().fixtures.filter(
    (f) =>
      f.kind === ref.kind &&
      (ref.space
        ? f.spaceId === ref.space
        : f.areaId !== undefined &&
          f.areaId === ref.area &&
          !isPrayerPlace(f.position[0], f.position[2])),
  );
}

const centre = (polygon: readonly (readonly [number, number])[]) => {
  let x = 0,
    z = 0;
  for (const p of polygon) {
    x += p[0] / polygon.length;
    z += p[1] / polygon.length;
  }
  return [x, z] as const;
};

/** A thing of the asked kind that nobody sits on now, near the picked one. */
export function freeFixture(
  ref: PlaceRef,
  taken: readonly (readonly number[])[] = [],
): Fixture | undefined {
  const list = fixturesAt(ref);
  const first = Math.round((ref.pick ?? 0) * (list.length - 1));
  const near = [...list.keys()].sort(
    (a, b) => Math.abs(a - first) - Math.abs(b - first),
  );
  const free = near.find(
    (i) =>
      ![...npcFeet, ...taken].some(
        (p) =>
          Math.hypot(
            p[0]! - list[i]!.position[0],
            p[2]! - list[i]!.position[2],
          ) < 0.6 && Math.abs(p[1]! - list[i]!.position[1]) < 1,
      ),
  );
  return list[free ?? first];
}

/** Where a place is. Throws for a name that is not on the campus (tests check all). */
export function spotOf(
  ref: PlaceRef,
  taken: readonly (readonly number[])[] = [],
): Spot {
  const { campus } = loadedCampus;
  if (ref.kind) {
    const f = freeFixture(ref, taken);
    if (!f) throw new Error(`No ${ref.kind} at "${ref.label}"`);
    return {
      label: ref.label,
      position: [...f.position],
      yaw: f.yaw,
      sit: SEATING.includes(f.kind),
    };
  }
  let at: Vec3 | undefined;
  if (ref.space)
    for (const l of interiorLayouts(campus))
      for (const f of l.floors)
        for (const r of f.rooms)
          if (r.spaceId === ref.space) at = [...r.anchor];
  if (ref.gate) {
    const g = campus.gates.find((x) => x.id === ref.gate);
    if (g?.position) {
      // Stand on the campus side of the gate.
      const [cx, cz] = centre(campus.boundary.polygon ?? []);
      const far = Math.hypot(cx - g.position[0], cz - g.position[1]);
      const x = g.position[0] + ((cx - g.position[0]) / far) * 5,
        z = g.position[1] + ((cz - g.position[1]) / far) * 5;
      at = [x, groundAt(x, z, 0), z];
    }
  }
  if (ref.area) {
    const a = campus.areas.find((x) => x.id === ref.area);
    if (a?.polygon) {
      const [x, z] = centre(a.polygon);
      at = [x, groundAt(x, z, 0), z];
    }
  }
  if (!at) throw new Error(`Unknown place "${ref.label}"`);
  const free = clearNear(at, { to: 8, open: false });
  if (!free) throw new Error(`No room to stand at "${ref.label}"`);
  return { label: ref.label, position: free, yaw: 0, sit: false };
}

/** Is the player at the place itself: in the room, or on the area? */
export function isAt(
  ref: PlaceRef,
  feet: Vec3,
  spaceId: string | undefined,
): boolean {
  if (ref.space) return spaceId === ref.space;
  const area = loadedCampus.campus.areas.find((a) => a.id === ref.area);
  return Boolean(
    area?.polygon && pointInPolygon([feet[0], feet[2]], area.polygon),
  );
}
