import { expect, test } from 'vitest';
import { Air } from './radio/air';
import { rumourData } from './rumours/data';
import { Case } from './rumours/rules';

test('one audience hears all friends on the radio', () => {
  const a = new Air(),
    b = new Air();
  a.expect('laugh' as never, 1);
  a.press('laugh' as never, 1);
  a.forbidden();
  expect(a.facts).toHaveLength(2);
  const before = b.meter;
  expect(b.friend(a.facts[0]!)).toBe(true);
  expect(b.meter).toBeGreaterThan(before);
  const high = b.meter;
  expect(b.friend(a.facts[1]!)).toBe(false);
  expect(b.meter).toBeLessThan(high);
  // It says nothing on: it was not your own button.
  expect(b.facts).toEqual([]);
});

test('friends cross out what is no rumour, and show what is', () => {
  const rumour = rumourData.rumours[0]!;
  const a = new Case(rumour),
    b = new Case(rumour);
  a.next();
  const right = a.telling.add;
  const wrong = a.shown().find((id) => id !== right)!;
  a.accuse(wrong);
  a.accuse(right);
  // He is a scene ahead: not yet.
  expect(b.friend(a.facts[0]!)).toBe(false);
  b.next();
  expect(b.friend(a.facts[0]!)).toEqual({ id: wrong, right: false });
  expect(b.accuse(wrong)).toBeUndefined();
  expect([b.wrong, b.hint]).toEqual([0, false]);
  b.friend(a.facts[1]!);
  expect(b.hint).toBe(true);
  b.next();
  expect([b.hint, b.friend(a.facts[0]!)]).toEqual([false, undefined]);
});
