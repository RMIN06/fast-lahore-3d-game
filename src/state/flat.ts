import type { PlantKind } from '../realism/manifest';

// Plants that lie flat for a while, because a vehicle has gone over them. Built
// like razed.ts: the campus tells what grows (realism/plants.ts) and asks here how
// it stands. A plant is known by its number in that list. For this visit only.

/** These lie down under a wheel; hedges only when somebody drives into them. */
const SOFT: ReadonlySet<PlantKind> = new Set<PlantKind>([
  'hedge',
  'redhedge',
  'ladypalm',
  'marigold',
  'rose',
  'petunia',
  'magenta',
  'cockscomb',
  'poinsettia',
  'mossrose',
  'dahlia',
  'ball',
]);
/** These have a stem like a small trunk: they only shake. */
const STIFF: ReadonlySet<PlantKind> = new Set<PlantKind>([
  'cycad',
  'column',
  'topiary',
  'yucca',
  'banana',
  'thuja',
]);
/** So many lie at the same time; then the oldest gets up. */
export const MOST = 120;
/** Seconds they lie, fall and need to get up. */
export const LIE = 60,
  RISE = 2;
const FALL = 0.12,
  SHAKE = 0.5,
  SHAKEN = 0.14;
/** They get up when nobody is nearer than this or nobody looks (m). */
const FAR = 15;
const CELL = 2;
const UP = 0,
  DOWN = 1,
  RISING = 2;

interface Grown {
  readonly kind: PlantKind;
  readonly x: number;
  readonly z: number;
  readonly y?: number;
}
/** Where the player looks from, and the way on the ground (length 1). */
export interface Look {
  x: number;
  z: number;
  dx: number;
  dz: number;
}
/** Does something stand on this plant, so that it has to wait? */
export type Held = (plant: number) => boolean;

let plants: readonly Grown[] = [];
let state = new Uint8Array(0),
  /** 0 upright … 1 flat. */
  down = new Float32Array(0),
  way = new Float32Array(0),
  age = new Float32Array(0),
  /** In a hedge with a box: that one says when they fall. */
  fenced = new Uint8Array(0);
const cells = new Map<number, number[]>();
/** Plants in a pot that was thrown: how each was moved from its place (three.js matrix). */
const carried = new Map<number, ArrayLike<number>>();
/** All that are not upright, oldest first. */
const lying: number[] = [];
let version = 0;
const pose = { down: 0, yaw: 0 };

const stiff = (i: number) => STIFF.has(plants[i]!.kind);
const cell = (x: number, z: number) =>
  (Math.floor(x / CELL) + 2048) * 4096 + Math.floor(z / CELL) + 2048;

function lay(i: number, yaw: number): boolean {
  const p = plants[i];
  if (!p || !(SOFT.has(p.kind) || stiff(i)) || carried.has(i)) return false;
  // The wheel that comes behind changes nothing.
  if (state[i] === DOWN) return false;
  if (state[i] === RISING) lying.splice(lying.indexOf(i), 1);
  else way[i] = yaw;
  state[i] = DOWN;
  age[i] = 0;
  lying.push(i);
  let n = 0;
  for (const k of lying) if (state[k] === DOWN) n += 1;
  if (n > MOST) {
    const oldest = lying.find((k) => state[k] === DOWN)!;
    state[oldest] = RISING;
  }
  version += 1;
  return true;
}

