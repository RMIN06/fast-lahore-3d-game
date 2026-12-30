import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import {
  forgetZoom,
  lensOf,
  LENS_GAMES,
  notchesOf,
  WIDEST,
  zoomBy,
  zoomGoal,
  zoomStep,
} from './zoom';

const box = new Map<string, string>();
beforeEach(() => {
  vi.useFakeTimers();
  box.clear();
  forgetZoom();
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => box.get(k) ?? null,
    setItem: (k: string, v: string) => void box.set(k, v),
    removeItem: (k: string) => void box.delete(k),
  });
});
afterEach(() => {
  forgetZoom();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

test('everything begins with the usual view, and each keeps its own', () => {
  expect(zoomStep('futsal', 0.016)).toBe(1);
  zoomBy('futsal', 3);
  expect(zoomGoal('futsal')).toBeGreaterThan(1.2);
  expect(zoomGoal('cricket')).toBe(1);
});

test('has limits in both directions, and finds back to the usual view', () => {
  for (const key of [...LENS_GAMES, 'walk', 'drive', 'board']) {
    for (let i = 0; i < 40; i += 1) zoomBy(key, 1);
    const far = zoomGoal(key);
    expect(far).toBeGreaterThan(1.3);
    expect(far).toBeLessThan(2.5);
    for (let i = 0; i < 80; i += 1) zoomBy(key, -1);
    expect(zoomGoal(key)).toBeGreaterThan(0.4);
    expect(zoomGoal(key)).toBeLessThan(0.8);
  }
  zoomBy('walk', 80);
  zoomBy('walk', -80);
  forgetZoom();
  zoomBy('walk', 2);
  expect(zoomBy('walk', -2)).toBe(1);
});

test('moves softly, never further than asked', () => {
  zoomBy('walk', 4);
  const goal = zoomGoal('walk');
  let before = 1;
  for (let i = 0; i < 60; i += 1) {
    const now = zoomStep('walk', 1 / 60);
    expect(now).toBeGreaterThanOrEqual(before);
    expect(now - before).toBeLessThan(0.1);
    expect(now).toBeLessThanOrEqual(goal);
    before = now;
  }
  expect(before).toBe(goal);
});

test('is remembered for the next visit', () => {
  const goal = zoomBy('cricket', 2);
  vi.advanceTimersByTime(500);
  forgetZoom();
  expect(zoomGoal('cricket')).toBeCloseTo(goal);
  // Nonsense in the storage is dropped.
  for (const k of box.keys()) box.set(k, '{"cricket":"far"}');
  forgetZoom();
  expect(zoomGoal('cricket')).toBe(1);
});

test('the lens is never wider than a picture can bear', () => {
  expect(lensOf(1, 50)).toBe(1);
  expect(lensOf(1.4, 50)).toBeCloseTo(1 / 1.4);
  expect(lensOf(0.7, 50)).toBeCloseTo(1 / 0.7);
  const fov = 75,
    now =
      (Math.atan(Math.tan((fov * Math.PI) / 360) / lensOf(1.5, fov)) * 360) /
      Math.PI;
  expect(now).toBeLessThanOrEqual(WIDEST + 0.01);
  expect(lensOf(1.5, 100)).toBe(1);
});

test('one notch of a mouse is one step, a touchpad gives small ones', () => {
  expect(notchesOf({ deltaY: 100, deltaMode: 0 })).toBe(1);
  expect(notchesOf({ deltaY: 3, deltaMode: 1 })).toBeCloseTo(1, 1);
  expect(notchesOf({ deltaY: -4, deltaMode: 0 })).toBeCloseTo(-0.04);
  expect(notchesOf({ deltaY: 9000, deltaMode: 0 })).toBe(2);
});
