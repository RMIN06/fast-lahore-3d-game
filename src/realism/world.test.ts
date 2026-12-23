import { Group, Object3D } from 'three';
import { expect, test } from 'vitest';
import { swingGate } from './world';

test('a gate swings open and shut and stops exactly at its ends', () => {
  const group = new Group(),
    l = new Object3D(),
    r = new Object3D();
  l.name = 'leaf_l';
  r.name = 'leaf_r';
  group.add(l, r);
  const gate = { id: 'G', group, open: [1.6, -1.6] as const };
  swingGate(gate, true, 1);
  expect(l.rotation.y).toBeCloseTo(0.6);
  expect(r.rotation.y).toBeCloseTo(-0.6);
  for (let i = 0; i < 5; i++) swingGate(gate, true, 1);
  expect([l.rotation.y, r.rotation.y]).toEqual([1.6, -1.6]);
  for (let i = 0; i < 5; i++) swingGate(gate, false, 1);
  expect([l.rotation.y, r.rotation.y]).toEqual([0, 0]);
});
