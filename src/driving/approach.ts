import type { Vec3 } from '../systems/player-controller';
import type { VehicleSpec } from './specs';

// On foot to the door of a vehicle, or from it to where one stands: along the
// ground, round the body and never through it. No three.js, no physics.

type Point = readonly [number, number];
interface Stands {
  x: number;
  z: number;
  yaw: number;
}

/** Somebody with a hurry runs, a few steps are walked (m/s). */
const RUN = 3.5,
  WALK = 1.9;
/** Shorter ways than this are walked (m). */
const FEW_STEPS = 2.4;
const FASTER = 9,
  SLOWER = 7,
  /** As fast as one turns (rad/s). */
  TURN = 9;
/** Beside the body, and before the nose or behind (m). */
const SIDE = 0.4,
  END = 0.45;

/** Seconds the ways in and out take. */
const IN = { car: 1.35, bike: 1.15 },
  OUT = { car: 1.15, bike: 0.95 };
export const secondsIn = ({ kind }: VehicleSpec) =>
  kind === 'bike' ? IN.bike : IN.car;
export const secondsOut = ({ kind }: VehicleSpec) =>
  kind === 'bike' ? OUT.bike : OUT.car;

const smooth = (k: number) => {
  const t = Math.min(1, Math.max(0, k));
  return t * t * (3 - 2 * t);
};
/** 0, up between a and b, down between c and d. */
const hump = (k: number, a: number, b: number, c: number, d: number) =>
  smooth((k - a) / (b - a)) * (1 - smooth((k - c) / (d - c)));

/** Door (1 open) and stand (1 down) while somebody gets in, k from 0 to 1. */
export const partsIn = ({ kind }: VehicleSpec, k: number) =>
  kind === 'bike'
    ? { door: 0, stand: 1 - smooth((k - 0.78) / 0.22) }
    : { door: hump(k, 0, 0.16, 0.8, 0.98), stand: 0 };
/** And while somebody gets out. */
export const partsOut = ({ kind }: VehicleSpec, k: number) =>
  kind === 'bike'
    ? { door: 0, stand: smooth(k / 0.25) }
    : { door: hump(k, 0, 0.18, 0.78, 1), stand: 0 };

const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

/** A place in the frame of the vehicle (nose along x, its right along z) in the world. */
export const outOf = (v: Stands, [x, z]: Point): [number, number] => [
  v.x + Math.cos(v.yaw) * x + Math.sin(v.yaw) * z,
  v.z - Math.sin(v.yaw) * x + Math.cos(v.yaw) * z,
];
/** And back. */
export const into = (v: Stands, x: number, z: number): [number, number] => [
  (x - v.x) * Math.cos(v.yaw) - (z - v.z) * Math.sin(v.yaw),
  (x - v.x) * Math.sin(v.yaw) + (z - v.z) * Math.cos(v.yaw),
];

/** Where one stands to get in: feet, in the frame of the vehicle. */
export const besideDoor = ({ kind, door: [x, z] }: VehicleSpec): Point =>
  kind === 'bike' ? [x, z * 0.85] : [x - 0.25, z];

/** The way one looks there (three.js yaw in the frame of the vehicle). */
export const facingDoor = ({ kind, door: [, z] }: VehicleSpec): number =>
  kind === 'bike' ? -Math.PI / 2 - 0.75 : z < 0 ? Math.PI - 0.35 : 0.35;

/** The same vehicle for somebody who uses the door on the other side. */
export const otherDoor = (spec: VehicleSpec): VehicleSpec => ({
  ...spec,
  door: [spec.door[0], -spec.door[1]],
});

/** The door on the side of this place in the world, for somebody who gets out there. */
export function doorTowards(
  spec: VehicleSpec,
  v: Stands,
  x: number,
  z: number,
): VehicleSpec {
  const [, side] = into(v, x, z);
  return Math.abs(side) >= spec.half[1] && side * spec.door[1] < 0
    ? otherDoor(spec)
    : spec;
}

/** Does the straight way go through the body, or nearer to it than `room`? */
export function through(
  spec: VehicleSpec,
  a: Point,
  b: Point,
  room = 0,
): boolean {
  const hx = spec.half[0] + room,
    hz = spec.half[1] + room;
  let from = 0,
    to = 1;
  for (const [p, q, h] of [
    [a[0] - spec.mid, b[0] - spec.mid, hx],
    [a[1], b[1], hz],
  ] as const) {
    const d = q - p;
    if (Math.abs(d) < 1e-6) {
      if (Math.abs(p) >= h) return false;
      continue;
    }
    const s = (-h - p) / d,
      t = (h - p) / d;
    from = Math.max(from, Math.min(s, t));
    to = Math.min(to, Math.max(s, t));
  }
  return to - from > 1e-4;
}

