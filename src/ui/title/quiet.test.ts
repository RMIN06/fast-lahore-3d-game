import { expect, it } from 'vitest';
import { isQuiet } from './quiet';

it('waits for the first picture, for a rest, and not for ever', () => {
  expect(isQuiet(1000, -Infinity)).toBe(false);
  expect(isQuiet(3700, -Infinity)).toBe(true);
  expect(isQuiet(5000, 4500)).toBe(false);
  expect(isQuiet(6000, 4500)).toBe(true);
  expect(isQuiet(15_000, 14_990)).toBe(true);
});
