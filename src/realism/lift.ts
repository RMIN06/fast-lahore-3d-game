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

/** Lifts the triangles out whose three corners are all inside; `box` holds all of them. */
export function liftOut(
  world: Object3D,
  box: Box3,
  inside: (at: Vector3) => boolean,
): Lift {
  const meshes: Mesh<BufferGeometry, Material>[] = [],
    undo: (() => void)[] = [];
  const parts = world.children.filter(
    (o) => o.name.startsWith('part:') || o.name === 'joined-parts',
  );
  const all: Mesh[] = [];
  for (const part of parts)
    part.traverseVisible((o) => {
      if (o instanceof Mesh && o.layers.mask && !Array.isArray(o.material))
        all.push(o as Mesh);
    });
  for (const mesh of all) {
    const g = mesh.geometry as BufferGeometry,
      { index } = g,
      pos = g.getAttribute('position'),
      pieces = g.userData.pieces as Pieces | undefined;
    if (!index) continue;
    const at: number[] = [],
      corners: number[] = [];
    const look = (from: number, to: number) => {
      for (let i = from; i + 2 < to; i += 3) {
        const three = [index.getX(i), index.getX(i + 1), index.getX(i + 2)];
        if (three[0] === three[1] && three[1] === three[2]) continue;
        if (
          !three.every((c) =>
            inside(
              p.fromBufferAttribute(pos, c).applyMatrix4(mesh.matrixWorld),
            ),
          )
        )
          continue;
        at.push(i);
        corners.push(...three);
      }
    };
    if (pieces && pieces.index === index) {
      const { boxes: b, starts } = pieces;
      for (let i = 0; i + 1 < starts.length; i += 1) {
        const k = i * 6;
        if (
          b[k]! <= box.max.x &&
          b[k + 3]! >= box.min.x &&
          b[k + 1]! <= box.max.y &&
          b[k + 4]! >= box.min.y &&
          b[k + 2]! <= box.max.z &&
          b[k + 5]! >= box.min.z
        )
          look(starts[i]!, starts[i + 1]!);
      }
    } else look(0, index.count);
    if (!at.length) continue;
    meshes.push(copyOf(mesh, corners));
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
    undo.push(() => write(false));
  }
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
