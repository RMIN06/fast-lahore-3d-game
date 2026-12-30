import { BufferAttribute, BufferGeometry, Matrix3, Mesh, Vector3 } from 'three';
import type { Box3, Material, Object3D } from 'three';
import type { Pieces } from './cull/pieces';

// The parts of the campus are few big meshes. What shall move on its own (a lamp post that a car
// has hit) is lifted out: its triangles are left out of the big mesh and drawn by a small one.

/** Rises with every change of what stands still: its shadows are drawn anew. */
export const lifts = { count: 0 };
/** Things that are lifted out now. A game that takes pieces of the campus away puts them back first. */
export const lifted = new Set<() => void>();

export interface Lift {
  /** Corners in the world, lists of their own; made of the materials of the campus. */
  readonly meshes: readonly Mesh<BufferGeometry, Material>[];
  /** Back into the big meshes. */
  back(): void;
}

const p = new Vector3();

/** All meshes of the campus that are drawn now and can be cut. */
function meshesOf(world: Object3D): Mesh[] {
  const all: Mesh[] = [];
  for (const part of world.children)
    if (part.name.startsWith('part:') || part.name === 'joined-parts')
      part.traverseVisible((o) => {
        if (o instanceof Mesh && o.layers.mask && !Array.isArray(o.material))
          all.push(o as Mesh);
      });
  return all.filter((m) => (m.geometry as BufferGeometry).index);
}

type Runs = Pick<Pieces, 'starts' | 'boxes'>;
/** Meshes that are not in pieces: a box round every so many triangles, found once. */
const RUN = 128;
const known = new WeakMap<object, Runs>();

function runsOf(mesh: Mesh): Runs {
  const g = mesh.geometry as BufferGeometry,
    index = g.index!,
    pieces = g.userData.pieces as Pieces | undefined;
  if (pieces?.index === index) return pieces;
  let runs = known.get(index);
  if (runs) return runs;
  const n = Math.ceil(index.count / 3 / RUN),
    pos = g.getAttribute('position');
  const boxes = new Float32Array(n * 6),
    starts = new Uint32Array(n + 1);
  for (let i = 0; i < n; i += 1) {
    const k = i * 6,
      to = Math.min(index.count, (i + 1) * RUN * 3);
    starts[i + 1] = to;
    boxes.fill(Infinity, k, k + 3).fill(-Infinity, k + 3, k + 6);
    for (let c = i * RUN * 3; c < to; c += 1) {
      p.fromBufferAttribute(pos, index.getX(c)).applyMatrix4(mesh.matrixWorld);
      boxes[k] = Math.min(boxes[k]!, p.x);
      boxes[k + 1] = Math.min(boxes[k + 1]!, p.y);
      boxes[k + 2] = Math.min(boxes[k + 2]!, p.z);
      boxes[k + 3] = Math.max(boxes[k + 3]!, p.x);
      boxes[k + 4] = Math.max(boxes[k + 4]!, p.y);
      boxes[k + 5] = Math.max(boxes[k + 5]!, p.z);
    }
  }
  known.set(index, (runs = { starts, boxes }));
  return runs;
}

/**
 * Gets the big meshes ready for a quick lift, one with each call, so that no picture waits when
 * something is hit. False: nothing is left to do.
 */
export function readyToLift(world: Object3D): boolean {
  for (const mesh of meshesOf(world)) {
    const g = mesh.geometry as BufferGeometry,
      pieces = g.userData.pieces as Pieces | undefined;
    if (pieces?.index === g.index || known.has(g.index!)) continue;
    runsOf(mesh);
    // Small ones together.
    if (g.index!.count > 3000) return true;
  }
  return false;
}

/** Every triangle that may lie in the box: where it begins in the list of corners. */
function eachIn(mesh: Mesh, box: Box3, look: (from: number) => void): void {
  const index = (mesh.geometry as BufferGeometry).index!,
    { boxes: b, starts } = runsOf(mesh);
  for (let i = 0; i + 1 < starts.length; i += 1) {
    const k = i * 6;
    if (
      b[k]! > box.max.x ||
      b[k + 3]! < box.min.x ||
      b[k + 1]! > box.max.y ||
      b[k + 4]! < box.min.y ||
      b[k + 2]! > box.max.z ||
      b[k + 5]! < box.min.z
    )
      continue;
    for (let c = starts[i]!; c + 2 < starts[i + 1]!; c += 3) {
      const a = index.getX(c);
      // One that is lifted out already has no size.
      if (a !== index.getX(c + 1) || a !== index.getX(c + 2)) look(c);
    }
  }
}

/** Takes these triangles out of the mesh and tells what puts them back. */
function cut(mesh: Mesh, at: readonly number[], to: Mesh[]): () => void {
  const index = (mesh.geometry as BufferGeometry).index!;
  const corners = at.flatMap((i) => [
    index.getX(i),
    index.getX(i + 1),
    index.getX(i + 2),
  ]);
  to.push(copyOf(mesh, corners));
  const write = (out: boolean) => {
    at.forEach((from, i) => {
      const one = corners[i * 3]!;
      index.setXYZ(
        from,
        one,
        out ? one : corners[i * 3 + 1]!,
        out ? one : corners[i * 3 + 2]!,
      );
      index.addUpdateRange(from, 3);
    });
    index.needsUpdate = true;
  };
  write(true);
  return () => write(false);
}

function liftOf(
  meshes: Mesh<BufferGeometry, Material>[],
  undo: (() => void)[],
): Lift {
  if (meshes.length) lifts.count += 1;
  return {
    meshes,
    back: () => {
      if (undo.length) lifts.count += 1;
      for (const f of undo) f();
      undo.length = 0;
      for (const m of meshes) m.geometry.dispose();
    },
  };
}

