import { expect, test } from 'vitest';
import { cornerFor, mateFor, timeToBall, wayOf } from './control';
import type { Body } from './think';

const man = (a: number, b: number, more: Partial<Body> = {}): Body => ({
  a,
  b,
  va: 0,
  vb: 0,
  team: 0,
  keeper: false,
  you: false,
  ...more,
});
const free = () => 1;

test('the keys mean the same on the screen from both side lines', () => {
  const out = { a: 0, b: 0 };
  expect(wayOf({ forward: 0, right: 1 }, 1, out)).toEqual({ a: 1, b: 0 });
  expect(wayOf({ forward: 0, right: 1 }, -1, out)).toEqual({ a: -1, b: 0 });
  // Up is away from the camera, which stands at +b or at -b.
  expect(wayOf({ forward: 1, right: 0 }, 1, out).b).toBe(-1);
  expect(wayOf({ forward: 1, right: 0 }, -1, out).b).toBe(1);
  const { a, b } = wayOf({ forward: 1, right: 1 }, 1, out);
  expect(Math.hypot(a, b)).toBeCloseTo(1);
  expect(wayOf({ forward: 0, right: 0 }, 1, out)).toEqual({ a: 0, b: 0 });
});

test('the pass goes to the mate nearest to the held direction', () => {
  const men = [
    man(0, 0, { you: true }),
    man(6, 5),
    man(6, -5),
    man(-10, 0, { keeper: true }),
    man(2, 0, { team: 1 }),
  ];
  expect(mateFor(men, 0, 0.7, 0.7, free)).toBe(1);
  expect(mateFor(men, 0, 0.7, -0.7, free)).toBe(2);
  expect(mateFor(men, 0, 0, 1, free)).toBe(1);
  // The own keeper only when you point at him.
  expect(mateFor(men, 0, -1, 0, free)).toBe(3);
  // No key: whoever is free, never the keeper and never a rival.
  expect(mateFor(men, 0, 0, 0, (n) => (n === 2 ? 1.2 : -0.5))).toBe(2);
  expect(mateFor([men[0]!, men[4]!], 0, 1, 0, free)).toBe(-1);
});

test('a shot stays between the posts and away from the keeper', () => {
  for (const lift of [-1, 0, 1])
    for (const keeper of [-0.6, 0, 0.6])
      for (const help of [0, 0.5, 0.8]) {
        const b = cornerFor(lift, keeper, 2, 1.5, help);
        expect(Math.abs(b)).toBeLessThanOrEqual(1.2);
        if (lift) expect(Math.sign(b)).toBe(lift);
        else if (keeper && help) expect(Math.sign(b)).toBe(-Math.sign(keeper));
      }
});

test('the defender who stands between ball and goal is the better one', () => {
  // The own goal is at -a.
  const before = timeToBall(man(-3, 0), 0, 0, 1, 4),
    behind = timeToBall(man(3, 0), 0, 0, 1, 4);
  expect(before).toBeLessThan(behind);
  expect(timeToBall(man(-3, 0, { va: 4 }), 0, 0, 1, 4)).toBeLessThan(before);
});
