import { readFileSync } from 'node:fs';
import draco3d from 'draco3d';
import {
  BufferAttribute,
  BufferGeometry,
  Group,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  Quaternion,
  Vector3,
} from 'three';
import { readGlb } from '../../../realism/people-clips';
import { PARTS } from '../../../realism/parts';

// Test helper: the finished models of the campus as the game has them in its
// scene, read without a browser.

interface Gltf {
  scenes: { nodes: number[] }[];
  nodes: {
    mesh?: number;
    children?: number[];
    matrix?: number[];
    translation?: number[];
    rotation?: number[];
    scale?: number[];
  }[];
  meshes: {
    primitives: {
      material?: number;
      extensions: {
        KHR_draco_mesh_compression: {
          bufferView: number;
          attributes: { POSITION: number };
        };
      };
    }[];
  }[];
  bufferViews: { byteOffset?: number; byteLength: number }[];
  materials: { name: string }[];
}

/** One part (public/world/<name>.glb) under the name it has in the game. */
async function partOf(name: string): Promise<Group> {
  const draco = await draco3d.createDecoderModule({});
  const b = readFileSync(
    new URL(`../../../../public/world/${name}.glb`, import.meta.url),
  );
  const file = b.buffer.slice(
    b.byteOffset,
    b.byteOffset + b.byteLength,
  ) as ArrayBuffer;
  const { json, bin } = readGlb(file),
    gltf = json as Gltf,
    decoder = new draco.Decoder(),
    model = new Group();
  const visit = (index: number, parent: Matrix4) => {
    const n = gltf.nodes[index]!;
    const own = n.matrix
      ? new Matrix4().fromArray(n.matrix)
      : new Matrix4().compose(
          new Vector3().fromArray(n.translation ?? [0, 0, 0]),
          new Quaternion().fromArray(n.rotation ?? [0, 0, 0, 1]),
          new Vector3().fromArray(n.scale ?? [1, 1, 1]),
        );
    const world = parent.clone().multiply(own);
    for (const { extensions, material } of n.mesh === undefined
      ? []
      : gltf.meshes[n.mesh]!.primitives) {
      const packed = extensions.KHR_draco_mesh_compression,
        view = gltf.bufferViews[packed.bufferView]!,
        buffer = new draco.DecoderBuffer(),
        mesh = new draco.Mesh();
      buffer.Init(
        new Int8Array(file, bin + (view.byteOffset ?? 0), view.byteLength),
        view.byteLength,
      );
      decoder.DecodeBufferToMesh(buffer, mesh);
      const values = new draco.DracoFloat32Array();
      decoder.GetAttributeFloatForAllPoints(
        mesh,
        decoder.GetAttributeByUniqueId(mesh, packed.attributes.POSITION),
        values,
      );
      const position = new Float32Array(mesh.num_points() * 3).map((_, i) =>
          values.GetValue(i),
        ),
        corners = new Uint32Array(mesh.num_faces() * 3),
        face = new draco.DracoInt32Array();
      for (let f = 0; f < mesh.num_faces(); f += 1) {
        decoder.GetFaceFromMesh(mesh, f, face);
        for (let k = 0; k < 3; k += 1) corners[f * 3 + k] = face.GetValue(k);
      }
      const g = new BufferGeometry();
      g.setAttribute('position', new BufferAttribute(position, 3));
      g.setIndex(new BufferAttribute(corners, 1));
      const out = new Mesh(
        g,
        new MeshBasicMaterial({
          name: gltf.materials[material ?? -1]?.name ?? '',
        }),
      );
      out.applyMatrix4(world);
      model.add(out);
    }
    for (const c of n.children ?? []) visit(c, world);
  };
  for (const n of gltf.scenes[0]!.nodes) visit(n, new Matrix4());
  const part = new Group();
  part.name = `part:${name}`;
  part.add(model);
  return part;
}

/** Everything built, without a plant. */
export async function builtCampus(): Promise<Group> {
  const world = new Group();
  world.name = 'realistic-world';
  world.add(
    ...(await Promise.all(
      PARTS.filter((name) => name !== 'green').map(partOf), // only plants
    )),
  );
  return world;
}
