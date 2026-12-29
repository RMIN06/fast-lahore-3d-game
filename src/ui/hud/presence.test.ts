import { describe, expect, test } from 'vitest';
import { here, leavesIn, STAY_MS } from './presence';

const calm = { changedAt: undefined, held: false, recalled: false };

describe('when a part of the HUD is there', () => {
  test('walking about, nothing is there', () => {
    expect(here(calm, 10_000)).toBe(false);
    expect(leavesIn(calm, 10_000)).toBeUndefined();
  });

  test('a change brings it for about three and a half seconds', () => {
    const p = { ...calm, changedAt: 1000 };
    expect(here(p, 1000)).toBe(true);
    expect(here(p, 1000 + STAY_MS - 1)).toBe(true);
    expect(here(p, 1000 + STAY_MS)).toBe(false);
    expect(leavesIn(p, 1500)).toBe(STAY_MS - 500);
    expect(leavesIn(p, 1000 + STAY_MS)).toBeUndefined();
  });

  test('what matters stays, and the key calls everything back', () => {
    expect(here({ ...calm, held: true }, 99_999)).toBe(true);
    expect(here({ ...calm, recalled: true }, 99_999)).toBe(true);
    expect(leavesIn({ ...calm, changedAt: 0, held: true }, 10)).toBeUndefined();
  });

  test('a part may ask for more time', () => {
    const p = { ...calm, changedAt: 0, stay: 6000 };
    expect(here(p, 5000)).toBe(true);
    expect(here(p, 6000)).toBe(false);
  });
});
