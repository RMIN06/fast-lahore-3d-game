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
const IN = { car: 1.55, bike: 1.15 },
  OUT = { car: 1.3, bike: 0.95 };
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

/** The driver has pulled the door shut here (0..1 of the way in). */
export const SHUT = 0.9;

/** Door (1 open) and stand (1 down) while somebody gets in, k from 0 to 1. */
export const partsIn = ({ kind }: VehicleSpec, k: number) =>
  kind === 'bike'
    ? { door: 0, stand: 1 - smooth((k - 0.78) / 0.22) }
    : { door: hump(k, 0, 0.17, 0.72, SHUT), stand: 0 };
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

/** What stands round a vehicle (around.ts), as far as feet care. */
export interface Room {
  free(x: number, y: number, z: number): boolean;
  open(
    from: { x: number; y: number; z: number },
    to: { x: number; y: number; z: number },
  ): boolean;
}
const opens = (room: Room, y: number) => (a: Point, b: Point) =>
  room.open({ x: a[0], y, z: a[1] }, { x: b[0], y, z: b[1] });

/** Is nothing in this way, neither the body nor a wall? */
function clear(
  spec: VehicleSpec,
  v: Stands,
  from: Point,
  way: readonly Point[],
  open: (a: Point, b: Point) => boolean,
): boolean {
  let at = from;
  for (const to of way) {
    if (through(spec, into(v, ...at), into(v, ...to)) || !open(at, to))
      return false;
    at = to;
  }
  return true;
}

const MOVED = 0.2,
  TURNED = 0.08;

/**
 * To a door of a vehicle that may still roll: the way is made anew then, and the
 * body never goes over the feet. Shut in on that side, one gets in by the other door.
 */
export class DoorWalk {
  /** The vehicle with the door that is used. */
  door: VehicleSpec;
  private readonly stood = { x: 0, z: 0, yaw: 0 };
  /** Whoever stood in it from the start comes out by himself. */
  private inside: boolean;

  /** @param own the vehicle with the seat and the door of this person. */
  constructor(
    private readonly walk: Walk,
    private own: VehicleSpec,
    v: Stands,
    private readonly room?: Room,
  ) {
    this.door = own;
    this.inside = this.depth(v) !== undefined;
    this.plan(v);
  }

  /** Is that the door on the other side? */
  get other(): boolean {
    return this.door !== this.own;
  }

  /** Another seat. */
  to(own: VehicleSpec, v: Stands): void {
    this.own = own;
    this.plan(v);
  }

  private plan(v: Stands): void {
    const { own, room, walk } = this;
    const [x, y, z] = walk.at;
    const open = room ? opens(room, y) : undefined;
    const way = (door: VehicleSpec) =>
      wayRound(own, v, [x, z], outOf(v, besideDoor(door)), open);
    let best = way(own);
    this.door = own;
    if (room && open) {
      const good = (p: [number, number][]) => {
        const [gx, gz] = p.at(-1)!;
        return room.free(gx, y, gz) && clear(own, v, [x, z], p, open);
      };
      if (!good(best)) {
        const other = otherDoor(own),
          round = way(other);
        if (good(round)) {
          best = round;
          this.door = other;
        }
      }
    }
    this.stood.x = v.x;
    this.stood.z = v.z;
    this.stood.yaw = v.yaw;
    walk.go(best, v.yaw + facingDoor(this.door));
  }

  /** How far to go along x and z, to be beside the body again. */
  private depth(v: Stands): Point | undefined {
    const { half, mid } = this.own;
    const [ax, az] = into(v, this.walk.at[0], this.walk.at[2]);
    const x = half[0] - Math.abs(ax - mid),
      z = half[1] - Math.abs(az);
    if (x <= 0 || z <= 0) return undefined;
    return x < z ? [ax < mid ? -x : x, 0] : [0, az < 0 ? -z : z];
  }

  /** True when the feet are at the door and the eyes look at it. */
  step(
    dt: number,
    v: Stands,
    floor: (x: number, z: number, y: number) => number | undefined,
  ): boolean {
    const { stood, walk } = this;
    if (
      Math.hypot(v.x - stood.x, v.z - stood.z) > MOVED ||
      Math.abs(Math.sin(v.yaw - stood.yaw)) > TURNED
    )
      this.plan(v);
    const there = walk.step(dt, floor);
    const out = this.depth(v);
    if (!out) this.inside = false;
    else if (!this.inside) {
      const [x, z] = into(v, walk.at[0], walk.at[2]);
      [walk.at[0], walk.at[2]] = outOf(v, [x + out[0], z + out[1]]);
      this.plan(v);
      return false;
    }
    return there;
  }
}

/**
 * Out of a vehicle with this free place: the door, where the feet stand first
 * and where they go from there. With a wall before the door nobody walks out of
 * the wall: then the feet are at the free place at once.
 */
export function wayFrom(
  spec: VehicleSpec,
  v: Stands,
  free: Vec3,
  room: Room,
): { door: VehicleSpec; at: Vec3; yaw: number; to: Vec3; way: Point[] } {
  const door = doorTowards(spec, v, free[0], free[2]);
  const yaw = v.yaw + facingDoor(door);
  const y = free[1],
    beside = besideDoor(door);
  const [x, z] = outOf(v, beside);
  const at: Vec3 = [x, y, z];
  const open = opens(room, y);
  if (open(outOf(v, [beside[0], 0]), [x, z])) {
    if (Math.hypot(x - free[0], z - free[2]) < 0.6 && room.free(x, y, z))
      return { door, at, yaw, to: at, way: [] };
    const way = wayRound(spec, v, [x, z], [free[0], free[2]], open);
    if (clear(spec, v, [x, z], way, open))
      return { door, at, yaw, to: free, way };
  }
  return { door, at: free, yaw, to: free, way: [] };
}
