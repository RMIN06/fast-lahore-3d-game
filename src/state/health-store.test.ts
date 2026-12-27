import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { useAppStore } from './app-store';
import { useConductStore } from './conduct-store';
import {
  accidentHandler,
  accidentIn,
  guard,
  Meter,
  onHurt,
  SAFE_MS,
  useHealthStore,
} from './health-store';

const hurt = (amount: number, by: 'crash' | 'blast' = 'crash') =>
  useHealthStore.getState().hurt({ amount, by });
const now = () => useHealthStore.getState();
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['performance'] });
  now().wake();
});
afterEach(() => {
  vi.useRealTimers();
  useAppStore.setState({ overlay: null });
  useConductStore.setState({ wasted: false });
});

test('a hit counts, the next one only after a moment, a blast always', () => {
  expect(hurt(20)).toBe('taken');
  expect(hurt(20)).toBe('safe');
  expect(hurt(20, 'blast')).toBe('taken');
  vi.advanceTimersByTime(SAFE_MS + 1);
  expect(hurt(20)).toBe('taken');
  expect(now().health).toBe(40);
  now().heal(500);
  expect(now().health).toBe(100);
});

test('down is set once and nothing changes until one wakes', () => {
  const progress = useConductStore.getState().progress;
  expect(hurt(150, 'blast')).toBe('taken');
  expect(now()).toMatchObject({ health: 0, down: 'blast' });
  expect(hurt(5, 'blast')).toBe('safe');
  now().heal(30);
  expect(now().health).toBe(0);
  now().wake();
  expect(now()).toMatchObject({ health: 100, down: undefined });
  expect(useConductStore.getState().progress).toBe(progress);
});

test('guards stop a hit, listeners hear only those that count', () => {
  const heard = vi.fn();
  const offs = [guard(() => true), onHurt(heard)];
  expect(hurt(20)).toBe('dodged');
  expect(heard).not.toHaveBeenCalled();
  offs[0]!();
  expect(hurt(20)).toBe('taken');
  offs[1]!();
  hurt(20, 'blast');
  expect(heard).toHaveBeenCalledTimes(1);
});

test('nobody is hurt behind a menu or WASTED', () => {
  useAppStore.setState({ overlay: 'phone' });
  expect(hurt(20, 'blast')).toBe('safe');
  useAppStore.setState({ overlay: null });
  useConductStore.setState({ wasted: true });
  expect(hurt(20, 'blast')).toBe('safe');
});

test('a game may take the accident over; the meter of an opponent', () => {
  const mine = () => undefined;
  const off = accidentIn(mine);
  expect(accidentHandler()).toBe(mine);
  off();
  expect(accidentHandler()).toBeUndefined();
  const m = new Meter(50);
  expect(m.hurt(30)).toBe(false);
  m.heal(5);
  expect(m.hurt(30)).toBe(true);
  expect(m.hurt(30)).toBe(false);
  expect(m.value).toBe(0);
});
