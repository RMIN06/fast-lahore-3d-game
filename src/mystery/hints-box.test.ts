import { expect, it } from 'vitest';
import { begin, betterBadge, nextHintName, takeHint } from './hunt';

it('gives the picture as the only hint for the box, and it counts once', () => {
  const atBox = { ...begin('story'), step: 4, seconds: 130 };
  expect(nextHintName(atBox)).toBe('a blurred picture');
  const after = takeHint(atBox);
  expect(after).toMatchObject({ hints: 3, used: 1 });
  expect(takeHint({ ...after, seconds: 900 })).toEqual({
    ...after,
    seconds: 900,
  });
});

it('never takes a better badge away', () => {
  expect(betterBadge('silver', 'gold')).toBe('gold');
  expect(betterBadge('gold', 'bronze')).toBe('gold');
  expect(betterBadge('bronze')).toBe('bronze');
});
