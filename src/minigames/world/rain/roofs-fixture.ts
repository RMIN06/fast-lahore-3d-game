import { readFileSync } from 'node:fs';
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
import { openModel } from '../../../../scripts/model-file.mjs';
import { PARTS } from '../../../realism/parts';

// Test helper: the finished models of the campus as the game has them in its
// scene, read without a browser.

/** One part (public/world/<name>.glb) under the name it has in the game. */
async function partOf(name: string): Promise<Group> {
  const file = await openModel(
      readFileSync(
        new URL(`../../../../public/world/${name}.glb`, import.meta.url),
      ),
    ),
    gltf = file.json,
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
    for (const primitive of n.mesh === undefined
      ? []
      : gltf.meshes[n.mesh]!.primitives) {
      const { index, attributes } = file.mesh(primitive),
        g = new BufferGeometry();
      g.setAttribute(
        'position',
        new BufferAttribute(attributes.POSITION!.values, 3),
      );
      g.setIndex(new BufferAttribute(index, 1));
      const out = new Mesh(
        g,
        new MeshBasicMaterial({
          name: gltf.materials[primitive.material ?? -1]?.name ?? '',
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
  world.add(...(await Promise.all(PARTS.map(partOf))));
  return world;
}
