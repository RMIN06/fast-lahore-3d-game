import { Group, Mesh } from 'three';
import type { BufferGeometry, Material } from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { ALONE } from '../plain';

/**
 * Garden, cafe, roads and sports ground share most of their materials: brick, concrete, lamps,
 * all plain colours. What looks the same becomes one mesh across all of them, which is then drawn
 * in pieces (pieces.ts): one draw call for each material instead of one for each part. The meshes
 * of the parts stay where they are, for whoever reads their shape, but are on no layer: nobody
 * draws them.
 */

/** May not be joined: games take pieces out of these by their name, and cars break the glass. */
const OWN = (name: string) =>
  ALONE.has(name) || /^(glass|window|door|signs)/.test(name);

/** Two meshes go together if all of this is the same. */
function kindOf(mesh: Mesh): string {
  const g = mesh.geometry as BufferGeometry,
    { uuid } = mesh.material as Material;
  return [
    uuid,
    mesh.castShadow,
    mesh.receiveShadow,
    mesh.renderOrder,
    ...Object.entries(g.attributes)
      .map(
        ([name, a]) =>
          `${name}:${a.itemSize}:${a.normalized}:${a.array.constructor.name}`,
      )
      .sort(),
  ].join();
}

/** Joins the meshes below these groups; the pictures stay the same. In steps, it takes a moment. */
export function* joinParts(
  parts: readonly Group[],
): Generator<undefined, Group> {
  const group = new Group(),
    kinds = new Map<string, Mesh[]>();
  group.name = 'joined-parts';
  for (const part of parts) {
    part.updateMatrixWorld(true);
    part.traverse((o) => {
      if (!(o instanceof Mesh)) return;
      const mesh = o as Mesh,
        material = mesh.material as Material;
      if (
        Array.isArray(material) ||
        material.transparent ||
        OWN(material.name) ||
        !mesh.geometry.index ||
        !mesh.visible
      )
        return;
      const kind = kindOf(mesh),
        list = kinds.get(kind);
      if (list) list.push(mesh);
      else kinds.set(kind, [mesh]);
    });
  }
  for (const list of kinds.values()) {
    if (list.length < 2) continue;
    const copies = list.map((m) =>
      m.geometry.clone().applyMatrix4(m.matrixWorld),
    );
    yield;
    const geometry = mergeGeometries(copies),
      one = list[0]!,
      mesh = new Mesh(geometry, one.material);
    mesh.name = `joined:${(one.material as Material).name}`;
    mesh.castShadow = one.castShadow;
    mesh.receiveShadow = one.receiveShadow;
    mesh.renderOrder = one.renderOrder;
    mesh.matrixAutoUpdate = false;
    group.add(mesh);
    for (const m of list) m.layers.disableAll();
    yield;
  }
  return group;
}