export const flat = {
  /** Changes whenever plants have to be drawn anew. */
  get count(): number {
    return version;
  },
  /** How many lie or are on their way up. */
  get lying(): number {
    return lying.length;
  },
  get plants(): readonly Grown[] {
    return plants;
  },
  /** The plants of the campus, all upright. */
  grow(list: readonly Grown[]): void {
    const n = list.length;
    plants = list;
    state = new Uint8Array(n);
    down = new Float32Array(n);
    way = new Float32Array(n);
    age = new Float32Array(n);
    fenced = new Uint8Array(n);
    lying.length = 0;
    carried.clear();
    cells.clear();
    list.forEach((p, i) => {
      if (!SOFT.has(p.kind) && !STIFF.has(p.kind)) return;
      const key = cell(p.x, p.z),
        there = cells.get(key);
      if (there) there.push(i);
      else cells.set(key, [i]);
    });
    version += 1;
  },
  /** This plant belongs to a hedge with a box: `flatten` leaves it alone. */
  fence(plant: number): void {
    fenced[plant] = 1;
  },
  /** Lays one plant down along `yaw` (three.js); false if it lies already or cannot. */
  lay,
  /**
   * The plants in a stripe of half the width `half` at (x, z), laid along `yaw`.
   * Those on a balcony above `y` stay. Tells how many fell.
   */
  flatten(
    x: number,
    z: number,
    half: number,
    yaw: number,
    y?: number,
    /** Only the hedges with a box, for the vehicle of a friend. */
    hedges = false,
  ): number {
    let n = 0;
    for (let a = -1; a < 2; a += 1)
      for (let b = -1; b < 2; b += 1) {
        const there = cells.get(cell(x + a * CELL, z + b * CELL));
        if (!there) continue;
        for (const i of there) {
          const p = plants[i]!;
          if (Boolean(fenced[i]) !== hedges || state[i] === DOWN) continue;
          if ((p.x - x) ** 2 + (p.z - z) ** 2 > half * half) continue;
          if (y !== undefined && Math.abs((p.y ?? 0) - y) > 0.6) continue;
          if (lay(i, yaw)) n += 1;
        }
      }
    return n;
  },
  /** This plant goes with its pot; undefined: it is at its place again. */
  carry(plant: number, moved: ArrayLike<number> | undefined): void {
    if (moved) carried.set(plant, moved);
    else if (carried.delete(plant)) version += 1;
  },
  /** How it was moved from its place, if it was. */
  carried: (plant: number): ArrayLike<number> | undefined =>
    carried.size ? carried.get(plant) : undefined,
  /** Those that are carried have moved on. */
  stir(): void {
    if (carried.size) version += 1;
  },
  /** Is it down enough to drive over? */
  isFlat: (plant: number): boolean => state[plant] === DOWN && !stiff(plant),
  /**
   * 0 upright … 1 flat, and the way it lies; undefined: as always. The object is
   * used again.
   */
  at(plant: number): { down: number; yaw: number } | undefined {
    const d = down[plant];
    if (!d) return undefined;
    pose.down = d * d * (3 - 2 * d);
    pose.yaw = way[plant]!;
    return pose;
  },
  /** A picture further. */
  update(dt: number, look: Look, held: Held = () => false): void {
    let moved = false;
    for (let k = lying.length - 1; k >= 0; k -= 1) {
      const i = lying[k]!;
      age[i]! += dt;
      if (state[i] === DOWN) {
        const most = stiff(i) ? SHAKEN : 1;
        if (down[i]! < most) {
          down[i] = Math.min(most, down[i]! + dt / FALL);
          moved = true;
        }
        if (stiff(i)) {
          if (age[i]! > FALL * 2) state[i] = RISING;
        } else if (age[i]! > LIE) {
          const p = plants[i]!,
            dx = p.x - look.x,
            dz = p.z - look.z,
            d = Math.hypot(dx, dz);
          const unseen = dx * look.dx + dz * look.dz < 0.2 * d;
          if ((d > FAR || unseen) && !held(i)) state[i] = RISING;
        }
        continue;
      }
      down[i] = Math.max(
        0,
        down[i]! - (stiff(i) ? (SHAKEN * dt) / SHAKE : dt / RISE),
      );
      moved = true;
      if (down[i]! > 0) continue;
      state[i] = UP;
      lying.splice(k, 1);
    }
    if (moved) version += 1;
  },
  /** All upright at once. */
  home(): void {
    if (!lying.length) return;
    for (const i of lying) state[i] = down[i] = 0;
    lying.length = 0;
    version += 1;
  },
};
