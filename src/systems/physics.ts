import RAPIER from '@dimforge/rapier3d-compat';
import { ShapeUtils, Vector2 } from 'three';
import type { Vec2 } from '../types/campus';
import type { StaticCollider } from './campus-geometry';
import { isFurnitureId } from './furniture-colliders';

// Rapier physics world built from simplified static colliders (never from
// render meshes). Pure TypeScript so it runs in Node unit tests and the browser.

export type Rapier = typeof RAPIER;
export type World = RAPIER.World;

let ready: Promise<Rapier> | undefined;
/** Load the Rapier WASM module once; after a failed download, try again. */
export function initRapier(): Promise<Rapier> {
  ready ??= RAPIER.init()
    .then(() => RAPIER)
    .catch((error: unknown) => {
      ready = undefined;
      throw error;
    });
  return ready;
}

/** Quaternion for a yaw about +Y followed by a tilt about the local Z axis. */
const rotation = (rotationY: number, tiltZ = 0) => {
  const cy = Math.cos(rotationY / 2),
    sy = Math.sin(rotationY / 2);
  const cz = Math.cos(tiltZ / 2),
    sz = Math.sin(tiltZ / 2);
  // q = qY * qZ
  return { x: sy * sz, y: sy * cz, z: cy * sz, w: cy * cz };
};

type Prism = Extract<StaticCollider, { kind: 'prism' }>;

/** Vertical side walls of a footprint prism, leaving door openings, and its top if walkable. */
export function prismSides(prism: Prism) {
  const vertices: number[] = [];
  const indices: number[] = [];
  const quad = (a: Vec2, b: Vec2, y0: number, y1: number) => {
    const k = vertices.length / 3;
    vertices.push(
      a[0],
      y0,
      a[1],
      b[0],
      y0,
      b[1],
      b[0],
      y1,
      b[1],
      a[0],
      y1,
      a[1],
    );
    indices.push(k, k + 1, k + 2, k, k + 2, k + 3);
  };
  const { polygon, minY, maxY } = prism;
  polygon.forEach((a, i) => {
    const b = polygon[(i + 1) % polygon.length]!;
    const n = polygon.length;
    // A door may reach past the corner of its edge where the wall runs straight on.
    const straightOn = (j: number) => {
      const [p, q] = [polygon[j]!, polygon[(j + 1) % n]!];
      const cross =
        (b[0] - a[0]) * (q[1] - p[1]) - (b[1] - a[1]) * (q[0] - p[0]);
      return (
        Math.abs(cross) <
        0.05 *
          Math.hypot(b[0] - a[0], b[1] - a[1]) *
          Math.hypot(q[0] - p[0], q[1] - p[1])
      );
    };
    const openings = (prism.openings ?? []).filter(
      (o) =>
        o.edge === i ||
        ((o.edge === (i + n - 1) % n || o.edge === (i + 1) % n) &&
          straightOn(o.edge)),
    );
    if (!openings.length) {
      quad(a, b, minY, maxY);
      return;
    }
    const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const at = (d: number): Vec2 => [
      a[0] + ((b[0] - a[0]) * d) / length,
      a[1] + ((b[1] - a[1]) * d) / length,
    ];
    const doors = openings
      .map((opening) => ({
        opening,
        along:
          ((opening.center[0] - a[0]) * (b[0] - a[0]) +
            (opening.center[1] - a[1]) * (b[1] - a[1])) /
          length,
      }))
      .filter(
        ({ opening, along }) =>
          opening.edge === i ||
          (along + opening.width / 2 > 0.01 &&
            along - opening.width / 2 < length - 0.01),
      )
      .sort((p, q) => p.along - q.along);
    const sillOf = (o: (typeof doors)[number]) =>
      minY + (o.opening.bottom ?? 0);
    let cursor = 0;
    for (const [n, door] of doors.entries()) {
      // Openings on several floors stand above each other.
      const over = doors.filter(
        (o) =>
          Math.abs(o.along - door.along) < 0.05 &&
          Math.abs(o.opening.width - door.opening.width) < 0.05,
      );
      if (doors.indexOf(over[0]!) < n) continue;
      const { width } = door.opening,
        g0 = Math.max(cursor, door.along - width / 2),
        g1 = Math.min(length, door.along + width / 2);
      if (g0 - cursor > 0.01) quad(at(cursor), at(g0), minY, maxY);
      let done = minY;
      for (const o of over.sort((p, q) => sillOf(p) - sillOf(q))) {
        const sill = sillOf(o);
        if (sill > done) quad(at(g0), at(g1), done, sill); // below a raised door
        done = Math.min(maxY, sill + o.opening.height);
      }
      quad(at(g0), at(g1), done, maxY); // lintel
      cursor = g1;
    }
    if (length - cursor > 0.01) quad(at(cursor), b, minY, maxY);
  });
  if (prism.top) {
    const contour = polygon.map(([x, z]) => new Vector2(x, z));
    const base = vertices.length / 3;
    vertices.push(...polygon.flatMap(([x, z]) => [x, maxY, z]));
    for (const [a, b, c] of ShapeUtils.triangulateShape(contour, [])) {
      const p = polygon[a!]!,
        q = polygon[b!]!,
        r = polygon[c!]!;
      const up =
        (q[1] - p[1]) * (r[0] - p[0]) - (q[0] - p[0]) * (r[1] - p[1]) > 0;
      // Faces up, which is what the navmesh counts as walkable.
      indices.push(base + a!, base + (up ? b! : c!), base + (up ? c! : b!));
    }
  }
  return {
    vertices: new Float32Array(vertices),
    indices: new Uint32Array(indices),
  };
}

