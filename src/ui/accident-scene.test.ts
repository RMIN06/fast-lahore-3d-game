import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { driveEvents } from '../driving/events';
import * as driving from '../driving/api';
import { fx } from '../fx/screen';
import { useAppStore } from '../state/app-store';
import { useConductStore } from '../state/conduct-store';
import { accidentIn, useHealthStore } from '../state/health-store';
import { useMiniGameStore } from '../state/minigame-store';
import { usePlayerStore } from '../state/player-store';
import {
  AccidentScene,
  DARK_MS,
  LATEST_MS,
  LINE_MS,
  OPENS_MS,
  SKIP_MS,
  WAKE_MS,
  watchVehicles,
} from './accident-scene';
import type { AccidentStep } from './accident-scene';

/** Everything an accident must not touch, the save as it would be written. */
const kept = () => {
  const { progress, notices, confidence, letter, won, wasted } = conduct();
  const { profile, settings, saveMessage, session } = useAppStore.getState();
  return structuredClone({
    ...{ progress, notices, confidence, letter, won, wasted },
    ...{ profile, settings, saveMessage, session },
    stored: { ...globalThis.localStorage },
  });
};

const steps: AccidentStep[] = [];
const conduct = () => useConductStore.getState();
const overlay = () => useAppStore.getState().overlay;
let scene: AccidentScene;
function falls(by: 'crash' | 'punch' = 'crash') {
  useHealthStore.getState().hurt({ amount: 200, by });
  expect(useHealthStore.getState().down).toBe(by);
  scene.start();
}

beforeEach(() => {
  vi.useFakeTimers();
  steps.length = 0;
  scene = new AccidentScene((s) => steps.push(s));
  useAppStore.setState({ screen: 'game', overlay: null });
  usePlayerStore.setState({ teleport: undefined });
  conduct().again();
  useHealthStore.getState().wake();
});
afterEach(() => {
  scene.stop();
  vi.restoreAllMocks();
  vi.useRealTimers();
  useMiniGameStore.setState({ active: undefined, request: undefined });
  useAppStore.setState({ screen: 'title', overlay: null });
});

test('grey, dark, awake at the Medical Centre with full health', () => {
  falls();
  expect(fx.goal.grey).toBe(1);
  expect(overlay()).toBeNull();
  vi.advanceTimersByTime(DARK_MS);
  expect(overlay()).toBe('accident');
  expect(usePlayerStore.getState().teleport).toBeUndefined();
  vi.advanceTimersByTime(WAKE_MS - DARK_MS + 500);
  expect(usePlayerStore.getState().teleport?.position).toHaveLength(3);
  expect(scene.line).toBe('You woke up at the Medical Centre.');
  expect(overlay()).toBeNull();
  expect(fx.goal.grey).toBe(0);
  expect(useHealthStore.getState()).toMatchObject({
    health: 100,
    down: undefined,
  });
  vi.advanceTimersByTime(OPENS_MS + LINE_MS);
  expect(steps).toEqual(['falls', 'dark', 'opens', 'line', undefined]);
});

test('E skips it, but not in the first second', () => {
  falls();
  vi.advanceTimersByTime(SKIP_MS - 50);
  scene.skip();
  vi.advanceTimersByTime(40);
  vi.advanceTimersByTime(60);
  scene.skip();
  vi.advanceTimersByTime(400);
  expect(steps.at(-1)).toBe('opens');
});

test('nothing of the progress, the notices or the save changes', () => {
  conduct().reward({ mission: 'm', points: 7, bombs: 1, text: 'Won' });
  conduct().notice('Shouted in the library');
  const before = kept();
  falls();
  vi.advanceTimersByTime(LATEST_MS + LINE_MS + OPENS_MS);
  expect(kept()).toEqual(before);
});

describe('together with the third notice', () => {
  test('in the same moment: the other WASTED, health simply full', () => {
    useHealthStore.getState().hurt({ amount: 200, by: 'crash' });
    for (let i = 0; i < 3; i += 1) conduct().notice('x');
    scene.start();
    expect(steps).toEqual([undefined]);
    expect(useHealthStore.getState().health).toBe(100);
    vi.advanceTimersByTime(LATEST_MS);
    expect(overlay()).toBeNull();
    expect(usePlayerStore.getState().teleport).toBeUndefined();
  });
  test('in the middle of the scene', () => {
    falls();
    vi.advanceTimersByTime(DARK_MS + 100);
    for (let i = 0; i < 3; i += 1) conduct().notice('x');
    expect(steps.at(-1)).toBeUndefined();
    expect(overlay()).toBeNull();
    vi.advanceTimersByTime(LATEST_MS);
    expect(usePlayerStore.getState().teleport).toBeUndefined();
    expect(conduct().wasted).toBe(true);
  });
});

test('a game ends without a notice, or puts the player on their feet itself', () => {
  const active = { id: 'chess', title: 'x' } as never;
  useMiniGameStore.setState({ active });
  falls();
  vi.advanceTimersByTime(WAKE_MS + 20);
  expect(useMiniGameStore.getState().request).toBe('exit');
  expect(conduct().notices).toBe(0);
  vi.advanceTimersByTime(LATEST_MS);

  useMiniGameStore.setState({ active, request: undefined });
  usePlayerStore.setState({ teleport: undefined });
  const own = vi.fn();
  const off = accidentIn(own);
  scene = new AccidentScene((s) => steps.push(s));
  falls();
  vi.advanceTimersByTime(WAKE_MS + 500);
  off();
  expect(own).toHaveBeenCalledTimes(1);
  expect(useMiniGameStore.getState().request).toBeUndefined();
  expect(usePlayerStore.getState().teleport).toBeUndefined();
  expect(overlay()).toBeNull();
});

test('only the vehicle that did it goes home, and only after a crash', () => {
  const home = vi.spyOn(driving, 'home').mockReturnValue();
  const off = watchVehicles();
  const crash = (vehicle: string, driven: boolean) =>
    driveEvents.crash({
      vehicle,
      driven,
      speed: 20,
      x: 0,
      y: 0,
      z: 0,
      nx: 1,
      nz: 0,
      what: 'wall',
    });
  crash('yard:1', true);
  crash('yard:2', false);
  falls('punch');
  vi.advanceTimersByTime(LATEST_MS);
  expect(home).not.toHaveBeenCalled();
  crash('yard:3', true);
  scene = new AccidentScene((s) => steps.push(s));
  falls();
  vi.advanceTimersByTime(LATEST_MS);
  expect(home.mock.calls).toEqual([['yard:3']]);
  off();
});

test('stopped in the middle: nothing stays behind', () => {
  falls();
  vi.advanceTimersByTime(DARK_MS + 10);
  scene.stop();
  expect(overlay()).toBeNull();
  expect(fx.goal.grey).toBe(0);
  expect(useHealthStore.getState().health).toBe(100);
  vi.advanceTimersByTime(LATEST_MS * 2);
  expect(usePlayerStore.getState().teleport).toBeUndefined();
});
