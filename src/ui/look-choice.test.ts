import { expect, test } from 'vitest';
import { DEFAULT_AVATAR } from '../systems/save';
import { changeBody, wheelAt } from './look-choice';

test('the wheel: red above, round with the clock, stronger outwards', () => {
  expect(wheelAt(0, -1)).toEqual({ h: 0, s: 1 });
  expect(wheelAt(0.5, 0)).toEqual({ h: 90, s: 0.5 });
  expect(wheelAt(-1, 0).h).toBe(270);
  // Pulled out of the wheel the hand stays on its edge.
  expect(wheelAt(3, 3).s).toBe(1);
});

test('another body takes off only what it does not have', () => {
  const man = {
    ...DEFAULT_AVATAR,
    body: 'male' as const,
    wear: { cloth: 'checks' as const, shades: true },
  };
  expect(changeBody(man, 'female').wear).toEqual({
    cloth: undefined,
    shades: true,
  });
  const plain = { ...man, wear: { cloth: 'plain' as const } };
  expect(changeBody(plain, 'female').wear?.cloth).toBe('plain');
});
