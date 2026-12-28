import { expect, test } from 'vitest';
import { HURRY_UP, LIMITS, TimeLimit } from './time-limit';

test('more time before an over, and once when something is changed', () => {
  const t = new TimeLimit();
  t.begin(true);
  expect(t.left).toBe(LIMITS.over);
  t.begin(false);
  t.run(3);
  expect(t.left).toBe(LIMITS.ball - 3);
  t.more('change');
  t.more('change');
  expect(t.left).toBe(LIMITS.change - 3);
  t.more('plan');
  expect(t.left).toBe(LIMITS.plan - 3);
  t.run(LIMITS.plan - 3 - HURRY_UP - 0.1);
  expect(t.hurries).toBe(false);
  t.run(0.2);
  expect(t.hurries).toBe(true);
  t.run(HURRY_UP);
  expect([t.left, t.over]).toEqual([0, true]);
  // Too late to ask for more.
  t.more('plan');
  expect(t.over).toBe(true);
});

test('the clock of the host counts, and a longer limit is kept', () => {
  const t = new TimeLimit();
  t.begin(false);
  t.run(2);
  t.hear(5, LIMITS.ball);
  expect(t.left).toBe(5);
  t.more('plan');
  // His word from before he knew of the plan.
  t.hear(4.9, LIMITS.ball);
  expect(t.left).toBeCloseTo(LIMITS.plan - LIMITS.ball + 4.9);
});
