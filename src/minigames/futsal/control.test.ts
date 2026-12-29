import { describe, expect, test } from 'vitest';
import { InputState } from '../../systems/input-map';
import {
  PassKey,
  cornerFor,
  intoRun,
  mateFor,
  timeToBall,
  wayOf,
} from './control';
import type { Body } from './think';

const man = (a: number, b: number, more: Partial<Body> = {}): Body => ({
  a,
  b,
  va: 0,
  vb: 0,
  team: 0,
  keeper: false,
  you: false,
  ...more,
});
const free = () => 1;

test('the keys mean the same on the screen from both side lines', () => {
  const out = { a: 0, b: 0 };
  expect(wayOf({ forward: 0, right: 1 }, 1, out)).toEqual({ a: 1, b: 0 });
  expect(wayOf({ forward: 0, right: 1 }, -1, out)).toEqual({ a: -1, b: 0 });
  // Up is away from the camera, which stands at +b or at -b.
  expect(wayOf({ forward: 1, right: 0 }, 1, out).b).toBe(-1);
  expect(wayOf({ forward: 1, right: 0 }, -1, out).b).toBe(1);
  const { a, b } = wayOf({ forward: 1, right: 1 }, 1, out);
  expect(Math.hypot(a, b)).toBeCloseTo(1);
  expect(wayOf({ forward: 0, right: 0 }, 1, out)).toEqual({ a: 0, b: 0 });
});

test('the pass goes to the mate nearest to the held direction', () => {
  const men = [
    man(0, 0, { you: true }),
    man(6, 5),
    man(6, -5),
    man(-10, 0, { keeper: true }),
    man(2, 0, { team: 1 }),
  ];
  expect(mateFor(men, 0, 0.7, 0.7, free)).toBe(1);
  expect(mateFor(men, 0, 0.7, -0.7, free)).toBe(2);
  expect(mateFor(men, 0, 0, 1, free)).toBe(1);
  // The own keeper only when you point at him.
  expect(mateFor(men, 0, -1, 0, free)).toBe(3);
  // No key: whoever is free, never the keeper and never a rival.
  expect(mateFor(men, 0, 0, 0, (n) => (n === 2 ? 1.2 : -0.5))).toBe(2);
  expect(mateFor([men[0]!, men[4]!], 0, 1, 0, free)).toBe(-1);
});

test('of two in about the same direction the free one gets the pass', () => {
  const men = [man(0, 0, { you: true }), man(6, 0.4), man(6, -0.6)];
  expect(mateFor(men, 0, 1, 0, (n) => (n === 1 ? -1 : 1))).toBe(2);
  // But never against what you clearly point at.
  men[2] = man(3, -5);
  expect(mateFor(men, 0, 1, 0, (n) => (n === 1 ? -1 : 1))).toBe(1);
});

describe('the pass key', () => {
  const FPS = 60;
  /** Down at `from`, up at `to` (s); the ball is there from `ball` on. */
  const press = (from: number, to: number, ball = 0) => {
    const input = new InputState(),
      key = new PassKey();
    input.setContext('minigame');
    for (let i = 0; i < 2 * FPS; i += 1) {
      const now = i / FPS,
        next = now + 1 / FPS;
      input.frame(now * 1000, 1 / FPS, { yaw: 0, pitch: 0 });
      const held = key.fire(input, now >= ball, 0.3, 1 / FPS);
      if (held !== undefined) return { at: now, held };
      if (from >= now && from < next) input.down('KeyJ', from * 1000);
      if (to >= now && to < next) input.up('KeyJ', to * 1000);
    }
    return undefined;
  };
  test('a tap goes to the feet, two pictures after the finger', () => {
    const { at, held } = press(0.5, 0.56)!;
    expect(at).toBeLessThan(0.56 + 2.1 / FPS);
    expect(intoRun(held)).toBe(0);
  });
  test('held it goes into the run, the longer the further', () => {
    const short = press(0.5, 0.8)!,
      long = press(0.5, 1.05)!;
    expect(intoRun(short.held)).toBeGreaterThan(0);
    expect(intoRun(long.held)).toBeGreaterThan(intoRun(short.held));
    // Held for ever it goes by itself.
    expect(press(0.5, 9)!.at).toBeLessThan(1.3);
  });
  test('pressed just before the ball comes it is not lost', () => {
    expect(press(0.5, 0.56, 0.7)!.at).toBeCloseTo(0.7, 1);
    expect(press(0.5, 0.56, 1.2)).toBeUndefined();
  });
});

test('a shot stays between the posts and away from the keeper', () => {
  for (const lift of [-1, 0, 1])
    for (const keeper of [-0.6, 0, 0.6])
      for (const help of [0, 0.5, 0.8]) {
        const b = cornerFor(lift, keeper, 2, 1.5, help);
        expect(Math.abs(b)).toBeLessThanOrEqual(1.2);
        if (lift) expect(Math.sign(b)).toBe(lift);
        else if (keeper && help) expect(Math.sign(b)).toBe(-Math.sign(keeper));
      }
});

test('the defender who stands between ball and goal is the better one', () => {
  // The own goal is at -a.
  const before = timeToBall(man(-3, 0), 0, 0, 1, 4),
    behind = timeToBall(man(3, 0), 0, 0, 1, 4);
  expect(before).toBeLessThan(behind);
  expect(timeToBall(man(-3, 0, { va: 4 }), 0, 0, 1, 4)).toBeLessThan(before);
});
