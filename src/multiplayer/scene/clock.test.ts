import { afterEach, beforeEach, expect, test } from 'vitest';
import { useAppStore } from '../../state/app-store';
import { gameClock, useClockStore } from '../../state/clock-store';
import { lahoreTime } from '../../systems/time';
import { shareClock } from './clock';

const clock = () => useClockStore.getState();
const settings = (kind: 'lahore' | 'fast') =>
  useAppStore.setState((s) => ({
    screen: 'game',
    overlay: null,
    settings: { ...s.settings, clock: kind },
  }));

let leave: (() => void) | undefined;
beforeEach(() => {
  settings('fast');
  clock().setLive(false);
  clock().setTime(615, 2);
  clock().setSpeed(2);
  clock().setPaused(false);
});
afterEach(() => {
  leave?.();
  leave = undefined;
  useAppStore.setState({ screen: 'title', overlay: null });
});

test('a room shows Lahore time, and the own day comes back afterwards', () => {
  leave = shareClock();
  expect(clock().live).toBe(true);
  expect(gameClock.minutes).toBeCloseTo(lahoreTime(Date.now()).minutes, 0);
  leave();
  expect(gameClock).toMatchObject({ live: false, day: 2, minutes: 615 });
  expect(clock()).toMatchObject({ live: false, speed: 2, paused: false });
});

test('neither the settings nor the time panel change the hour of a room', () => {
  leave = shareClock();
  clock().setTime(100, 5);
  expect(gameClock.live).toBe(true);
  useAppStore.getState().setSettings({ clock: 'fast' });
  expect(gameClock.live).toBe(true);
  expect(clock().live).toBe(true);
});

test('the clock chosen in the settings meanwhile counts after leaving', () => {
  leave = shareClock();
  useAppStore.getState().setSettings({ clock: 'lahore' });
  leave();
  expect(clock().live).toBe(true);
});

test('a fast day chosen meanwhile goes on from the hour it is', () => {
  settings('lahore');
  clock().setLive(true);
  leave = shareClock();
  useAppStore.getState().setSettings({ clock: 'fast' });
  leave();
  expect(gameClock.live).toBe(false);
  expect(gameClock.minutes).toBeCloseTo(lahoreTime(Date.now()).minutes, 0);
});

test('a pause that belongs to an open menu is not given back', () => {
  clock().setPaused(true);
  useAppStore.setState({ overlay: 'pause' });
  leave = shareClock();
  useAppStore.setState({ overlay: null });
  leave();
  expect(gameClock.paused).toBe(false);
});
