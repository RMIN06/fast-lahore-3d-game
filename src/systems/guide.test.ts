import { expect, test } from 'vitest';
import { marksAhead, metresLeft, metresText, nearestOn } from './guide';
import type { Point } from './guide';

const way: Point[] = [
  [0, 0, 0],
  [10, 0, 0],
  [10, 0, 20],
];

test('what is left gets shorter along the way', () => {
  expect(metresLeft(way, [0, 0, 0])).toBeCloseTo(30);
  expect(metresLeft(way, [4, 0, 1])).toBeCloseTo(26);
  expect(metresLeft(way, [11, 0, 15])).toBeCloseTo(5);
  expect(metresLeft([[1, 0, 1]], [0, 0, 0])).toBe(0);
});

test('a way on another floor does not count as near', () => {
  const up: Point[] = [
    [0, 7, 0],
    [10, 7, 0],
    [10, 0, 0],
    [20, 0, 0],
  ];
  expect(nearestOn(up, [2, 0, 0]).leg).toBeGreaterThan(0);
});

test('marks lie ahead, evenly, and turn with the way', () => {
  const out = new Float32Array(4 * 40);
  const n = marksAhead(way, [2, 0, 0.5], out, { step: 2, skip: 2 });
  expect(n).toBe(13);
  expect([out[0], out[2]]).toEqual([4, 0]);
  // Past the corner they go south.
  expect(out[4 * (n - 1)]).toBeCloseTo(10);
  expect(out[4 * (n - 1) + 2]).toBeCloseTo(18);
  expect(Math.abs(out[4 * (n - 1) + 3]!)).toBeCloseTo(Math.PI);
  // Never more than there is room for.
  expect(marksAhead(way, [0, 0, 0], new Float32Array(8), { step: 1 })).toBe(2);
});

test('distances read calmly', () => {
  expect(metresText(0.2)).toBe('1 m');
  expect(metresText(12.4)).toBe('12 m');
  expect(metresText(83)).toBe('85 m');
});
