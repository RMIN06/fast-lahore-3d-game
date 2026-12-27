import { expect, test } from 'vitest';
import { sampleSchema } from '../protocol';
import { freeSeat, takenAlong, takenSample } from './taken';

test('who sits with whom goes over the line that is there already', () => {
  const at = [1.234, 0, -5] as const;
  for (const by of ['p1', 'p42', 'p999999'])
    for (const seat of [1, 2, 3]) {
      const s = sampleSchema.parse(takenSample(5, at, 1, { by, seat }));
      expect(takenAlong({ state: 'sit', colour: s[6] })).toEqual({ by, seat });
    }
  // A chair, and a red car.
  expect(takenAlong({ state: 'sit' })).toBeUndefined();
  expect(takenAlong({ state: 'sedan', colour: 0x9c1a1c })).toBeUndefined();
  expect(freeSeat(3, [1, 3])).toBe(2);
  expect(freeSeat(1, [1])).toBeUndefined();
});
