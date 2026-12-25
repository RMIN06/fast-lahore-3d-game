import { expect, it } from 'vitest';
import { feeling, next } from './moods';

it('who waits long shows it, more and more often', () => {
  expect([1, 0.6, 0.4, 0.1].map(feeling)).toEqual([
    'glad',
    'fine',
    'tired',
    'cross',
  ]);
  const rests = [1, 0.6, 0.4, 0.1].map((s) => next(s, 0).rest);
  expect([...rests].sort((a, b) => b - a)).toEqual(rests);
  // Not the same thing twice in a row.
  expect(next(0.1, 0).does).not.toBe(next(0.1, 1).does);
});
