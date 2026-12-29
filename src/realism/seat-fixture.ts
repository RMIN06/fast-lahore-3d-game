import { readFileSync } from 'node:fs';
import { openModel } from '../../scripts/model-file.mjs';

// Test helper: the triangles of a finished model file, to measure where a seat
// really is instead of believing a table.

/** Corner points of all triangles (x, y, z, nine numbers each) by the name of the node. */
export async function trianglesOf(
  name: string,
  wanted: (node: string) => boolean = () => true,
): Promise<Map<string, Float32Array>> {
  const model = await openModel(
    readFileSync(new URL(`../../public/world/${name}.glb`, import.meta.url)),
  );
  const out = new Map<string, Float32Array>();
  for (const node of model.json.nodes) {
    const called = node.name ?? '';
    if (node.mesh === undefined || !wanted(called)) continue;
    const points: number[] = [];
    for (const primitive of model.json.meshes[node.mesh]!.primitives) {
      const { index, attributes } = model.mesh(primitive),
        at = attributes.POSITION!.values;
      for (const corner of index)
        for (let k = 0; k < 3; k += 1) points.push(at[corner * 3 + k]!);
    }
    out.set(called, Float32Array.from(points));
  }
  return out;
}

/** The highest surface at (x, z) that is lower than `below`; undefined where there is none. */
export function topAt(
  t: ArrayLike<number>,
  x: number,
  z: number,
  below: number,
): number | undefined {
  let best: number | undefined;
  for (let i = 0; i < t.length; i += 9) {
    const ax = t[i]! - x,
      az = t[i + 2]! - z,
      bx = t[i + 3]! - x,
      bz = t[i + 5]! - z,
      cx = t[i + 6]! - x,
      cz = t[i + 8]! - z;
    const u = bx * cz - cx * bz,
      v = cx * az - ax * cz,
      w = ax * bz - bx * az;
    if (Math.min(u, v, w) < 0 && Math.max(u, v, w) > 0) continue;
    const sum = u + v + w;
    if (Math.abs(sum) < 1e-9) continue;
    const y = (u * t[i + 1]! + v * t[i + 4]! + w * t[i + 7]!) / sum;
    if (y < below && (best === undefined || y > best)) best = y;
  }
  return best;
}
