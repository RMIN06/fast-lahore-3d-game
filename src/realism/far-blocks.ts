import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

/**
 * The light models of all buildings in one mesh per material. Seen from far they stand
 * next to each other in nearly every picture, with five or six draw calls each; joined
 * they need six together. Which of them show is a matter of the index alone, and that
 * changes only when a building swaps between its two models.
 */
export interface FarBlocks {
  group: THREE.Group;
  /** Shows the light models of these buildings and of no others. */
  show: (names: ReadonlySet<string>) => void;
}

export function joinFar(
  models: ReadonlyMap<string, THREE.Object3D>,
): FarBlocks {
  const group = new THREE.Group();
  group.name = 'far-blocks';
  const byMaterial = new Map<
    THREE.Material,
    { name: string; mesh: THREE.Mesh }[]
  >();
  for (const [name, model] of models) {
    model.updateMatrixWorld(true);
    model.traverse((o) => {
      if (!(o instanceof THREE.Mesh)) return;
      const mesh = o as THREE.Mesh,
        material = mesh.material as THREE.Material;
      const list = byMaterial.get(material) ?? [];
      list.push({ name, mesh });
      byMaterial.set(material, list);
    });
  }
  const joined = [...byMaterial].map(([material, list]) => {
    const copies = list.map(({ mesh }) =>
      mesh.geometry.clone().applyMatrix4(mesh.matrixWorld),
    );
    // Whole numbers of 32 bits for the index: 65535 corners are not enough for sure.
    const geometry = mergeGeometries(copies);
    const all = Uint32Array.from(geometry.index!.array),
      index = new THREE.BufferAttribute(all.slice(), 1);
    geometry.setIndex(index);
    geometry.computeBoundingSphere();
    let at = 0;
    const pieces = list.map(({ name, mesh }) => {
      const from = at;
      at += mesh.geometry.index!.count;
      return { name, from, to: at };
    });
    copies.forEach((g) => g.dispose());
    const one = list[0]!.mesh,
      mesh = new THREE.Mesh(geometry, material);
    mesh.name = `far:${material.name}`;
    mesh.castShadow = one.castShadow;
    mesh.receiveShadow = one.receiveShadow;
    mesh.renderOrder = one.renderOrder;
    mesh.matrixAutoUpdate = false;
    mesh.visible = false;
    group.add(mesh);
    return { mesh, geometry, index, all, pieces };
  });
  return {
    group,
    show: (names) => {
      for (const { mesh, geometry, index, all, pieces } of joined) {
        let count = 0;
        for (const { name, from, to } of pieces) {
          if (!names.has(name)) continue;
          index.array.set(all.subarray(from, to), count);
          count += to - from;
        }
        geometry.setDrawRange(0, count);
        index.needsUpdate = true;
        mesh.visible = count > 0;
      }
    },
  };
}
