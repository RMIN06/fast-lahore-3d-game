import { expect, test } from 'vitest';
import { SPECS } from '../../driving/specs';
import { atDoor, Boarding } from './boarding';

const car = { x: 10, y: 0, z: 4 };

test('who stood at the door gets in step by step, others sit at once', () => {
  expect(atDoor({ x: 10.2, y: 0, z: 5.4 }, car)).toBe(true);
  expect(atDoor({ x: 10, y: 0, z: 9 }, car)).toBe(false);
  expect(atDoor({ x: 10, y: 3.2, z: 5 }, car)).toBe(false);
  expect(atDoor(undefined, car)).toBe(false);

  expect(new Boarding(SPECS.sedan, false).way).toBe('sits');
  const b = new Boarding(SPECS.sedan, true);
  expect(b.k).toBe(0);
  let open = 0,
    before = 0;
  for (let i = 0; i < 80; i += 1) {
    b.step(1 / 60);
    expect(b.k - before).toBeLessThan(0.02);
    before = b.k;
    open = Math.max(open, b.parts.door);
  }
  expect(open).toBeGreaterThan(0.95);
  b.step(0.1);
  expect(b).toMatchObject({ k: 1, way: 'sits', parts: { door: 0, stand: 0 } });

  b.out();
  expect(b.over).toBe(false);
  for (let i = 0; i < 75; i += 1) b.step(1 / 60);
  expect(b.over).toBe(true);
  expect(b.parts.door).toBeCloseTo(0);
});

test('a car that drives already is not entered slowly', () => {
  const b = new Boarding(SPECS.bike, true);
  for (let i = 0; i < 30; i += 1) b.step(1 / 60, 3);
  expect(b.way).toBe('sits');
});
