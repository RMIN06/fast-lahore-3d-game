import { Box3, Mesh, Vector3 } from 'three';
import type { BufferAttribute, Object3D } from 'three';
import type { Vec3 } from '../../types';

/**
 * Everything built that is over one's head: roofs, porches, balconies, covered
 * ways, gates. The picture from above (systems/roof-map.ts) cannot say whether
 * it sees a roof or the tree that hangs over it, and only a roof brings the
 * umbrella back. So the finished models are asked, in which no plant is.
 */

/** Side of a square of the index (m). */
const CELL = 4;
/** Nothing lower than this is ever over a head (m). */
const LOW = 1.7,
  /** Room for a head: what hangs lower is a table or a wall. */
  HEAD = 1.75;
/** Triangles looked at in one step, so that no picture waits. */
const SLICE = 6_000;
/** Nets hold no rain off. */
const HOLES = /net|fence/;
/** The same places round the head as in the picture from above. */
const TAPS = [
  [0, 0],
  [0.42, 0],
  [-0.42, 0],
  [0, 0.42],
  [0, -0.42],
  [0.3, 0.3],
  [-0.3, 0.3],
  [0.3, -0.3],
  [-0.3, -0.3],
] as const;

const countOf = (o: Object3D): number => {
  let n = 0;
  o.traverse((m) => {
    if (m instanceof Mesh) n += (m as Mesh).geometry.index?.count ?? 0;
  });
  return n;
};

/** The meshes of the campus parts below `scene`; of a building its full model. */
export function builtMeshes(scene: Object3D): Mesh[] {
  const out: Mesh[] = [];
  scene.traverse((part) => {
    if (!part.name.startsWith('part:')) return;
    const model = part.children.reduce<Object3D | undefined>(
      (best, c) => (best && countOf(best) >= countOf(c) ? best : c),
      undefined,
    );
    model?.traverse((o) => {
      if (!(o instanceof Mesh)) return;
      const mesh = o as Mesh,
        name = Array.isArray(mesh.material) ? '' : mesh.material.name;
      if (mesh.geometry.index && !HOLES.test(name)) out.push(mesh);
    });
  });
  return out;
}

export class Roofs {
  /** All of them are in the index. */
  ready = false;
  /** Corners of what lies over a head: x y z of three points each. */
  private readonly cells = new Map<number, Float32Array>();
  private readonly lists = new Map<number, number[]>();
  private readonly work: Generator<void, void>;

  constructor(meshes: readonly Mesh[]) {
    this.work = this.sort(meshes);
  }

  get size() {
    let n = 0;
    for (const c of this.cells.values()) n += c.length;
    return n;
  }

  /** A part of the sorting; call it every frame until `ready`. */
  step(): void {
    if (!this.ready && this.work.next().done) this.ready = true;
  }

  private *sort(meshes: readonly Mesh[]): Generator<void, void> {
    const box = new Box3(),
      p = [new Vector3(), new Vector3(), new Vector3()] as const;
    let done = 0;
    for (const mesh of meshes) {
      mesh.updateWorldMatrix(true, false);
      const g = mesh.geometry,
        at = g.getAttribute('position') as BufferAttribute,
        index = g.index!;
      if (!g.boundingBox) g.computeBoundingBox();
      if (box.copy(g.boundingBox!).applyMatrix4(mesh.matrixWorld).max.y < LOW)
        continue;
      for (let i = 0; i + 2 < index.count; i += 3) {
        if (++done % SLICE === 0) yield;
        for (let k = 0; k < 3; k += 1)
          p[k]!.fromBufferAttribute(at, index.getX(i + k)).applyMatrix4(
            mesh.matrixWorld,
          );
        this.add(...p);
      }
    }
    yield;
    // Packed, it takes half the memory.
    for (const [key, list] of this.lists) {
      this.cells.set(key, new Float32Array(list));
      if (this.cells.size % 200 === 0) yield;
    }
    this.lists.clear();
  }

  private add(a: Vector3, b: Vector3, c: Vector3) {
    if (Math.max(a.y, b.y, c.y) < LOW) return;
    // Walls stand upright and cover nothing.
    const flat = (b.x - a.x) * (c.z - a.z) - (b.z - a.z) * (c.x - a.x);
    if (Math.abs(flat) < 1e-5) return;
    const x1 = Math.floor(Math.max(a.x, b.x, c.x) / CELL),
      z1 = Math.floor(Math.max(a.z, b.z, c.z) / CELL);
    for (let x = Math.floor(Math.min(a.x, b.x, c.x) / CELL); x <= x1; x += 1)
      for (let z = Math.floor(Math.min(a.z, b.z, c.z) / CELL); z <= z1; z++) {
        const key = keyOf(x, z);
        let list = this.lists.get(key);
        if (!list) this.lists.set(key, (list = []));
        list.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z);
      }
  }

  /** Is anything built over the point (x, z), higher than y? */
  private covered(x: number, z: number, y: number): boolean {
    const t = this.cells.get(keyOf(Math.floor(x / CELL), Math.floor(z / CELL)));
    if (!t) return false;
    for (let i = 0; i < t.length; i += 9) {
      const ax = t[i]! - x,
        az = t[i + 2]! - z,
        bx = t[i + 3]! - x,
        bz = t[i + 5]! - z,
        cx = t[i + 6]! - x,
        cz = t[i + 8]! - z;
      const u = bx * cz - bz * cx,
        v = cx * az - cz * ax,
        w = ax * bz - az * bx;
      if ((u < 0 || v < 0 || w < 0) && (u > 0 || v > 0 || w > 0)) continue;
      const all = u + v + w;
      if (all === 0) continue;
      if ((t[i + 1]! * u + t[i + 4]! * v + t[i + 7]! * w) / all > y)
        return true;
    }
    return false;
  }

  /** 0 open sky or only a tree .. 1 under a roof, for somebody with the feet there. */
  over(feet: Vec3): number {
    let n = 0;
    for (const [dx, dz] of TAPS)
      if (this.covered(feet[0] + dx, feet[2] + dz, feet[1] + HEAD)) n += 1;
    return n / TAPS.length;
  }
}
const keyOf = (x: number, z: number) => (x + 4096) * 8192 + z + 4096;
