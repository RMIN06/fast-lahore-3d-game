import { beforeEach, expect, it } from 'vitest';
import { clearTo, clearView, stepClear, wantedReach } from './clear-view';

const reach = () => clearView.uClear.value.x;
const run = (behind: boolean, ride = 0, pictures = 240) => {
  for (let i = 0; i < pictures; i += 1) {
    if (ride) clearTo(ride, 1.4);
    stepClear(1 / 60, behind);
  }
};
beforeEach(() => stepClear(1, false));

it('keeps the way to the vehicle free, and only the last metre on foot', () => {
  expect(wantedReach(true, 6)).toBeCloseTo(5.7);
  expect(wantedReach(true, 0)).toBe(1);
  expect(wantedReach(true, 0.4)).toBe(1); // the arm is short before a wall
});

it('changes nothing with the own eyes, also in a vehicle', () => {
  expect(wantedReach(false, 6)).toBe(0);
  run(true, 6);
  stepClear(1 / 60, false);
  expect(reach()).toBe(0);
});

it('opens within a third of a second and goes back after getting out', () => {
  run(true, 6, 20);
  expect(reach()).toBeGreaterThan(5);
  run(true, 6);
  expect(reach()).toBeCloseTo(5.7, 1);
  expect(clearView.uClear.value.y).toBe(1.4);
  run(true, 0, 6);
  expect(reach()).toBeGreaterThan(4); // glides, does not jump
  run(true);
  expect(reach()).toBeCloseTo(1, 1);
});
