import { expect, test } from 'vitest';
import { layers } from './sound';

test('a standing engine only turns over, a fast one pulls', () => {
  const [rests, pulls] = layers(0.72, 0.72);
  expect(rests).toBeCloseTo(1);
  expect(pulls).toBeCloseTo(0);
  const [low, high] = layers(3, 0.72);
  expect(high).toBeCloseTo(1);
  expect(low).toBeLessThan(0.4);
});

test('the engine gets neither a hole nor a hump on the way up', () => {
  for (let rate = 0.7; rate < 3; rate += 0.05) {
    const [a, b] = layers(rate, 0.72);
    const power = Math.hypot(a, b);
    expect(power).toBeGreaterThan(0.95);
    expect(power).toBeLessThan(1.25);
  }
});
