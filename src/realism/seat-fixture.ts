import { readFileSync } from 'node:fs';
import draco3d from 'draco3d';
import { readGlb } from './people-clips';

// Test helper: the triangles of a finished model file, to measure where a seat
// really is instead of believing a table.

interface Gltf {
  nodes: { name: string; mesh?: number }[];
  meshes: {
    primitives: {
      extensions: {
        KHR_draco_mesh_compression: {
          bufferView: number;
          attributes: { POSITION: number };
        };
      };
    }[];
  }[];
  bufferViews: { byteOffset?: number; byteLength: number }[];
}

/** Corner points of all triangles (x, y, z, nine numbers each) by the name of the node. */
export async function trianglesOf(
  name: string,
  wanted: (node: string) => boolean = () => true,
): Promise<Map<string, Float32Array>> {
  const b = readFileSync(
    new URL(`../../public/world/${name}.glb`, import.meta.url),
  );
  const file = b.buffer.slice(
    b.byteOffset,
    b.byteOffset + b.byteLength,
  ) as ArrayBuffer;
  const { json, bin } = readGlb(file);
  const gltf = json as Gltf;
  const draco = await draco3d.createDecoderModule({});
  const decoder = new draco.Decoder();
  const out = new Map<string, Float32Array>();
  for (const node of gltf.nodes) {
    if (node.mesh === undefined || !wanted(node.name)) continue;
    const points: number[] = [];
    for (const { extensions } of gltf.meshes[node.mesh]!.primitives) {
      const packed = extensions.KHR_draco_mesh_compression;
      const view = gltf.bufferViews[packed.bufferView]!;
      const buffer = new draco.DecoderBuffer();
      buffer.Init(
        new Int8Array(file, bin + (view.byteOffset ?? 0), view.byteLength),
        view.byteLength,
      );
      const mesh = new draco.Mesh();
      decoder.DecodeBufferToMesh(buffer, mesh);
      const at = new draco.DracoFloat32Array();
      decoder.GetAttributeFloatForAllPoints(
        mesh,
        decoder.GetAttributeByUniqueId(mesh, packed.attributes.POSITION),
        at,
      );
      const face = new draco.DracoInt32Array();
      for (let f = 0; f < mesh.num_faces(); f += 1) {
        decoder.GetFaceFromMesh(mesh, f, face);
        for (let c = 0; c < 3; c += 1)
          for (let k = 0; k < 3; k += 1)
            points.push(at.GetValue(face.GetValue(c) * 3 + k));
      }
    }
    out.set(node.name, Float32Array.from(points));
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
