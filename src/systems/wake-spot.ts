import type { Campus, Vec2 } from '../types/campus';
import { interiorLayouts, outdoorGroundAt } from '../world/interiors';
import { isPrayerPlace } from '../world/quiet-places';
import { standingSpot } from '../world/standing-spot';
import { departmentSpawn } from './campus-geometry';
import { insideInterior } from './interior';

// Where one wakes up after an accident: outside, before the main door of the
// building with the Medical Centre. Everything is found in the campus data.

export interface WakeSpot {
  /** On the ground. */
  position: [number, number, number];
  /** three.js yaw: away from the door, over the campus. */
  yaw: number;
  /** "the Medical Centre", for the line on the screen. */
  at: string;
}

/** Metres from the door: clear of its steps, near enough to know the place. */
const NEAREST = 3,
  FARTHEST = 9;

function atMedicalCentre(campus: Campus): WakeSpot | undefined {
  const layouts = interiorLayouts(campus);
  for (const b of campus.buildings) {
    const room = b.floors
      .flatMap((f) => f.spaces)
      .find((s) => s.kind === 'medical');
    const home = room && layouts.find((l) => l.buildingId === b.id),
      door = home?.doors[0];
    if (!door) continue;
    // From the passage behind the door outwards.
    const { origin, u, v } = home.frame,
      cu = (door.vestibule.u0 + door.vestibule.u1) / 2,
      cv = (door.vestibule.v0 + door.vestibule.v1) / 2;
    const [x, z] = door.position;
    const dx = x - (origin[0] + u[0] * cu + v[0] * cv),
      dz = z - (origin[1] + u[1] * cu + v[1] * cv),
      long = Math.hypot(dx, dz);
    if (long < 0.01) continue;
    for (let d = NEAREST; d <= FARTHEST; d += 0.5) {
      const p: Vec2 = [x + (dx / long) * d, z + (dz / long) * d];
      if (layouts.some((l) => insideInterior(l, p))) continue;
      const position = standingSpot(campus, [
        p[0],
        outdoorGroundAt(...p),
        p[1],
      ]);
      if (position && !isPrayerPlace(undefined, position[0], position[2]))
        return {
          position,
          yaw: Math.atan2(-dx, -dz),
          at: `the ${room!.name}`,
        };
    }
  }
  return undefined;
}

let medical: { campus: Campus; spot: WakeSpot | undefined } | undefined;

/** Before the Medical Centre; if there is no free place, at the department. */
export function wakeSpot(campus: Campus, departmentId: string): WakeSpot {
  if (medical?.campus !== campus)
    medical = { campus, spot: atMedicalCentre(campus) };
  if (medical.spot) return medical.spot;
  const { position, yaw } = departmentSpawn(campus, departmentId);
  return {
    position: [position[0], outdoorGroundAt(...position), position[1]],
    yaw,
    at: 'your department',
  };
}
