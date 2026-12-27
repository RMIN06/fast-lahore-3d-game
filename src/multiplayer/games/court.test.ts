import { expect, test } from 'vitest';
import type { Match } from '../protocol';
import { courtOf, isIn } from './court';

const match: Match = {
  id: 1,
  game: 'badminton',
  mode: 'quick',
  sides: 'two',
  seed: 1,
  teams: [
    [{ id: 'a' }, { id: 'b' }],
    [{ id: 'c' }, { id: 'd' }],
  ],
  captains: ['b', 'c'],
  second: [[{ id: 'e' }], [{ bot: 1 }]],
  host: 'a',
};

test('five friends: four on the court, the fifth against the computer', () => {
  expect(isIn(match, 'e')).toBe(true);
  const own = courtOf(match, 'e', () => true);
  expect(own).toMatchObject({
    teams: match.second,
    host: 'e',
    captains: ['e', null],
  });
  const main = courtOf(match, 'd', () => true);
  expect(main).toMatchObject({ teams: match.teams, host: 'a' });
  expect(main.second).toBeUndefined();
});
test('a leader who plays beside leaves the first court to somebody on it', () => {
  const m = { ...match, host: 'e' };
  expect(courtOf(m, 'd', (id) => id !== 'a').host).toBe('b');
});
