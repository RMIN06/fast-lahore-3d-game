import { Vector3, Vector4 } from 'three';
import { expect, test } from 'vitest';
import { makeLampGlow } from './lamp-glow';
import { lampLight, mergeLamps, nearestLamps } from './lamps';

const slots = () => Array.from({ length: 2 }, () => new Vector4());

test('the two globes of a post become one light', () => {
  expect(
    mergeLamps([
      [0, 3, 0],
      [0.84, 3, 0],
      [10, 3, 0],
    ]),
  ).toEqual([
    [0.42, 3, 0],
    [10, 3, 0],
  ]);
});

test('nearest lamps fill the slots; the last one fades before it is swapped', () => {
  const s = slots();
  nearestLamps(
    [
      [30, 3, 0],
      [2, 3, 0],
      [31, 3, 0],
    ],
    new Vector3(),
    1,
    s,
  );
  expect(s[0]!.toArray()).toEqual([2, 3, 0, 1]);
  expect(s[1]!.x).toBe(30);
  expect(s[1]!.w).toBeLessThan(0.2);
});

test('by day every slot is off', () => {
  const s = slots();
  nearestLamps([[2, 3, 0]], new Vector3(), 0, s);
  expect(s.every((v) => v.w === 0)).toBe(true);
});

test('used slots stand in front of the empty ones, brightest first: the shader stops at the first empty one', () => {
  const s = Array.from({ length: 8 }, () => new Vector4(1, 1, 1, 1));
  const posts = Array.from(
    { length: 30 },
    (_, i) => [i * 4 - 20, 3, (i % 5) * 7] as const,
  );
  for (const x of [-60, -40, 0, 15, 60, 130, 400]) {
    nearestLamps(posts, new Vector3(x, 1.7, 3), 0.8, s);
    const w = s.map((v) => v.w);
    expect(w).toEqual([...w].sort((a, b) => b - a));
    expect(Math.min(...w)).toBeGreaterThanOrEqual(0);
  }
});

test('pools of light take over where the shader slots fade out', () => {
  const posts = Array.from({ length: 12 }, (_, i) => [i * 6, 3, 0] as const);
  nearestLamps(posts, new Vector3(), 0.8, slots());
  // The third lamp is the first without a slot: by there the pools are fully lit.
  expect(lampLight.value.x).toBe(0.8);
  expect(lampLight.value.z).toBe(12);
  expect(lampLight.value.y).toBeLessThan(12);
  nearestLamps(posts, new Vector3(), 0, slots());
  expect(lampLight.value.x).toBe(0);
});

test('every globe glows, but only lamps on posts light the ground', () => {
  const glow = makeLampGlow(
    [
      [0, 3, 0],
      [0.84, 3, 0],
      [9, 8, 0],
    ],
    [
      [0.42, 3, 0],
      [9, 8, 0],
    ],
  );
  const spot = glow.geometry.getAttribute('spot');
  expect(spot.count).toBe(4);
  expect([0, 1, 2, 3].map((i) => spot.getW(i) > 0)).toEqual([
    false,
    false,
    false,
    true,
  ]);
});
