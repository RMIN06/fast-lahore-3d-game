import { readFile } from 'node:fs/promises';
import type { P2 } from '../src/realism/manifest';
import { openModel } from './model-file.mjs';

// Node only: the ground faces of a finished part, read from its .glb, so the
// walking map always follows the pictures (new paths need no second list).

/** One upward face near the ground: material name, corners, their heights and the mean height. */
export interface GroundFace {
  material: string;
  points: [P2, P2, P2];
  heights: [number, number, number];
  y: number;
}

/** Faces that look up and lie between `low` and `high` metres. */
export async function groundFaces(
  file: URL,
  low = -0.5,
  high = 0.5,
): Promise<GroundFace[]> {
  const model = await openModel(await readFile(file)),
    gltf = model.json;
  const faces: GroundFace[] = [];
  for (const node of gltf.nodes) {
    if (node.mesh === undefined) continue;
    if (node.rotation || node.scale)
      throw new Error(`${file.pathname}: turned or scaled node`);
    const [tx = 0, ty = 0, tz = 0] = node.translation ?? [];
    for (const primitive of gltf.meshes[node.mesh]!.primitives) {
      if (primitive.material === undefined) continue;
      const material = gltf.materials[primitive.material]!.name;
      const { index, attributes } = model.mesh(primitive),
        values = attributes.POSITION!.values;
      const at = (i: number) => [
        values[i * 3]! + tx,
        values[i * 3 + 1]! + ty,
        values[i * 3 + 2]! + tz,
      ];
      for (let f = 0; f < index.length; f += 3) {
        const [a, b, c] = [0, 1, 2].map((k) => at(index[f + k]!));
        const y = (a![1]! + b![1]! + c![1]!) / 3;
        if (y < low || y > high) continue;
        const u = [0, 1, 2].map((k) => b![k]! - a![k]!),
          v = [0, 1, 2].map((k) => c![k]! - a![k]!);
        const nx = u[1]! * v[2]! - u[2]! * v[1]!,
          ny = u[2]! * v[0]! - u[0]! * v[2]!,
          nz = u[0]! * v[1]! - u[1]! * v[0]!;
        if (ny <= 0.8 * Math.hypot(nx, ny, nz)) continue;
        faces.push({
          material,
          points: [a!, b!, c!].map(
            (p) => [p[0]!, p[2]!] as P2,
          ) as GroundFace['points'],
          heights: [a![1]!, b![1]!, c![1]!],
          y,
        });
      }
    }
  }
  return faces;
}
