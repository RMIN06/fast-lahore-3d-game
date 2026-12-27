import { afterEach, beforeEach, describe, expect, test } from 'vitest';
import { useAppStore } from '../../state/app-store';
import { gameClock, heldTime, useClockStore } from '../../state/clock-store';
import { StoryTime } from '../../stories/kit/time';
import { DEFAULT_AVATAR } from '../../systems/save';
import type { Profile } from '../../systems/save';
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

describe('a save and a story', () => {
  const saved = () => {
    let text = '';
    const kept = globalThis.window;
    Object.assign(globalThis, {
      window: {
        localStorage: {
          getItem: () => text || null,
          setItem: (_: string, value: string) => (text = value),
          removeItem: () => (text = ''),
        },
      },
    });
    try {
      expect(useAppStore.getState().saveNow()).toBe(true);
    } finally {
      Object.assign(globalThis, { window: kept });
    }
    return (JSON.parse(text) as { time: { day: number; minutes: number } })
      .time;
  };
  const story = new StoryTime();
  const own = { day: 2, minutes: 615 };
  beforeEach(() =>
    useAppStore.setState({
      profile: {
        displayName: 'Ali',
        rollNumber: '23L-1234',
        departmentId: 'cs',
        avatar: DEFAULT_AVATAR,
      } as Profile,
    }),
  );
  afterEach(() => {
    story.release();
    useAppStore.setState({ profile: undefined });
  });

  test('a save in a room keeps the own hour, and tasks do not wait for it', () => {
    leave = shareClock();
    expect(heldTime.current).toBeUndefined();
    expect(saved()).toEqual(own);
    expect(heldTime.current).toBeUndefined();
    expect(gameClock.live).toBe(true);
  });

  test('a player with Lahore time saves the time in Lahore', () => {
    settings('lahore');
    clock().setLive(true);
    leave = shareClock();
    expect(saved().minutes).toBeCloseTo(lahoreTime(Date.now()).minutes, 0);
  });

  test('a story inside a room shows its hour, then Lahore time is back', () => {
    leave = shareClock();
    story.hold(4, 1025);
    expect(Math.floor(gameClock.minutes)).toBe(1025);
    expect(saved()).toEqual(own);
    story.release();
    expect(gameClock.live).toBe(true);
    expect(gameClock.minutes).toBeCloseTo(lahoreTime(Date.now()).minutes, 0);
    leave();
    expect(gameClock).toMatchObject({ ...own, live: false, speed: 2 });
  });

  test('leaving during a story waits for its end', () => {
    leave = shareClock();
    story.hold(4, 1025);
    leave();
    expect(Math.floor(gameClock.minutes)).toBe(1025);
    expect(saved()).toEqual(own);
    story.release();
    expect(gameClock).toMatchObject({ ...own, live: false, speed: 2 });
    expect(heldTime.current).toBeUndefined();
  });

  test('a room entered during a story, which ends first', () => {
    story.hold(4, 1025);
    leave = shareClock();
    expect(Math.floor(gameClock.minutes)).toBe(1025);
    expect(saved()).toEqual(own);
    story.release();
    expect(gameClock.live).toBe(true);
    expect(gameClock.minutes).toBeCloseTo(lahoreTime(Date.now()).minutes, 0);
    leave();
    expect(gameClock).toMatchObject({ ...own, live: false });
  });

  test('a room entered and left during a story', () => {
    story.hold(4, 1025);
    leave = shareClock();
    leave();
    expect(Math.floor(gameClock.minutes)).toBe(1025);
    story.release();
    expect(gameClock).toMatchObject({ ...own, live: false });
  });
});
