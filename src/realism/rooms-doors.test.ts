import { Frustum, Matrix4, PerspectiveCamera } from 'three';
import { expect, test } from 'vitest';
import type { InteriorLayout } from '../systems/interior';
import { hallDoors, halls, seesHall, setHallSeen } from './rooms-doors';

// One door in a south wall at z = 0: the passage behind it runs north, to negative z.
const layout = {
  ground: 0.45,
  frame: { origin: [0, 0], u: [1, 0], v: [0, 1] },
  doors: [
    {
      position: [0, 0],
      width: 3,
      height: 3,
      vestibule: { u0: -1.5, u1: 1.5, v0: -4, v1: 0 },
    },
  ],
} as unknown as InteriorLayout;
const doors = hallDoors(layout);

const looking = (from: [number, number], to: [number, number]) => {
  const c = new PerspectiveCamera(60, 16 / 9, 0.1, 500);
  c.position.set(from[0], 1.7, from[1]);
  c.lookAt(to[0], 1.7, to[1]);
  c.updateMatrixWorld();
  const view = new Frustum().setFromProjectionMatrix(
    new Matrix4().multiplyMatrices(c.projectionMatrix, c.matrixWorldInverse),
  );
  return seesHall(doors, c.position, view);
};

test('the door faces away from its passage', () => {
  expect(doors[0]!.out[0]).toBeCloseTo(0);
  expect(doors[0]!.out[1]).toBeCloseTo(1);
});

test('a hall shows only from the front and with the door in view', () => {
  expect(looking([0, 40], [0, 0])).toBe(true);
  expect(looking([0, 40], [0, 80])).toBe(false); // looking away
  expect(looking([0, -40], [0, 0])).toBe(false); // behind the building
  expect(looking([2, 3], [2, 50])).toBe(true); // on the doorstep: never switch it off
});

test('the version only goes up when something changes', () => {
  const before = halls.version;
  setHallSeen('Z', true);
  setHallSeen('Z', true);
  expect(halls.version).toBe(before + 1);
  // From a terrace one looks into another floor.
  setHallSeen('Z', true, 'Z:1');
  expect(halls.seen.get('Z')).toBe('Z:1');
  expect(halls.version).toBe(before + 2);
  setHallSeen('Z', false);
  expect(halls.seen.has('Z')).toBe(false);
});