export interface PhysicsWorldOptions {
  /** Centre and half-size (m) of the flat ground. */
  groundCenter: Vec2;
  groundHalfSize: number;
  /** Holes in the ground where interiors (and their basements) are (M7). */
  groundHoles?: Vec2[][];
}

/** Flat ground at y = 0 with holes, as a triangle mesh. */
function groundWithHoles(
  center: Vec2,
  half: number,
  holes: Vec2[][],
): { vertices: Float32Array; indices: Uint32Array } {
  const contour = [
    new Vector2(center[0] - half, center[1] - half),
    new Vector2(center[0] + half, center[1] - half),
    new Vector2(center[0] + half, center[1] + half),
    new Vector2(center[0] - half, center[1] + half),
  ];
  const holeVectors = holes.map((h) => h.map(([x, z]) => new Vector2(x, z)));
  const triangles = ShapeUtils.triangulateShape(contour, holeVectors);
  const all = [contour, ...holeVectors].flat();
  return {
    vertices: new Float32Array(all.flatMap((p) => [p.x, 0, p.y])),
    indices: new Uint32Array(triangles.flat()),
  };
}

/**
 * Build the world. `registry`, when given, receives each static collider by id
 * (e.g. `gate:G-MASJID`) so gameplay can enable or disable it later.
 * Furniture is left out: see FurnitureSwitch in furniture-colliders.ts.
 */
export function createPhysicsWorld(
  R: Rapier,
  colliders: StaticCollider[],
  { groundCenter, groundHalfSize, groundHoles = [] }: PhysicsWorldOptions,
  registry?: Map<string, RAPIER.Collider>,
): World {
  const world = new R.World({ x: 0, y: -9.81, z: 0 });
  const fixed = world.createRigidBody(R.RigidBodyDesc.fixed());
  // Real campus is near-flat (ARCHITECTURE §4): ground top at y = 0.
  if (groundHoles.length) {
    const { vertices, indices } = groundWithHoles(
      groundCenter,
      groundHalfSize,
      groundHoles,
    );
    world.createCollider(R.ColliderDesc.trimesh(vertices, indices), fixed);
  } else
    world.createCollider(
      R.ColliderDesc.cuboid(groundHalfSize, 0.5, groundHalfSize).setTranslation(
        groundCenter[0],
        -0.5,
        groundCenter[1],
      ),
      fixed,
    );
  for (const collider of colliders) {
    if (isFurnitureId(collider.id)) continue; // FurnitureSwitch adds these
    if (collider.kind === 'box') {
      const [hx, hy, hz] = collider.halfExtents;
      const created = world.createCollider(
        R.ColliderDesc.cuboid(hx, hy, hz)
          .setTranslation(...collider.center)
          .setRotation(rotation(collider.rotationY, collider.tiltZ)),
        fixed,
      );
      // Room doors start open (M10): their colliders block only once shut.
      if (collider.id.startsWith('door:')) created.setEnabled(false);
      registry?.set(collider.id, created);
    } else {
      const { vertices, indices } = prismSides(collider);
      const created = world.createCollider(
        R.ColliderDesc.trimesh(vertices, indices),
        fixed,
      );
      registry?.set(collider.id, created);
    }
  }
  return world;
}
