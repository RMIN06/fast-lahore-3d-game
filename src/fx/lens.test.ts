import { beforeEach, expect, it } from 'vitest';
import { useAppStore } from '../state/app-store';
import { focusOn, lens, smear, stepLens } from './lens';

const run = (each?: () => void) => {
  for (let i = 0; i < 90; i += 1) {
    each?.();
    stepLens(1 / 60);
  }
};
beforeEach(() => {
  useAppStore.getState().setSettings({ motionBlur: true });
  run();
});

it('smears while it is asked for, and stops by itself', () => {
  run(() => smear(0.8, 5));
  expect(lens.motion).toBeGreaterThan(0.75);
  run();
  expect(lens.motion).toBe(0);
});

it('gives a soft background and takes it back', () => {
  run(() => focusOn(4, 0.5));
  expect(lens.focus).toBe(4);
  expect(lens.soft).toBeGreaterThan(0.45);
  run();
  expect([lens.soft, lens.focus]).toEqual([0, 0]);
});

it('does nothing when the player has switched it off', () => {
  useAppStore.getState().setSettings({ motionBlur: false });
  run(() => {
    smear(1);
    focusOn(3);
  });
  expect([lens.motion, lens.soft]).toEqual([0, 0]);
});
