import { expect, test } from 'vitest';
import type { Fixture } from '../../systems/fixtures';
import { feetOnMat } from '../../systems/npc-prayer';
import { givesWay } from './seat';

const chair = {
  kind: 'seat',
  position: [10, 1, 5],
  yaw: 0,
} as unknown as Fixture;
const on = { x: 10, y: 1, z: 5, state: 'sit' } as const;

test('of two on one chair only the one with the higher number stands up', () => {
  expect(givesWay('p10', 'p9', chair, on)).toBe(true);
  expect(givesWay('p9', 'p10', chair, on)).toBe(false);
});

test('a neighbour, a floor above and somebody who only stands there are no reason', () => {
  expect(givesWay('p2', 'p1', chair, { ...on, x: 10.6 })).toBe(false);
  expect(givesWay('p2', 'p1', chair, { ...on, y: 5 })).toBe(false);
  expect(givesWay('p2', 'p1', chair, { ...on, state: 'idle' })).toBe(false);
});

test('one mat is for one person', () => {
  const mat = { ...chair, kind: 'prayer' } as Fixture;
  const [x, y, z] = feetOnMat(mat);
  expect(givesWay('p2', 'p1', mat, { x, y, z, state: 'pray' })).toBe(true);
});
