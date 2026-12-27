import { expect, test } from 'vitest';
import type { Slot } from './commentary-lines';
import type { Cricket } from './game';
import type { count } from './match';
import type { Done } from './play';
import { Announcer } from './talk';

/** The first words after a ball. */
const first = (d: Partial<Done>, real: Partial<ReturnType<typeof count>>) => {
  const said: (Slot | readonly Slot[])[] = [];
  const g = {
    talk: { say: (s: Slot | readonly Slot[]) => said.push(s) },
    match: { rules: { overs: 1 }, innings: [{ balls: 1 }], turn: 0 },
    live: { close: false },
    balls: 1,
  } as unknown as Cricket;
  new Announcer(g).callBall(
    { runs: 0, word: '', ...d } as Done,
    { runs: 0, ...real } as ReturnType<typeof count>,
    'fast',
  );
  return said[0];
};

test('a catch of the keeper has its own words, every other one does not', () => {
  const out = 'caught' as const;
  expect(first({ out, by: 'keeper' }, { out })).toBe('caught-behind');
  expect(first({ out }, { out })).toBe('caught');
  expect(first({ out: 'lbw' }, { out: 'lbw' })).toBe('lbw');
  // On a free hit he is not out, whoever holds it.
  expect(first({ out, by: 'keeper' }, {})).toBe('saved');
});
