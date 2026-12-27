import { beforeEach, expect, test } from 'vitest';
import { flat, LIE, MOST, RISE } from './flat';
import type { Look } from './flat';

// Plants that a vehicle has pressed down, and that get up again.

const HERE: Look = { x: 0, z: -5, dx: 0, dz: 1 };
const AWAY: Look = { x: 0, z: -40, dx: 0, dz: 1 };
const run = (seconds: number, look: Look, held?: () => boolean) => {
  for (let i = 0; i < seconds * 20; i += 1) flat.update(0.05, look, held);
};
beforeEach(() =>
  flat.grow([
    { kind: 'rose', x: 0, z: 0 },
    { kind: 'marigold', x: 0.5, z: 0 },
    { kind: 'rose', x: 3, z: 0 },
    { kind: 'mango', x: 0, z: 0 },
    { kind: 'cycad', x: 8, z: 0 },
    { kind: 'petunia', x: 0, z: 0, y: 7 },
    { kind: 'hedge', x: 0.1, z: 0 },
  ]),
);

test('flat under the wheel, and only what is there', () => {
  flat.fence(6);
  const before = flat.count;
  expect(flat.at(0)).toBeUndefined();
  expect(flat.flatten(0, 0, 0.6, 1, 0)).toBe(2);
  expect(flat.count).not.toBe(before);
  run(1, HERE);
  expect(flat.at(0)).toMatchObject({ down: 1, yaw: 1 });
  expect(flat.isFlat(1)).toBe(true);
  // Beside it, a tree, a balcony, and a hedge that has a box of its own.
  for (const i of [2, 3, 5, 6]) expect(flat.at(i)).toBeUndefined();
  // The wheel behind it changes nothing, and nothing is drawn anew for it.
  const now = flat.count;
  expect(flat.flatten(0, 0, 0.6, 2, 0)).toBe(0);
  run(1, HERE);
  expect(flat.count).toBe(now);
});

test('they get up after a while, but not before the eyes', () => {
  flat.flatten(0, 0, 0.2, 0, 0);
  run(LIE - 1, AWAY);
  expect(flat.isFlat(0)).toBe(true);
  run(20, HERE);
  expect(flat.isFlat(0)).toBe(true);
  // Something stands on it.
  run(5, AWAY, () => true);
  expect(flat.isFlat(0)).toBe(true);
  run(RISE / 2, { ...HERE, dz: -1 });
  const half = flat.at(0)!.down;
  expect(half).toBeGreaterThan(0.2);
  expect(half).toBeLessThan(0.8);
  run(RISE, HERE);
  expect(flat.at(0)).toBeUndefined();
  expect(flat.lying).toBe(0);
});

test('one with a stem only shakes', () => {
  expect(flat.flatten(8, 0, 0.3, 0, 0)).toBe(1);
  let most = 0;
  for (let i = 0; i < 60; i += 1) {
    flat.update(1 / 60, HERE);
    most = Math.max(most, flat.at(4)?.down ?? 0);
  }
  expect(most).toBeGreaterThan(0.02);
  expect(most).toBeLessThan(0.2);
  expect(flat.at(4)).toBeUndefined();
});

test('never too many: the oldest gets up first', () => {
  flat.grow(
    Array.from({ length: MOST + 30 }, (_, i) => ({
      kind: 'rose' as const,
      x: i,
      z: 0,
    })),
  );
  for (let i = 0; i < MOST + 30; i += 1) flat.lay(i, 0);
  run(RISE + 0.5, HERE);
  expect(flat.lying).toBe(MOST);
  expect(flat.at(29)).toBeUndefined();
  expect(flat.isFlat(30)).toBe(true);
  flat.home();
  expect(flat.lying).toBe(0);
  expect(flat.at(60)).toBeUndefined();
});
