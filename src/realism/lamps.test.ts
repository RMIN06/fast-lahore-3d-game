import { Vector3, Vector4 } from 'three';
import { expect, test } from 'vitest';
import { mergeLamps, nearestLamps } from './lamps';

const slots = () => Array.from({ length: 2 }, () => new Vector4());

test('the two globes of a post become one light', () => {
  expect(
    mergeLamps([
      [0, 3, 0],
      [0.84, 3, 0],
      [10, 3, 0],
    ]),
  ).toEqual([
    [0.42, 3, 0],
    [10, 3, 0],
  ]);
});

test('nearest lamps fill the slots; the last one fades before it is swapped', () => {
  const s = slots();
  nearestLamps(
    [
      [30, 3, 0],
      [2, 3, 0],
      [31, 3, 0],
    ],
    new Vector3(),
    1,
    s,
  );
  expect(s[0]!.toArray()).toEqual([2, 3, 0, 1]);
  expect(s[1]!.x).toBe(30);
  expect(s[1]!.w).toBeLessThan(0.2);
});

test('by day every slot is off', () => {
  const s = slots();
  nearestLamps([[2, 3, 0]], new Vector3(), 0, s);
  expect(s.every((v) => v.w === 0)).toBe(true);
});
