import type { Motion } from './motion';
import { flat } from '../state/flat';

// Boxes that give way under a vehicle: hedges. Which box is one is worked out from
// the data: a hedge grows in it and it is not deep. Walls, bricks, planters and
// trunks stay hard.

/** Slower than this a hedge holds, so that nobody parks in the garden (m/s). */
export const ENTER = 2;
/** A deeper box is a planter with a hedge round it (m). */
const DEEP = 0.9;
/** A hedge that is not asked for so long is behind the vehicle (s). */
const PAST = 0.3;

/** A box from above: middle, half sizes along its own x and z, turn. */
export interface BoxAt {
  id: string;
  x: number;
  z: number;
  hx: number;
  hz: number;
  yaw: number;
}
interface Grown {
  readonly kind: string;
  readonly x: number;
  readonly z: number;
}

/** Is (x, z) inside the turned box, `more` wider on every side? */
export function inBox(b: Omit<BoxAt, 'id'>, x: number, z: number, more = 0) {
  const dx = x - b.x,
    dz = z - b.z,
    cos = Math.cos(b.yaw),
    sin = Math.sin(b.yaw);
  return (
    Math.abs(dx * cos - dz * sin) < b.hx + more &&
    Math.abs(dx * sin + dz * cos) < b.hz + more
  );
}

/** The boxes that are hedges, and the plants in each (numbers in `plants`). */
export function softBoxes(
  solids: readonly BoxAt[],
  plants: readonly Grown[],
): Map<string, number[]> {
  const out = new Map<string, number[]>();
  for (const b of solids) {
    if (!b.id.startsWith('solid:') || Math.min(b.hx, b.hz) * 2 > DEEP) continue;
    const mine: number[] = [];
    plants.forEach((p, i) => {
      if (/^(red)?hedge$/.test(p.kind) && inBox(b, p.x, p.z)) mine.push(i);
    });
    if (mine.length) out.set(b.id, mine);
  }
  return out;
}

/** One vehicle that goes through one hedge. */
export interface Pass {
  readonly handle: number;
  readonly v: Motion;
  readonly plants: readonly number[];
  /** Nobody has taken its speed yet. */
  fresh: boolean;
  left: number;
}

const frame = { x: 0, z: 0, hx: 0, hz: 0, yaw: 0 };
/** Is this plant under the vehicle, or `more` metres beside it? */
export function under(v: Motion, plant: Grown, more: number): boolean {
  const { spec } = v;
  frame.x = v.worldX(spec.mid, 0);
  frame.z = v.worldZ(spec.mid, 0);
  frame.yaw = v.yaw;
  [frame.hx, frame.hz] = spec.half;
  return inBox(frame, plant.x, plant.z, more);
}

const hedges = new Map<number, readonly number[]>();
const passes: Pass[] = [];

export const soft = {
  /** Every vehicle that is in a hedge now: bushes.ts slows it down. */
  passes: passes as readonly Pass[],
  /** The hedges of this visit, by collider. */
  set(list: ReadonlyMap<number, readonly number[]>): void {
    this.clear();
    for (const [handle, plants] of list) hedges.set(handle, plants);
  },
  clear(): void {
    hedges.clear();
    passes.length = 0;
  },
  isHedge: (handle: number): boolean => hedges.has(handle),
  /** Does this box let the vehicle through now? Asked for every contact. */
  isSoft(handle: number, v: Motion): boolean {
    const plants = hedges.get(handle);
    if (!plants) return false;
    // Where it lies flat one gets through at any speed, and out again.
    if (
      v.speed < ENTER &&
      !plants.some((i) => flat.isFlat(i) && under(v, flat.plants[i]!, 0.6))
    )
      return false;
    const known = passes.find((p) => p.handle === handle && p.v === v);
    if (known) known.left = PAST;
    else passes.push({ handle, v, plants, fresh: true, left: PAST });
    return true;
  },
  /** Forgets the hedges that lie behind. */
  update(dt: number): void {
    for (let i = passes.length - 1; i >= 0; i -= 1)
      if ((passes[i]!.left -= dt) <= 0) passes.splice(i, 1);
  },
};
