import { beforeEach, expect, test } from 'vitest';
import { dcNotice, reward, useConductStore } from './conduct-store';

const now = () => useConductStore.getState();
beforeEach(() => now().again());

test('three notices waste everything, and one starts again with full confidence', () => {
  reward({ mission: 'a', points: 5, bombs: 1, text: 'Well done' });
  reward({ mission: 'a', points: 5, bombs: 1, text: 'Again' });
  expect(now().progress).toEqual({ missions: ['a'], points: 10, bombs: 1 });
  dcNotice('one');
  expect(now().confidence).toBe(67);
  dcNotice('two');
  expect(now().confidence).toBe(33);
  expect(now().wasted).toBe(false);
  dcNotice('three');
  expect(now().confidence).toBe(0);
  expect(now().wasted).toBe(true);
  expect(now().progress.points).toBe(0);
  // A mission that ends behind the dark screen gives nothing any more.
  reward({ mission: 'b', points: 5, bombs: 1, text: 'Too late' });
  expect(now().progress).toEqual({ missions: [], points: 0, bombs: 0 });
  now().again();
  expect(now().confidence).toBe(100);
});
