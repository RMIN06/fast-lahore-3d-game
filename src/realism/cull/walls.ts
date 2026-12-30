import { Mesh, Ray, Vector3 } from 'three';
import type { Object3D } from 'three';
import { atOnce } from '../../systems/slices';
import type { Wall } from './skyline';

type P = readonly [number, number];

/** Length of the pieces a wall is looked at in (m). */
const PIECE = 0.5;
/** The wall stands within this many metres of the edge on the plan ... */
const REACH = 1.6;
/** ... and counts as standing this far inside of it: what sticks out before it is never cut off. */
const INSIDE = 0.8;
/** It must be closed from here (m) up to the roof, looked at every so many metres. */
const FOOT = 0.35,
  EVERY = 0.6;
/** Metres to each side of a door that count as open. */
const DOOR = 3.5;
/** Shorter runs are not worth it, and this much is taken off at each end (m). */
const SHORT = 3,
  END = 0.5;
/** A roof lower than this hides too little. */
const LOW = 3;

/**
 * The walls of a house that hide what is behind them, found from its own model: along the outline
 * a line from outside must meet the model at every height, away from the doors, and the
 * roof above says how high it is. What is open, or not where the plan says, is left out.
 * In steps, so that it can be done beside play.
 */
export function* findWalls(
  of: string,
  outline: readonly P[],
  doors: readonly P[],
  model: Object3D,
): Generator<undefined, Wall[]> {
  const faces = yield* facesOf(model);
  // Is the outline drawn with the inside on the left or on the right?
  let area = 0;
  outline.forEach(([x, z], i) => {
    const [u, v] = outline[(i + 1) % outline.length]!;
    area += x * v - u * z;
  });
  const side = area > 0 ? 1 : -1,
    out: Wall[] = [];
  for (let i = 0; i < outline.length; i += 1) {
    const [ax, az] = outline[i]!,
      [bx, bz] = outline[(i + 1) % outline.length]!,
      long = Math.hypot(bx - ax, bz - az),
      n = Math.floor(long / PIECE);
    if (long < SHORT) continue;
    const ux = (bx - ax) / long,
      uz = (bz - az) / long,
      // Towards the inside of the house.
      ix = -uz * side,
      iz = ux * side;
    let start = -1,
      top = Infinity;
    const close = (end: number) => {
      // The ends stay a little away from the corners of the run.
      const from = start * PIECE + END,
        to = end * PIECE - END;
      if (start >= 0 && (end - start) * PIECE >= SHORT)
        out.push({
          of,
          ax: ax + ux * from + ix * INSIDE,
          az: az + uz * from + iz * INSIDE,
          bx: ax + ux * to + ix * INSIDE,
          bz: az + uz * to + iz * INSIDE,
          top,
          in: [ix, iz],
        });
      start = -1;
      top = Infinity;
    };
    for (let k = 0; k < n; k += 1) {
      const s = (k + 0.5) * PIECE,
        x = ax + ux * s,
        z = az + uz * s;
      let whole = !doors.some(([u, v]) => Math.hypot(u - x, v - z) < DOOR);
      const fromX = x - ix * 1.5,
        fromZ = z - iz * 1.5;
      let roof = Infinity;
      for (let m = 0; m < 3 && whole; m += 1) {
        // The lowest roof just behind the wall.
        const deep = INSIDE + 0.4 + m * 0.7;
        roof = Math.min(roof, faces.roof(x + ix * deep, z + iz * deep));
      }
      whole &&= roof > LOW && roof < Infinity;
      for (let y = FOOT; y < roof - 0.2 && whole; y += EVERY) {
        whole = faces.along(fromX, y, fromZ, ix, iz, 1.5 + REACH);
        // Each look goes through a whole square of the model.
        yield;
      }
      if (whole) {
        if (start >= 0 && Math.abs(roof - top) > 1.5) close(k);
        if (start < 0) start = k;
        top = Math.min(top, roof);
      } else close(k);
      yield;
    }
    close(n);
  }
  return out;
}

/** The same in one go. */
export const wallsOf = (...of: Parameters<typeof findWalls>): Wall[] =>
  atOnce(findWalls(...of));

/** Side of the squares on the ground by which triangles are found (m). */
const SQUARE = 2;
const key = (i: number, j: number) => i * 4096 + j;

/** All triangles of a model in the world, found by where they stand. */
function* facesOf(model: Object3D) {
  const squares = new Map<number, number[]>(),
    /** Nine numbers for each triangle. */
    p: number[] = [],
    v = new Vector3(),
    ray = new Ray(),
    hit = new Vector3(),
    a = new Vector3(),
    b = new Vector3(),
    c = new Vector3();
  model.updateWorldMatrix(true, true);
  const meshes: Mesh[] = [];
  model.traverse((o) => {
    if (o instanceof Mesh) meshes.push(o as Mesh);
  });
  for (const o of meshes) {
    const at = o.geometry.getAttribute('position'),
      list = o.geometry.index,
      n = list ? list.count : at.count;
    for (let i = 0; i < n; i += 3) {
      const t = p.length;
      for (let k = 0; k < 3; k += 1) {
        v.fromBufferAttribute(at, list ? list.getX(i + k) : i + k).applyMatrix4(
          o.matrixWorld,
        );
        p.push(v.x, v.y, v.z);
      }
      const to = (n: number) => Math.floor(n / SQUARE) + 2048,
        i0 = to(Math.min(p[t]!, p[t + 3]!, p[t + 6]!)),
        i1 = to(Math.max(p[t]!, p[t + 3]!, p[t + 6]!)),
        j0 = to(Math.min(p[t + 2]!, p[t + 5]!, p[t + 8]!)),
        j1 = to(Math.max(p[t + 2]!, p[t + 5]!, p[t + 8]!));
      for (let x = i0; x <= i1; x += 1)
        for (let z = j0; z <= j1; z += 1) {
          const own = squares.get(key(x, z));
          if (own) own.push(t);
          else squares.set(key(x, z), [t]);
        }
      if (i % 1500 === 0) yield;
    }
  }
  /** How far the ray goes until it meets something in these squares. */
  const meets = (x0: number, z0: number, x1: number, z1: number): number => {
    let best = Infinity;
    const to = (n: number) => Math.floor(n / SQUARE) + 2048;
    for (let i = to(Math.min(x0, x1)); i <= to(Math.max(x0, x1)); i += 1)
      for (let j = to(Math.min(z0, z1)); j <= to(Math.max(z0, z1)); j += 1)
        for (const t of squares.get(key(i, j)) ?? []) {
          const met = ray.intersectTriangle(
            a.fromArray(p, t),
            b.fromArray(p, t + 3),
            c.fromArray(p, t + 6),
            false,
            hit,
          );
          if (met) best = Math.min(best, met.distanceTo(ray.origin));
        }
    return best;
  };
  return {
    /** Does a level line meet something within `reach`? */
    along(
      x: number,
      y: number,
      z: number,
      ix: number,
      iz: number,
      reach: number,
    ): boolean {
      ray.origin.set(x, y, z);
      ray.direction.set(ix, 0, iz);
      return meets(x, z, x + ix * reach, z + iz * reach) <= reach;
    },
    /** Height of the topmost thing at this place; less than nothing: there is none. */
    roof(x: number, z: number): number {
      ray.origin.set(x, 80, z);
      ray.direction.set(0, -1, 0);
      return 80 - meets(x, z, x, z);
    },
  };
}
