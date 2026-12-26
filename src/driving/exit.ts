import type { VehicleSpec } from './specs';

// Where somebody stands who gets out: beside the door, else the other side,
// behind, before. Never in a wall, on a car, on a person, or on the far side of
// something.

export interface Spot {
  x: number;
  y: number;
  z: number;
}
export interface ExitWorld {
  /** Ground there, not more than a step above or below `y`; undefined: none. */
  floor(x: number, z: number, y: number): number | undefined;
  /** A standing person fits there. */
  free(x: number, y: number, z: number): boolean;
  /** Nothing solid between the vehicle and the place. */
  open(from: Spot, to: Spot): boolean;
}

const GAP = 0.42;

/** Places round a vehicle, the best first: [along the nose, to the right]. */
export function* exitPlaces(
  spec: VehicleSpec,
): Generator<readonly [number, number]> {
  const [hx, hz] = spec.half;
  const [dx, dz] = spec.door;
  const side = Math.sign(dz) || 1;
  // People get off a motorbike on the left, out of a car on the driver's side.
  for (const far of [0, 0.35, 0.8])
    for (const s of [side, -side])
      for (const x of [dx, 0, -hx * 0.7, hx * 0.7])
        yield [x, s * (Math.max(Math.abs(dz), hz + GAP) + far)];
  for (const far of [0, 0.5, 1.1])
    for (const z of [0, hz, -hz]) {
      yield [-hx - GAP - 0.1 - far, z];
      yield [hx + GAP + 0.1 + far, z];
    }
}

/** The best free place; undefined when the vehicle is shut in on all sides. */
export function exitPlace(
  spec: VehicleSpec,
  at: Spot & { yaw: number },
  world: ExitWorld,
): Spot | undefined {
  const cos = Math.cos(at.yaw),
    sin = Math.sin(at.yaw);
  for (const [ax, az] of exitPlaces(spec)) {
    const x = at.x + cos * ax + sin * az,
      z = at.z - sin * ax + cos * az;
    const y = world.floor(x, z, at.y);
    if (y === undefined || !world.free(x, y, z)) continue;
    // From the seat out: a wall in between shows here.
    const from = {
      x: at.x + cos * Math.min(Math.max(ax, -spec.half[0]), spec.half[0]) * 0.8,
      y: at.y,
      z: at.z - sin * Math.min(Math.max(ax, -spec.half[0]), spec.half[0]) * 0.8,
    };
    const to = { x, y, z };
    if (world.open(from, to)) return to;
  }
  return undefined;
}
