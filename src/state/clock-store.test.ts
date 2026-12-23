import { afterEach, expect, test } from 'vitest';
import { gameClock, useClockStore } from './clock-store';

afterEach(() => useClockStore.getState().setLive(false));

test('a paused fast day goes on when Lahore time is chosen', () => {
  const clock = useClockStore.getState();
  clock.setLive(false);
  clock.setPaused(true);
  clock.setLive(true);
  expect(gameClock.paused).toBe(false);
  expect(useClockStore.getState().paused).toBe(false);
});
