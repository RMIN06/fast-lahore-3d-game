import { Mesh, Vector3 } from 'three';
import type {
  BufferAttribute,
  BufferGeometry,
  Material,
  Object3D,
} from 'three';
import type { Pieces } from '../../realism/cull/pieces';
import { lifted } from '../../realism/lift';

// The campus already shows still stumps, goal nets, a hoop ring and badminton
// nets. During a game the moving ones stand in exactly the same place, so the
// still ones are left out of the picture and put back afterwards. Only the
// list of drawn triangles is written to; no corner of the world is moved.

export interface CutBox {
  /** World centre, half sizes along `u` (level unit direction), up, across. */
  center: readonly [number, number, number];
  u: readonly [number, number];
  half: readonly [number, number, number];
}

const NAME = 'sportCuts';
type Cuts = Map<string, Cut>;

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

/** Corners of a triangle that is cut out: all one, so nothing of it is drawn. */
interface Cut {
  /** The order of the list for which it was worked out (cull/pieces.ts puts it in another). */
  pieces: Pieces | undefined;
  /** First corner of each triangle in the list, and its three corners. */
  at: Uint32Array;
  corners: Uint32Array;
}

/** Does this piece of the mesh reach near any of the boxes? */
const reaches = (
  { boxes: all }: Pieces,
  i: number,
  boxes: readonly CutBox[],
): boolean =>
  boxes.some(({ center: [x, y, z], half }) => {
    const r = Math.hypot(half[0], half[2]),
      k = i * 6;
    return (
      all[k]! <= x + r &&
      all[k + 3]! >= x - r &&
      all[k + 1]! <= y + half[1] &&
      all[k + 4]! >= y - half[1] &&
      all[k + 2]! <= z + r &&
      all[k + 5]! >= z - r
    );
  });

/** The triangles of a mesh inside the boxes. */
function find(mesh: Mesh, boxes: readonly CutBox[]): Cut {
  const g: BufferGeometry = mesh.geometry;
  const index = g.index!,
    pos = g.getAttribute('position'),
    pieces = g.userData.pieces as Pieces | undefined;
  mesh.updateWorldMatrix(true, false);
  const at: number[] = [],
    corners: number[] = [];
  const look = (from: number, to: number) => {
    for (let i = from; i < to; i += 3) {
      const i0 = index.getX(i),
        i1 = index.getX(i + 1),
        i2 = index.getX(i + 2);
      if (i0 === i1 && i1 === i2) continue; // out already
      a.fromBufferAttribute(pos, i0).applyMatrix4(mesh.matrixWorld);
      b.fromBufferAttribute(pos, i1).applyMatrix4(mesh.matrixWorld);
      c.fromBufferAttribute(pos, i2).applyMatrix4(mesh.matrixWorld);
      // Whole triangles only: every corner inside the same box.
      if (!boxes.some((x) => inside(a, x) && inside(b, x) && inside(c, x)))
        continue;
      at.push(i);
      corners.push(i0, i1, i2);
    }
  };
  if (!pieces) look(0, index.count);
  else
    for (let i = 0; i + 1 < pieces.starts.length; i += 1)
      if (reaches(pieces, i, boxes))
        look(pieces.starts[i]!, pieces.starts[i + 1]!);
  return {
    pieces,
    at: Uint32Array.from(at),
    corners: Uint32Array.from(corners),
  };
}

/** Takes the triangles out of the list, or puts them back; the list keeps its length and its pieces. */
function write(index: BufferAttribute, { at, corners }: Cut, out: boolean) {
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
  // A pole that a car has bent goes back to its place first.
  for (const back of lifted) back();
  let root = from;
  while (root.parent) root = root.parent;
  const undo: (() => void)[] = [];
  let triangles = 0;
  // What several parts have in common is drawn by one mesh for all (cull/join-parts.ts).
  for (const name of [`part:${part}`, 'joined-parts'])
    root.getObjectByName(name)?.traverse((o) => {
      if (!(o instanceof Mesh) || !o.layers.mask) return;
      if (!materials.includes((o.material as Material).name)) return;
      const g = o.geometry as BufferGeometry;
      const { index } = g;
      if (!index) return;
      // Worked out once per campus load, then kept with the geometry.
      const cuts = (g.userData[NAME] ??= new Map()) as Cuts;
      let cut = cuts.get(key);
      if (!cut || cut.pieces !== g.userData.pieces)
        cuts.set(key, (cut = find(o as Mesh, boxes)));
      if (!cut.at.length) return;
      const mine = cut;
      triangles += mine.at.length;
      write(index, mine, true);
      undo.push(() => write(index, mine, false));
    });
  return {
    triangles,
    restore: () => {
      for (const fn of undo) fn();
      undo.length = 0;
    },
  };
}
