import { expect, test } from 'vitest';
import { Vector3 } from 'three';
import { Tumble } from './tumble';

const run = (t: Tumble, seconds: number, floor = 0) => {
  let low = Infinity;
  for (let i = 0; i < seconds * 60 && t.awake; i += 1) {
    t.step(1 / 60, floor);
    low = Math.min(low, t.y);
  }
  return low;
};
/** Its own up in the world: 1 stands, 0 lies. */
const stands = (t: Tumble) =>
  Math.abs(new Vector3(0, 1, 0).applyQuaternion(t.q).y);

test('a box that stands stays where it is', () => {
  const t = new Tumble([0.3, 0.5, 0.35]);
  t.y = 0.5;
  t.wake();
  run(t, 3);
  expect(t.awake).toBe(false);
  expect(stands(t)).toBeGreaterThan(0.999);
  expect(Math.hypot(t.x, t.z)).toBeLessThan(0.01);
  expect(t.y).toBeCloseTo(0.5, 1);
});

test('a thrown one flies, turns over, lands and lies on the ground', () => {
  const t = new Tumble([0.3, 0.5, 0.35]);
  t.y = 2.5;
  t.vx = 9;
  t.vy = 3;
  t.wz = -7;
  t.wake();
  const low = run(t, 12, 2);
  expect(t.awake).toBe(false);
  expect(t.x).toBeGreaterThan(4);
  expect(t.x).toBeLessThan(25);
  expect(low).toBeGreaterThan(2.15); // never sinks in
  const flat = [0.3, 0.35, 0.5].some((h) => Math.abs(t.y - 2 - h) < 0.05);
  expect(flat, `rests at ${t.y - 2}`).toBe(true);
});

test('it gains nothing from the ground, however it falls', () => {
  for (let k = 0; k < 40; k += 1) {
    const t = new Tumble([0.19, 0.36, 0.19]);
    t.y = 1.5;
    t.q.set(Math.sin(k), Math.cos(k * 2), Math.sin(k * 3), 0.4).normalize();
    t.vx = (k % 9) + 1;
    t.wx = (k % 5) - 2;
    t.wz = -(k % 7);
    t.wake();
    let high = 0;
    for (let i = 0; i < 600; i += 1) {
      t.step(1 / 60, 0);
      if (i > 90) high = Math.max(high, t.y);
    }
    expect(high, `throw ${k}`).toBeLessThan(1.3);
    expect(t.awake).toBe(false);
  }
});