/**
 * The corners of the shortest way from `feet` to `goal` (both in the world), the
 * goal last. A way with something in it is taken only when all others have, too.
 */
export function wayRound(
  spec: VehicleSpec,
  v: Stands,
  feet: Point,
  goal: Point,
  open: (from: Point, to: Point) => boolean = () => true,
): [number, number][] {
  const a = into(v, ...feet),
    b = into(v, ...goal);
  const [hx, hz] = spec.half;
  const corner = (x: number, z: number): Point => [
    spec.mid + x * (hx + END),
    z * (hz + SIDE),
  ];
  const ways: Point[][] = [[]];
  for (const x of [1, -1])
    for (const z of [1, -1])
      ways.push([corner(x, z)], [corner(x, z), corner(x, -z)]);
  // Both round the same side: from the left to the right along the doors.
  for (const z of [1, -1]) ways.push([corner(1, z), corner(-1, z)]);
  for (const z of [1, -1]) ways.push([corner(-1, z), corner(1, z)]);
  let best: [number, number][] = [],
    least = Infinity;
  for (const way of ways) {
    const all = [a, ...way, b];
    let cost = 0;
    const world = all.map((p) => outOf(v, p));
    for (let i = 1; i < all.length; i += 1) {
      cost += Math.hypot(
        all[i]![0] - all[i - 1]![0],
        all[i]![1] - all[i - 1]![1],
      );
      if (through(spec, all[i - 1]!, all[i]!)) cost += 1000;
    }
    if (cost >= least) continue;
    for (let i = 1; i < all.length; i += 1)
      if (!open(world[i - 1]!, world[i]!)) cost += 100;
    if (cost >= least) continue;
    least = cost;
    best = world.slice(1);
  }
  return best;
}

/** Somebody on such a way: starts, runs, stops, turns to the door. */
export class Walk {
  private path: [number, number][] = [];
  private top = WALK;
  private pace = 0;
  private end: number | undefined;

  /**
   * @param at moved by `step`, like `yaw`: the feet. @param end the way one looks
   * at the end; undefined: as one came.
   */
  constructor(
    readonly at: Vec3,
    public yaw: number,
  ) {}

  go(path: readonly (readonly [number, number])[], end?: number): void {
    this.path = path.map(([x, z]) => [x, z]);
    this.end = end;
    this.top = this.left() < FEW_STEPS ? WALK : RUN;
  }

  /** Metres still to go. */
  left(): number {
    let [x, , z] = this.at,
      sum = 0;
    for (const [px, pz] of this.path) {
      sum += Math.hypot(px - x, pz - z);
      x = px;
      z = pz;
    }
    return sum;
  }

  /** True when the feet are there and the eyes look the right way. */
  step(
    dt: number,
    floor: (x: number, z: number, y: number) => number | undefined,
  ): boolean {
    if (dt <= 0) return false;
    const { at } = this;
    const left = this.left();
    this.pace = Math.min(
      this.top,
      this.pace + FASTER * dt,
      Math.max(0.7, Math.sqrt(2 * SLOWER * left)),
    );
    let go = this.pace * dt,
      want = this.end;
    while (go > 0 && this.path.length) {
      const [x, z] = this.path[0]!;
      const dx = x - at[0],
        dz = z - at[2],
        d = Math.hypot(dx, dz);
      if (d > 1e-3) want = Math.atan2(-dx, -dz);
      if (d <= go) {
        at[0] = x;
        at[2] = z;
        go -= d;
        this.path.shift();
      } else {
        at[0] += (dx / d) * go;
        at[2] += (dz / d) * go;
        go = 0;
      }
    }
    const y = floor(at[0], at[2], at[1]);
    // Over a kerb the body goes up softly, as on the legs.
    if (y !== undefined) at[1] += (y - at[1]) * Math.min(1, dt * 14);
    const turn = want === undefined ? 0 : wrap(want - this.yaw);
    const most = TURN * dt;
    this.yaw = wrap(this.yaw + Math.min(most, Math.max(-most, turn)));
    if (this.path.length) return false;
    this.pace = 0;
    return this.end === undefined || Math.abs(wrap(this.end - this.yaw)) < 0.02;
  }
}
