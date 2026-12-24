import { afterEach, expect, test, vi } from 'vitest';
import { inFirstView, isOver, keepFirstView } from './first-look';
import { npcCurtain, useNpcStore } from './npc-store';
import { usePlayerStore } from './player-store';

afterEach(() => {
  npcCurtain.current = undefined;
  vi.useRealTimers();
});
const look = { x: 10, z: 20, yaw: 0 }; // towards -z

test('the first view: near and in front', () => {
  expect(inFirstView(look, 10, 10)).toBe(true);
  expect(inFirstView(look, 16, 14)).toBe(true);
  expect(inFirstView(look, 10, 30)).toBe(false); // behind
  expect(inFirstView(look, 30, 21)).toBe(false); // beside
  expect(inFirstView(look, 10, -15)).toBe(false); // far away
  expect(isOver(look, { ...look, yaw: 1 })).toBe(false);
  expect(isOver(look, { ...look, yaw: 2 })).toBe(true);
  expect(isOver(look, { ...look, z: 4 })).toBe(true);
});

test('people wait out of sight, but not for long', () => {
  vi.useFakeTimers();
  usePlayerStore.setState({ position: [10, 0, 20], yaw: 0 });
  useNpcStore.setState({ status: 'ready' });
  keepFirstView();
  expect(npcCurtain.current).toBeUndefined();
  useNpcStore.setState({ status: 'loading' });
  keepFirstView();
  vi.advanceTimersByTime(30_000); // the people take their time
  expect(npcCurtain.current!([10, 0, 12])).toBe(true);
  expect(npcCurtain.current!([10, 0, 32])).toBe(false);
  vi.advanceTimersByTime(11_000);
  expect(npcCurtain.current!([10, 0, 12])).toBe(false);
  expect(npcCurtain.current).toBeUndefined();
});
