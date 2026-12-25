import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import type { P2 } from '../src/realism/manifest';

// Node only: the ground faces of a finished part, read from its .glb, so the
// walking map always follows the pictures (new paths need no second list).

/** One upward face near the ground: material name, corners, their heights and the mean height. */
export interface GroundFace {
  material: string;
  points: [P2, P2, P2];
  heights: [number, number, number];
  y: number;
}

interface Gltf {
  nodes: {
    mesh?: number;
    translation?: number[];
    rotation?: number[];
    scale?: number[];
  }[];
  meshes: {
    primitives: {
      material?: number;
      extensions?: {
        KHR_draco_mesh_compression?: {
          bufferView: number;
          attributes: Record<string, number>;
        };
      };
    }[];
  }[];
  materials: { name: string }[];
  bufferViews: { byteOffset?: number; byteLength: number }[];
}

/* eslint-disable @typescript-eslint/no-explicit-any -- three ships the Draco decoder without types */
let decoder: Promise<any> | undefined;
async function dracoModule(): Promise<any> {
  const source = await readFile(
    new URL('../public/draco/draco_decoder.js', import.meta.url),
    'utf8',
  );
  const shell: { exports: any } = { exports: {} };
  new Function('module', 'exports', 'require', '__dirname', source)(
    shell,
    shell.exports,
    createRequire(import.meta.url),
    '.',
  );
  return new Promise((resolve) => {
    // The module is "thenable": unwrap it so that await does not loop on it.
    shell.exports({
      onModuleLoaded: (draco: any) => {
        resolve({ draco });
      },
    });
  });
}

/** Faces that look up and lie between `low` and `high` metres. */
export async function groundFaces(
  file: URL,
  low = -0.5,
  high = 0.5,
): Promise<GroundFace[]> {
  const bytes = await readFile(file);
  const jsonLength = bytes.readUInt32LE(12);
  const gltf = JSON.parse(
    bytes.subarray(20, 20 + jsonLength).toString('utf8'),
  ) as Gltf;
  const binary = bytes.subarray(20 + jsonLength + 8);
  decoder ??= dracoModule();
  const { draco } = await decoder;
  const faces: GroundFace[] = [];
  for (const node of gltf.nodes) {
    if (node.mesh === undefined) continue;
    if (node.rotation || node.scale)
      throw new Error(`${file.pathname}: turned or scaled node`);
    const [tx = 0, ty = 0, tz = 0] = node.translation ?? [];
    for (const primitive of gltf.meshes[node.mesh]!.primitives) {
      const packed = primitive.extensions?.KHR_draco_mesh_compression;
      if (!packed || primitive.material === undefined) continue;
      const material = gltf.materials[primitive.material]!.name;
      const view = gltf.bufferViews[packed.bufferView]!;
      const start = view.byteOffset ?? 0;
      const data = binary.subarray(start, start + view.byteLength);
      const reader = new draco.Decoder();
      const mesh = new draco.Mesh();
      const status = reader.DecodeArrayToMesh(
        new Int8Array(data),
        data.byteLength,
        mesh,
      );
      if (!status.ok())
        throw new Error(`${file.pathname}: ${status.error_msg()}`);
      const values = new draco.DracoFloat32Array();
      reader.GetAttributeFloatForAllPoints(
        mesh,
        reader.GetAttributeByUniqueId(mesh, packed.attributes.POSITION),
        values,
      );
      const corner = new draco.DracoInt32Array();
      const at = (i: number) => [
        values.GetValue(i * 3) + tx,
        values.GetValue(i * 3 + 1) + ty,
        values.GetValue(i * 3 + 2) + tz,
      ];
      for (let f = 0; f < mesh.num_faces(); f += 1) {
        reader.GetFaceFromMesh(mesh, f, corner);
        const [a, b, c] = [0, 1, 2].map((k) => at(corner.GetValue(k)));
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
      for (const thing of [corner, values, mesh, reader]) draco.destroy(thing);
    }
  }
  return faces;
}
/* eslint-enable @typescript-eslint/no-explicit-any */
