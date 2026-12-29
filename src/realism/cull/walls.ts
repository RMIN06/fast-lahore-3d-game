import { Box3, Mesh, Ray, Vector3 } from 'three';
import type { Object3D } from 'three';
import type { Wall } from './skyline';

type P = readonly [number, number];

/** Length of the pieces a wall is looked at in (m). */
const PIECE = 1;
/** The wall stands within this many metres of the edge on the plan ... */
const REACH = 1.6;
/** ... and counts as standing this far inside of it: what sticks out before it is never cut off. */
const INSIDE = 0.8;
/** Heights at which it must be closed (m). */
const LOOKS = [0.35, 1.1, 1.9, 2.7, 3.6];
/** Metres to each side of a door that count as open. */
const DOOR = 3.5;
/** A roof lower than this hides too little. */
const LOW = 3;

/**
 * The walls of a house that hide what is behind them, found from its own model: along the outline
 * a line from outside must meet the model at every height, away from the doors, and the
 * roof above says how high it is. What is open, or not where the plan says, is left out.
 */
export function wallsOf(
  of: string,
  outline: readonly P[],
  doors: readonly P[],
  model: Object3D,
): Wall[] {
  const faces = facesOf(model);
  // Is the outline drawn with the inside on the left or on the right?
  let area = 0;
  outline.forEach(([x, z], i) => {
    const [u, v] = outline[(i + 1) % outline.length]!;
    area += x * v - u * z;
  });
  const side = area > 0 ? 1 : -1,
    out: Wall[] = [],
    ray = new Ray(),
    hit = new Vector3();
  const meets = (reach: number, near: readonly number[]) => {
    let best = Infinity;
    for (const t of near) {
      const a = ray.intersectTriangle(
        faces.p[t]!,
        faces.p[t + 1]!,
        faces.p[t + 2]!,
        false,
        hit,
      );
      if (a) best = Math.min(best, a.distanceTo(ray.origin));
    }
    return best <= reach ? best : Infinity;
  };
  outline.forEach(([ax, az], i) => {
    const [bx, bz] = outline[(i + 1) % outline.length]!,
      long = Math.hypot(bx - ax, bz - az),
      n = Math.floor(long / PIECE);
    if (n < 3) return;
    const ux = (bx - ax) / long,
      uz = (bz - az) / long,
      // Towards the inside of the house.
      ix = -uz * side,
      iz = ux * side;
    const near = faces.near(
      Math.min(ax, bx) - 3,
      Math.min(az, bz) - 3,
      Math.max(ax, bx) + 3,
      Math.max(az, bz) + 3,
    );
    let start = -1,
      top = Infinity;
    const close = (end: number) => {
      // The ends stay a piece away from the corners of the run.
      if (start >= 0 && end - start >= 4)
        out.push({
          of,
          ax: ax + ux * (start + 1) + ix * INSIDE,
          az: az + uz * (start + 1) + iz * INSIDE,
          bx: ax + ux * (end - 1) + ix * INSIDE,
          bz: az + uz * (end - 1) + iz * INSIDE,
          top,
        });
      start = -1;
      top = Infinity;
    };
    for (let k = 0; k < n; k += 1) {
      const s = (k + 0.5) * PIECE,
        x = ax + ux * s,
        z = az + uz * s;
      let whole = !doors.some(([u, v]) => Math.hypot(u - x, v - z) < DOOR);
      for (let h = 0; h < LOOKS.length && whole; h += 1) {
        ray.origin.set(x - ix * 1.5, LOOKS[h]!, z - iz * 1.5);
        ray.direction.set(ix, 0, iz);
        whole = meets(1.5 + REACH, near) < Infinity;
      }
      let roof = Infinity;
      for (let m = 0; m < 3 && whole; m += 1) {
        // The lowest roof just behind the wall.
        const deep = INSIDE + 0.4 + m * 0.7;
        ray.origin.set(x + ix * deep, 80, z + iz * deep);
        ray.direction.set(0, -1, 0);
        roof = Math.min(roof, 80 - meets(90, near));
      }
      if (whole && roof > LOW && roof < Infinity) {
        if (start >= 0 && Math.abs(roof - top) > 1.5) close(k);
        if (start < 0) start = k;
        top = Math.min(top, roof);
      } else close(k);
    }
    close(n);
  });
  return out;
}

/** All triangles of a model in the world. */
function facesOf(model: Object3D) {
  const p: Vector3[] = [];
  model.updateWorldMatrix(true, true);
  model.traverse((o) => {
    if (!(o instanceof Mesh)) return;
    const at = o.geometry.getAttribute('position'),
      list = o.geometry.index,
      n = list ? list.count : at.count;
    for (let i = 0; i < n; i += 1)
      p.push(
        new Vector3()
          .fromBufferAttribute(at, list ? list.getX(i) : i)
          .applyMatrix4(o.matrixWorld),
      );
  });
  const box = new Box3();
  return {
    p,
    near(x0: number, z0: number, x1: number, z1: number): number[] {
      const out: number[] = [];
      for (let t = 0; t < p.length; t += 3) {
        box.setFromPoints([p[t]!, p[t + 1]!, p[t + 2]!]);
        if (
          box.max.x > x0 &&
          box.min.x < x1 &&
          box.max.z > z0 &&
          box.min.z < z1
        )
          out.push(t);
      }
      return out;
    },
  };
}
