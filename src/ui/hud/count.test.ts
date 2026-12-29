import { describe, expect, test } from 'vitest';
import { changeText, COUNT_MS, countAt } from './count';

describe('a number that counts', () => {
  test('it begins at the old value and ends at the new one', () => {
    expect(countAt(100, 67, 0)).toBe(100);
    expect(countAt(100, 67, COUNT_MS)).toBe(67);
    expect(countAt(100, 67, COUNT_MS * 3)).toBe(67);
  });

  test('on the way it moves at once, in whole steps, and never past the end', () => {
    let last = 0;
    for (let ms = 1; ms < COUNT_MS; ms += 16) {
      const n = countAt(0, 40, ms);
      expect(Number.isInteger(n)).toBe(true);
      expect(n).toBeGreaterThanOrEqual(Math.max(1, last));
      expect(n).toBeLessThanOrEqual(40);
      last = n;
    }
    expect(countAt(100, 67, 1)).toBe(99);
  });

  test('half way it is past the middle: fast first', () => {
    expect(countAt(0, 100, COUNT_MS / 2)).toBeGreaterThan(80);
  });

  test('what floats off says the change with its sign', () => {
    expect(changeText(100, 67)).toBe('−33');
    expect(changeText(10, 50)).toBe('+40');
    expect(changeText(5, 5)).toBe('');
    expect(changeText(100, 67, ' %')).toBe('−33 %');
  });
});
