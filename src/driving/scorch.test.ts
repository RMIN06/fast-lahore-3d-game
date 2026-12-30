import * as THREE from 'three';
import { afterEach, describe, expect, test } from 'vitest';
import { driveEvents } from './events';
import type { DrivePart, DriveView } from './parts';
import { FADES, facesRound, REACH, scorch, STAYS } from './scorch';

const wall = (x: number, turn: number, name = 'plain') => {
  const m = new THREE.Mesh(
    new THREE.PlaneGeometry(4, 3),
    new THREE.MeshStandardMaterial({ name }),
  );
  m.position.set(x, 1.5, 0);
  m.rotation.y = turn;
  m.updateMatrixWorld(true);
  return m;
};
const all = (meshes: THREE.Mesh[]) => {
  const work = facesRound(meshes, 0, 0.5, 0);
  let step = work.next();
  while (!step.done) step = work.next();
  return step.value;
};

describe('soot of a blast', () => {
  test('lies on faces that look at it, not on their backs and not far away', () => {
    const facing = -Math.PI / 2;
    expect(all([wall(2, facing)])).toHaveLength(18);
    expect(all([wall(2, -facing)])).toHaveLength(0);
    expect(all([wall(REACH + 1, facing)])).toHaveLength(0);
  });

  let part: DrivePart | undefined;
  afterEach(() => part?.dispose());

  test('comes with a blast, also that of a friend, and goes by itself', () => {
    const scene = new THREE.Scene(),
      world = new THREE.Group(),
      root = new THREE.Group();
    world.name = 'realistic-world';
    const undrawn = wall(2, -Math.PI / 2);
    undrawn.layers.disableAll();
    world.add(wall(2, -Math.PI / 2), undrawn, wall(2.1, -Math.PI / 2, 'glass'));
    scene.add(world, root);
    scene.updateMatrixWorld(true);
    part = scorch({ effects: { root } } as unknown as DriveView);
    driveEvents.blast({
      x: 0,
      y: 0,
      z: 0,
      radius: 6,
      vehicle: 'a',
      told: true,
    });
    for (let i = 0; i < 20; i += 1) part.update(0.05, {} as DriveView);
    const marks = root.getObjectByName('scorch')!;
    expect(marks.children).toHaveLength(1);
    const soot = marks.children[0] as THREE.Mesh;
    expect(soot.geometry.getAttribute('position').count).toBe(6);
    part.home('a');
    expect(marks.children).toHaveLength(1);
    part.update(STAYS + FADES, {} as DriveView);
    expect(marks.children).toHaveLength(0);
  });
});
