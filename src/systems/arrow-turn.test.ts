import { expect, test } from 'vitest';
import { ArrowTurn, TURN_SPEED } from './arrow-turn';

const turnFor = (seconds: number, fps: number) => {
  const turn = new ArrowTurn();
  let angle = 0;
  for (let i = 0; i < seconds * fps; i += 1) angle += turn.step(1, 1 / fps);
  return angle;
};

test('the angle depends on the time, not on the frame rate', () => {
  expect(turnFor(1, 20)).toBeCloseTo(turnFor(1, 120), 6);
  expect(turnFor(1, 60)).toBeGreaterThan(TURN_SPEED * 0.9);
  expect(turnFor(1, 60)).toBeLessThan(TURN_SPEED);
});

test('it starts and stops softly, and comes to rest', () => {
  const turn = new ArrowTurn();
  const first = turn.step(-1, 1 / 60);
  expect(first).toBeLessThan(0);
  expect(Math.abs(first)).toBeLessThan((TURN_SPEED / 60) * 0.3);
  for (let i = 0; i < 60; i += 1) turn.step(-1, 1 / 60);
  expect(turn.step(0, 1 / 60)).toBeLessThan(0);
  for (let i = 0; i < 40; i += 1) turn.step(0, 1 / 60);
  expect(turn.turning).toBe(false);
  expect(turn.step(0, 1 / 60)).toBe(0);
});
