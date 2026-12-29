import { expect, test } from 'vitest';
import { BirdMind } from './npc-birds';
import type { Vec3 } from './npc';

const DT = 1 / 30;
const spots: Vec3[] = [
  [0, 0, 0],
  [24, 0, 0],
  [0, 0, 26],
  [30, 0, 30],
];
const noon = { minutes: 12 * 60, wet: false };

function come(mind: BirdMind, player = { x: -18, y: 0, z: 0, speed: 0 }) {
  for (let t = 0; t < 3; t += DT) mind.update(DT, player, [], noon);
}

test('they peck on the ground while nobody comes near', () => {
  const mind = new BirdMind(spots, () => 0.1);
  come(mind);
  expect(mind.visible).toBe(true);
  let pecks = 0;
  for (let t = 0; t < 30; t += DT) {
    mind.update(DT, { x: -18, y: 0, z: 0, speed: 0 }, [], noon);
    if (mind.birds.some((b) => b.peck > 0.5)) pecks += 1;
  }
  expect(mind.flights).toBe(0);
  expect(pecks).toBeGreaterThan(100);
  for (const b of mind.birds) expect(b.y).toBeLessThan(0.2);
});

test('they fly up before somebody who runs at them and come down on another lawn', () => {
  const mind = new BirdMind(spots, () => 0);
  come(mind);
  const { x, z } = mind.birds[0]!;
  let highest = 0,
    fastest = 0;
  const was = mind.birds.map((b) => [b.x, b.y, b.z]);
  for (let t = 0; t < 14; t += DT) {
    const player = { x: x - 12 + Math.min(12, t * 5), y: 0, z, speed: 5 };
    mind.update(DT, player, [], noon);
    mind.birds.forEach((b, i) => {
      const w = was[i]!;
      fastest = Math.max(
        fastest,
        Math.hypot(b.x - w[0]!, b.y - w[1]!, b.z - w[2]!) / DT,
      );
      was[i] = [b.x, b.y, b.z];
      highest = Math.max(highest, b.y);
    });
  }
  expect(mind.flights).toBe(1);
  expect(highest).toBeGreaterThan(2);
  expect(highest).toBeLessThan(12);
  // No bird jumps from one place to another.
  expect(fastest).toBeLessThan(25);
  for (const b of mind.birds) {
    expect(Math.hypot(b.x - x, b.z - z)).toBeGreaterThan(8);
    expect(b.y).toBeLessThan(0.2);
  }
});

test('people of the crowd frighten them only when they walk through', () => {
  const mind = new BirdMind(spots, () => 0);
  come(mind);
  const player = { x: -18, y: 0, z: 0, speed: 0 };
  const b = mind.birds[0]!;
  for (let t = 0; t < 3; t += DT)
    mind.update(DT, player, [[b.x + 7, 0, b.z]], noon);
  expect(mind.flights).toBe(0);
  for (let t = 0; t < 1; t += DT)
    mind.update(DT, player, [[b.x, 0, b.z]], noon);
  expect(mind.flights).toBe(1);
});

test('gone in the rain and at night', () => {
  const mind = new BirdMind(spots, () => 0);
  come(mind);
  const player = { x: -18, y: 0, z: 0, speed: 0 };
  for (let t = 0; t < 20; t += DT)
    mind.update(DT, player, [], { minutes: 12 * 60, wet: true });
  expect(mind.visible).toBe(false);
  for (let t = 0; t < 5; t += DT)
    mind.update(DT, player, [], { minutes: 22 * 60, wet: false });
  expect(mind.visible).toBe(false);
});
