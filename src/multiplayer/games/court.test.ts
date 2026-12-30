import { expect, test } from 'vitest';
import type { Match } from '../protocol';
import { outcomeOf } from '../../ui/cards/outcome';
import { courtOf, isIn, ownScore } from './court';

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

test('the card after a match says who has won, also for a partner', () => {
  const say = (you: string, summary: string, score: Record<string, number>) =>
    outcomeOf(summary, ownScore(score, match, you));
  const score = { a: 2, b: 5, strokes: 30 };
  // Only the numbers can tell it: no "You lost" in these words.
  const lost = say('b', 'You and a lost: more coins', score);
  expect(lost).toMatchObject({ feel: 'lost', head: 'You lost' });
  expect(lost.numbers.slice(0, 2)).toEqual([
    { value: '2', label: 'you' },
    { value: '5', label: 'them' },
  ]);
  expect(say('c', 'Team B won 5-2', score).feel).toBe('won');
  expect(say('c', 'Draw: equal', { a: 1, b: 1 }).feel).toBe('level');
  // Who looks on has won nothing, whatever side he saw it from.
  expect(say('x', 'Team B won 5-2', score).feel).toBe('done');
  expect(say('x', 'Ali won 5-2', { you: 5, them: 2 }).feel).toBe('done');
});
