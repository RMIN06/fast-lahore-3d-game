import type { NavMeshQuery } from 'recast-navigation';
import { afterEach, expect, it, vi } from 'vitest';
import { useNpcStore, walkMap, walkMapCame } from './npc-store';

afterEach(() => {
  walkMap.query = undefined;
  useNpcStore.setState({ status: 'loading' });
  vi.useRealTimers();
});

const watch = (patience?: number) => {
  const seen = { done: false };
  void walkMapCame(patience).then(() => (seen.done = true));
  return seen;
};

it('a game waits for the walking map', async () => {
  vi.useFakeTimers();
  const seen = watch();
  await vi.advanceTimersByTimeAsync(5000);
  expect(seen.done).toBe(false);
  walkMap.query = {} as NavMeshQuery;
  await vi.advanceTimersByTimeAsync(200);
  expect(seen.done).toBe(true);
});

it('and not for ever: it could not be loaded, or the line is dead', async () => {
  vi.useFakeTimers();
  const failed = watch();
  useNpcStore.setState({ status: 'error' });
  await vi.advanceTimersByTimeAsync(200);
  expect(failed.done).toBe(true);
  useNpcStore.setState({ status: 'loading' });
  const dead = watch(3000);
  await vi.advanceTimersByTimeAsync(3300);
  expect(dead.done).toBe(true);
});
