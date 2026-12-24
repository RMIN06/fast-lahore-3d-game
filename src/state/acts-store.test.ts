import { afterEach, expect, test } from 'vitest';
import { drawnPeople, playerTalksAt, talkedAt } from './acts-store';

const person = (id: string, x: number, z: number, y = 0) => ({
  id,
  body: 'male' as const,
  state: 'idle',
  position: [x, y, z] as const,
  yaw: 0,
  distance: Math.hypot(x, z),
});
afterEach(() => {
  talkedAt.clear();
  drawnPeople.list = () => [];
});

test('at a counter the staff answer, not the customers in the queue', () => {
  drawnPeople.list = () => [
    person('same-spot', 0, 0),
    person('beside', 0.9, 0),
    person('behind', 0, 1.1),
    person('upstairs', 0, -1, 4),
    person('cafe-1', 0.8, -1.9),
    person('further', 0, -2.6),
  ];
  playerTalksAt([0, 0, 0], 0); // yaw 0 looks along -z
  expect([...talkedAt.keys()]).toEqual(['cafe-1']);
  talkedAt.clear();
  playerTalksAt([0, 0, 0], -Math.PI / 2); // to the right, +x
  expect([...talkedAt.keys()]).toEqual(['beside']);
});

test('nobody in front, nobody answers', () => {
  drawnPeople.list = () => [person('behind', 0, 1.1), person('far', 0, -4)];
  playerTalksAt([0, 0, 0], 0);
  expect(talkedAt.size).toBe(0);
});