/** Lifts the triangles out whose three corners are all inside; `box` holds all of them. */
export function liftOut(
  world: Object3D,
  box: Box3,
  inside: (at: Vector3) => boolean,
): Lift {
  const meshes: Mesh<BufferGeometry, Material>[] = [],
    undo: (() => void)[] = [];
  for (const mesh of meshesOf(world)) {
    const g = mesh.geometry as BufferGeometry,
      index = g.index!,
      pos = g.getAttribute('position');
    const at: number[] = [];
    eachIn(mesh, box, (i) => {
      for (let k = 0; k < 3; k += 1)
        if (
          !inside(
            p
              .fromBufferAttribute(pos, index.getX(i + k))
              .applyMatrix4(mesh.matrixWorld),
          )
        )
          return;
      at.push(i);
    });
    if (at.length) undo.push(cut(mesh, at, meshes));
  }
  return liftOf(meshes, undo);
}

/**
 * Lifts whole pieces out: triangles that hang together, when all of their corners are inside.
 * What only reaches into the box (ground, a lamp post beside it) stays as it is.
 * @param heap to which thing a piece belongs, by its middle; undefined: it stays
 */
export function liftWhole(
  world: Object3D,
  box: Box3,
  inside: (at: Vector3) => boolean,
  heap: (middle: Vector3) => number | undefined = () => 0,
): Map<number, Lift> {
  const heaps = new Map<
    number,
    { meshes: Mesh<BufferGeometry, Material>[]; undo: (() => void)[] }
  >();
  for (const mesh of meshesOf(world)) {
    const g = mesh.geometry as BufferGeometry,
      index = g.index!,
      pos = g.getAttribute('position');
    const at: number[] = [],
      into: number[] = [],
      good: boolean[] = [],
      sum: number[] = [],
      corners = new Map<string, number>();
    const root = (i: number): number => {
      while (into[i] !== i) i = into[i] = into[into[i]!]!;
      return i;
    };
    eachIn(mesh, box, (i) => {
      let n = 0;
      const keys: string[] = [];
      let x = 0,
        y = 0,
        z = 0;
      for (let k = 0; k < 3; k += 1) {
        p.fromBufferAttribute(pos, index.getX(i + k)).applyMatrix4(
          mesh.matrixWorld,
        );
        if (inside(p)) n += 1;
        x += p.x / 3;
        y += p.y / 3;
        z += p.z / 3;
        keys.push([p.x, p.y, p.z].map((v) => Math.round(v * 500)).join());
      }
      if (!n) return;
      const mine = at.push(i) - 1;
      into.push(mine);
      good.push(n === 3);
      sum.push(x, y, z);
      for (const key of keys) {
        const there = corners.get(key);
        if (there === undefined) corners.set(key, mine);
        else into[root(mine)] = root(there);
      }
    });
    const pieces = new Map<number, number[]>();
    at.forEach((_, i) => {
      const r = root(i),
        list = pieces.get(r);
      if (list) list.push(i);
      else pieces.set(r, [i]);
    });
    const mine = new Map<number, number[]>();
    for (const list of pieces.values()) {
      if (!list.every((i) => good[i])) continue;
      p.set(0, 0, 0);
      for (const i of list) {
        p.x += sum[i * 3]! / list.length;
        p.y += sum[i * 3 + 1]! / list.length;
        p.z += sum[i * 3 + 2]! / list.length;
      }
      const to = heap(p);
      if (to === undefined) continue;
      const known = mine.get(to) ?? [];
      for (const i of list) known.push(at[i]!);
      mine.set(to, known);
    }
    for (const [to, list] of mine) {
      let h = heaps.get(to);
      if (!h) heaps.set(to, (h = { meshes: [], undo: [] }));
      h.undo.push(cut(mesh, list, h.meshes));
    }
  }
  return new Map(
    [...heaps].map(([to, h]) => [to, liftOf(h.meshes, h.undo)] as const),
  );
}

/** A mesh of these corners alone; places and normals are plain numbers in the world. */
function copyOf(
  from: Mesh,
  corners: readonly number[],
): Mesh<BufferGeometry, Material> {
  const g = from.geometry as BufferGeometry,
    out = new BufferGeometry(),
    place = new Map<number, number>();
  for (const c of corners) if (!place.has(c)) place.set(c, place.size);
  const turn = new Matrix3().getNormalMatrix(from.matrixWorld);
  for (const [name, a] of Object.entries(g.attributes)) {
    const world = name === 'position' || name === 'normal';
    const size = world ? 3 : a.itemSize;
    const list = world
      ? new Float32Array(place.size * 3)
      : new (a.array.constructor as Float32ArrayConstructor)(place.size * size);
    const copy = new BufferAttribute(list, size, world ? false : a.normalized);
    for (const [c, i] of place) {
      if (!world)
        for (let k = 0; k < size; k += 1)
          copy.setComponent(i, k, a.getComponent(c, k));
      else {
        p.fromBufferAttribute(a, c);
        if (name === 'position') p.applyMatrix4(from.matrixWorld);
        else p.applyMatrix3(turn).normalize();
        copy.setXYZ(i, p.x, p.y, p.z);
      }
    }
    out.setAttribute(name, copy);
  }
  out.setIndex(corners.map((c) => place.get(c)!));
  const mesh = new Mesh(out, from.material as Material);
  mesh.castShadow = from.castShadow;
  mesh.receiveShadow = from.receiveShadow;
  mesh.frustumCulled = false;
  return mesh;
}
