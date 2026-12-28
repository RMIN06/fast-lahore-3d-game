import { expect, it } from 'vitest';
import { ViewKeeper } from './view-keeper';

it('the eyes look as before when a game gives the camera back', () => {
  const keeper = new ViewKeeper();
  const look = { yaw: 1, pitch: -0.12 };
  keeper.step(false, look);
  expect(look.pitch).toBe(-0.12);
  // Two minutes of batting with the mouse.
  for (let i = 0; i < 100; i += 1) {
    keeper.step(true, look);
    look.pitch = Math.min(1.45, look.pitch + 0.05);
  }
  expect(look.pitch).toBeCloseTo(1.45);
  keeper.step(false, look);
  expect(look).toEqual({ yaw: 1, pitch: -0.12 });
  // On foot the mouse is free again.
  look.pitch = 0.6;
  keeper.step(false, look);
  expect(look.pitch).toBe(0.6);
});
