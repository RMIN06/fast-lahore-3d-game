import { expect, test } from 'vitest';
import { Calls, SEEN } from './calls';

test('a call stays for a moment, and nobody calls all the time', () => {
  const mine: string[] = [];
  const calls = new Calls<string>('futsal', (w) => mine.push(w));
  calls.press('ball');
  calls.press('run');
  expect(mine).toEqual(['ball']);
  calls.update(1);
  calls.press('run');
  expect(mine).toEqual(['ball', 'run']);
  calls.hear('p2', 'watch');
  expect(calls.of('p2')).toBe('Man on!');
  expect(calls.of('p1')).toBeUndefined();
  calls.update(SEEN + 0.1);
  expect(calls.of('p2')).toBeUndefined();
});
