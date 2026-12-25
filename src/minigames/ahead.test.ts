import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { startFetching } from './ahead';

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

test('games are fetched later, one after the other, and a broken one stops nobody', async () => {
  const seen: string[] = [];
  const game =
    (id: string, ok = true) =>
    () => {
      seen.push(id);
      return ok ? Promise.resolve() : Promise.reject(new Error('line'));
    };
  startFetching(1000, 100, [game('a'), game('b', false), game('c')]);
  await vi.advanceTimersByTimeAsync(900);
  expect(seen).toEqual([]);
  await vi.advanceTimersByTimeAsync(150);
  expect(seen).toEqual(['a']);
  await vi.advanceTimersByTimeAsync(500);
  expect(seen).toEqual(['a', 'b', 'c']);
});

test('it can be stopped', async () => {
  const load = vi.fn(() => Promise.resolve());
  startFetching(1000, 100, [load, load])();
  await vi.advanceTimersByTimeAsync(5000);
  expect(load).not.toHaveBeenCalled();
});
