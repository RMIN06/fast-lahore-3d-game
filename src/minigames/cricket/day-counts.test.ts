import { expect, test } from 'vitest';
import { dayCounts } from './day-counts';
import { count, newMatch } from './match';
import type { BallResult } from './match';

const names = {
  you: ['a', 'b', 'c', 'd', 'e', 'f'],
  them: ['p', 'q', 'r', 's', 't', 'u'],
};
const six: BallResult = { runs: 6, boundary: 6 },
  four: BallResult = { runs: 4, boundary: 4 },
  one: BallResult = { runs: 1 },
  out: BallResult = { runs: 0, out: 'bowled' };

test('your runs in this over, sixes and fours', () => {
  const m = newMatch({ overs: 2, wickets: 3 }, 'you', names, 99);
  for (const b of [six, six, four, one, { ...six, extra: 'noball' as const }])
    count(m, b);
  expect(dayCounts(m)).toEqual({ over: 24, sixes: 3, fours: 1 });
  for (const b of [one, one, four]) count(m, b);
  // A new over has begun.
  expect(dayCounts(m)).toEqual({ over: 4, sixes: 3, fours: 2 });
});

test('with the ball only wickets count, not their runs', () => {
  const m = newMatch({ overs: 2, wickets: 3 }, 'them', names, 99);
  for (const b of [six, out, out]) count(m, b);
  expect(dayCounts(m)).toEqual({ wickets: 2 });
});
