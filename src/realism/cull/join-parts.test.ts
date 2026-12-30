import * as THREE from 'three';
import { expect, test } from 'vitest';
import { atOnce } from '../../systems/slices';
import { joinParts } from './join-parts';

test('the same material of all parts in one mesh, in the same places', () => {
  const brick = new THREE.MeshStandardMaterial({ name: 'brick' }),
    white = new THREE.MeshStandardMaterial({ name: 'white' }),
    net = new THREE.MeshStandardMaterial({ name: 'veil', transparent: true });
  const part = (x: number) => {
    const g = new THREE.Group();
    for (const m of [brick, white, net]) {
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(2, 2, 2), m);
      mesh.castShadow = m === brick;
      mesh.position.x = x;
      g.add(mesh);
    }
    return g;
  };
  const a = part(-10),
    b = part(30),
    { children } = atOnce(joinParts([a, b]));
  expect(children).toHaveLength(1);
  const one = children[0] as THREE.Mesh;
  expect(one.material).toBe(brick);
  expect(one.castShadow).toBe(true);
  expect(one.geometry.index!.count).toBe(72);
  one.geometry.computeBoundingBox();
  expect(one.geometry.boundingBox!.min.x).toBeCloseTo(-11);
  expect(one.geometry.boundingBox!.max.x).toBeCloseTo(31);
  // The old ones are there for whoever reads their shape, but nobody draws them.
  const drawn = (g: THREE.Group) =>
    g.children
      .filter((o) => o.layers.test(new THREE.Layers()))
      .map((o) => ((o as THREE.Mesh).material as THREE.Material).name);
  expect(drawn(a)).toEqual(['white', 'veil']);
  expect(a.children.every((o) => o.visible)).toBe(true);
});
