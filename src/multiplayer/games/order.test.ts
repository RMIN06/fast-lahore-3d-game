import { expect, test } from 'vitest';
import type { TurnPick } from '../protocol';
import { notesOf, placeFor } from './order';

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

test('words without a key stay on the screen, the keys have their own bar', () => {
  expect(notesOf('You are in Team A · You play next · Esc exit')).toBe(
    'You are in Team A · You play next',
  );
  expect(
    notesOf('You are next. You are in Team B, on the near side. Esc leaves.'),
  ).toBe('You are next. · You are in Team B, on the near side.');
  expect(notesOf('Your team bats: watch your friends · Esc exit')).toBe(
    'Your team bats: watch your friends',
  );
  expect(
    notesOf(
      'Mouse aims · hold left mouse for power, release to shoot · Esc exit',
    ),
  ).toBe('');
  expect(notesOf('You play in blue · WASD run · F tackle · Esc exit')).toBe(
    'You play in blue',
  );
});
