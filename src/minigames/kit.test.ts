import { expect, test } from 'vitest';
import { InputState } from '../systems/input-map';
import { Charger } from './kit';

/** Frames of `ms`, with events at their own times; collects what is fired. */
function run(
  ms: number,
  events: readonly (readonly [at: number, kind: 'down' | 'up', yaw?: number])[],
  can: (time: number) => boolean = () => true,
  keep = 0,
  resetAt = -1,
) {
  const input = new InputState();
  input.setContext('minigame');
  input.frame(0, 0);
  const charger = new Charger(1);
  const shots: { at: number; power: number; yaw: number }[] = [];
  const left = [...events];
  let full = 0;
  for (let now = ms; now < 3000; now += ms) {
    while (left.length && left[0]![0] <= now) {
      const [at, kind, yaw = 0] = left.shift()!;
      input[kind]('Mouse0', at, { yaw, pitch: 0 });
    }
    input.frame(now, ms / 1000);
    if (resetAt > now - ms && resetAt <= now) charger.reset(input);
    const shot = charger.fire(input, can(now / 1000), keep);
    full = Math.max(full, charger.value);
    if (shot)
      shots.push({
        at: input.time - shot.ago,
        power: shot.power,
        yaw: shot.yaw,
      });
  }
  return { shots, full };
}

test('the same shot at 144, 60 and 20 pictures per second', () => {
  for (const ms of [1000 / 144, 1000 / 60, 50]) {
    const { shots, full } = run(ms, [
      [212, 'down', 1],
      [845, 'up', 1.5],
    ]);
    expect(shots).toHaveLength(1);
    expect(shots[0]!.power).toBeCloseTo(0.633, 6);
    expect(shots[0]!.at).toBeCloseTo(0.845, 6);
    expect(shots[0]!.yaw).toBe(1.5); // the view when it was let go
    expect(full).toBeGreaterThan(0.55);
    expect(full).toBeLessThanOrEqual(0.634);
  }
});

test('a 5 ms tap between two pictures is a soft shot, a long hold a full one', () => {
  const tap = [
    [110, 'down'],
    [115, 'up'],
  ] as const;
  expect(run(50, tap).shots).toMatchObject([{ power: 0.15 }]);
  const long = [
    [110, 'down'],
    [2400, 'up'],
  ] as const;
  expect(run(50, long).shots).toMatchObject([{ power: 1 }]);
});

test('an early shot waits until it can be played, but not for ever', () => {
  const early = [
    [500, 'down'],
    [800, 'up'],
  ] as const;
  const from = (s: number) => (t: number) => t >= s;
  const kept = run(20, early, from(1.1), 0.35).shots;
  expect(kept).toHaveLength(1);
  expect(kept[0]!.power).toBeCloseTo(0.3, 6);
  expect(kept[0]!.at).toBeCloseTo(0.8, 6);
  expect(run(20, early, from(1.3), 0.35).shots).toHaveLength(0);
  expect(run(20, early, from(1.1)).shots).toHaveLength(0);
});

test('after reset only what is held from then on counts', () => {
  const held = [
    [100, 'down'],
    [1000, 'up'],
  ] as const;
  const { shots } = run(20, held, undefined, 0, 600);
  expect(shots).toHaveLength(1);
  expect(shots[0]!.power).toBeCloseTo(0.4, 6);
  // Let go before the charging began.
  expect(run(20, held, undefined, 0.5, 1000).shots).toHaveLength(0);
});

test('the old way by frames still works', () => {
  const charger = new Charger(1);
  for (let i = 0; i < 5; i += 1)
    expect(charger.update(0.1, true)).toBeUndefined();
  expect(charger.value).toBeCloseTo(0.5, 9);
  expect(charger.update(0.1, false)).toBeCloseTo(0.5, 9);
  expect(charger.update(0.1, false)).toBeUndefined();
});
