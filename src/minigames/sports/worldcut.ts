import { BufferAttribute, Mesh, Vector3 } from 'three';
import type { BufferGeometry, Material, Object3D } from 'three';

// The campus already shows still stumps, goal nets, a hoop ring and badminton
// nets. During a game the moving ones stand in exactly the same place, so the
// still ones are left out of the picture and put back afterwards. Only the
// list of drawn triangles is swapped; nothing of the world is changed.

export interface CutBox {
  /** World centre, half sizes along `u` (level unit direction), up, across. */
  center: readonly [number, number, number];
  u: readonly [number, number];
  half: readonly [number, number, number];
}

const NAME = 'sportCuts';
type Cuts = Map<string, BufferAttribute>;

const a = new Vector3(),
  b = new Vector3(),
  c = new Vector3();

const inside = (p: Vector3, x: CutBox) => {
  const dx = p.x - x.center[0],
    dz = p.z - x.center[2];
  return (
    Math.abs(dx * x.u[0] + dz * x.u[1]) <= x.half[0] &&
    Math.abs(p.y - x.center[1]) <= x.half[1] &&
    Math.abs(-dx * x.u[1] + dz * x.u[0]) <= x.half[2]
  );
};

function without(
  mesh: Mesh,
  boxes: readonly CutBox[],
): BufferAttribute | undefined {
  const g: BufferGeometry = mesh.geometry;
  const index = g.index,
    pos = g.getAttribute('position');
  if (!index || !pos) return undefined;
  mesh.updateWorldMatrix(true, false);
  const kept = new (pos.count > 65535 ? Uint32Array : Uint16Array)(index.count);
  let n = 0;
  for (let i = 0; i < index.count; i += 3) {
    const i0 = index.getX(i),
      i1 = index.getX(i + 1),
      i2 = index.getX(i + 2);
    a.fromBufferAttribute(pos, i0).applyMatrix4(mesh.matrixWorld);
    b.fromBufferAttribute(pos, i1).applyMatrix4(mesh.matrixWorld);
    c.fromBufferAttribute(pos, i2).applyMatrix4(mesh.matrixWorld);
    // Whole triangles only: every corner inside the same box.
    if (boxes.some((x) => inside(a, x) && inside(b, x) && inside(c, x)))
      continue;
    kept[n] = i0;
    kept[n + 1] = i1;
    kept[n + 2] = i2;
    n += 3;
  }
  if (n === index.count) return undefined;
  return new BufferAttribute(kept.slice(0, n), 1);
}

/**
 * Leaves the drawn pieces of `part` made of `materials` inside the boxes out
 * of the picture. Returns the function that puts them back. Does nothing when
 * the part is not loaded (tests, low quality, a rebuilt world).
 */
export function cutWorld(
  from: Object3D,
  part: string,
  materials: readonly string[],
  boxes: readonly CutBox[],
  key: string,
): { restore: () => void; triangles: number } {
  let root = from;
  while (root.parent) root = root.parent;
  const group = root.getObjectByName(`part:${part}`);
  const undo: (() => void)[] = [];
  let triangles = 0;
  group?.traverse((o) => {
    if (!(o instanceof Mesh)) return;
    if (!materials.includes((o.material as Material).name)) return;
    const g = o.geometry as BufferGeometry;
    const full = g.index;
    if (!full) return;
    // Worked out once per campus load, then kept with the geometry.
    const cuts = (g.userData[NAME] ??= new Map()) as Cuts;
    let cut = cuts.get(key);
    if (!cut) {
      cut = without(o, boxes);
      if (!cut) return;
      cuts.set(key, cut);
    }
    triangles += (full.count - cut.count) / 3;
    g.setIndex(cut);
    undo.push(() => {
      if (g.index === cut) g.setIndex(full);
    });
  });
  return {
    triangles,
    restore: () => {
      for (const fn of undo) fn();
      undo.length = 0;
    },
  };
}
