import { expect, it } from 'vitest';
import { hiddenFriends, Hiding } from './hidden';

it('who leaves a match is seen again while the others play on', () => {
  const h = new Hiding(['p2', 'p3']);
  expect([...hiddenFriends]).toEqual(['p2', 'p3']);
  h.update(new Set(['p2', 'p3']), 5);
  // He steps aside first.
  h.update(new Set(['p3']), 5.5);
  expect(hiddenFriends.has('p2')).toBe(true);
  h.update(new Set(['p3']), 6.2);
  expect([...hiddenFriends]).toEqual(['p3']);
  h.update(new Set(['p2', 'p3']), 7);
  expect(hiddenFriends.size).toBe(2);
  h.end();
  expect(hiddenFriends.size).toBe(0);
});
