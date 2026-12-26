import { expect, test } from 'vitest';
import type { TurnPick } from '../protocol';
import { placeFor } from './order';

test('in order, until the captain puts somebody in; then on from there', () => {
  const picks: TurnPick[] = [
    { team: 0, role: 'bowl', from: 5, n: 1, who: 0 },
    { team: 1, role: 'bowl', from: 5, n: 1, who: 2 },
    { team: 0, role: 'bat', from: 5, n: 1, who: 2 },
  ];
  const place = (at: number, n: number) => placeFor(picks, 0, 'bowl', at, n, 3);
  expect([place(0, 0), place(4, 1)]).toEqual([0, 1]);
  expect([place(5, 1), place(9, 2), place(12, 3)]).toEqual([0, 1, 2]);
  expect(placeFor(undefined, 0, 'play', 7, 7, 3)).toBe(1);
});
