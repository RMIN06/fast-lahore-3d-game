import { expect, test } from 'vitest';
import { rng } from '../../systems/npc';
import {
  CALLS,
  REGISTER,
  along,
  arrive,
  excuse,
  fairSeconds,
  graceLeft,
  newRoll,
  rollStars,
  secondsLeft,
  tickRoll,
} from './roll';
import type { RollEvent } from './roll';

const run = (seconds: number, stop = Infinity) => {
  const r = newRoll('Me', seconds, rng(2));
  const events: (RollEvent & { at: number })[] = [];
  let t = 0;
  while (!r.over && t < stop) {
    const e = tickRoll(r, 0.05);
    t += 0.05;
    if (e) events.push({ ...e, at: t });
  }
  return { r, events, t };
};

test('the own name is read when it was promised', () => {
  for (const seconds of [20, 45, 63, 120]) {
    const { events, r } = run(seconds);
    const you = events.filter((e) => e.what === 'you');
    expect(you.length).toBe(CALLS);
    expect(Math.abs(you[0]!.at - seconds)).toBeLessThan(1.2);
    expect(r.over).toBe('absent');
    expect(new Set(r.names).size).toBe(r.names.length);
  }
  expect(new Set(REGISTER).size).toBe(REGISTER.length);
});

test('in time, late, and one excuse', () => {
  const a = run(30, 12).r;
  expect(secondsLeft(a)).toBeGreaterThan(16);
  arrive(a);
  expect(a.over).toBe('present');
  expect(rollStars(a, 18)).toBe(3);
  const b = run(30, 32).r;
  expect(b.calls).toBe(1);
  const before = graceLeft(b);
  expect(excuse(b)).toBe(true);
  expect(excuse(b)).toBe(false);
  expect(graceLeft(b)).toBeGreaterThan(before + 5);
  arrive(b);
  expect(b.over).toBe('late');
  expect(rollStars(b, 0)).toBe(1);
});

test('time for the way is fair', () => {
  const path: [number, number, number][] = [
    [0, 0, 0],
    [100, 0, 0],
    [100, 4, 10],
  ];
  const s = fairSeconds(path, 4, true);
  expect(s).toBeGreaterThan(110 / 4);
  expect(fairSeconds(path, 4, false)).toBeGreaterThan(s);
  // What stands in the way has its own time.
  expect(fairSeconds(path, 4, true, 5)).toBe(s + 5);
  const p = { x: 0, y: 0, z: 0, yaw: 0 };
  expect(along(path, 40, p)).toBe(true);
  expect(p.x).toBeCloseTo(40);
  expect(p.yaw).toBeCloseTo(-Math.PI / 2);
  expect(along(path, 400, p)).toBe(false);
});
