import { expect, test } from 'vitest';
import { skyAt } from './sky';

const sum = (c: readonly number[]) => c.reduce((a, b) => a + b, 0);

test('noon is bright, midnight is dark but lit by the moon, lamps and stars', () => {
  const noon = skyAt(12 * 60 + 15),
    night = skyAt(0);
  expect(noon.strength).toBeGreaterThan(5);
  expect(noon.lamps).toBe(0);
  expect(noon.day).toBe(1);
  expect(night.strength).toBeGreaterThan(0.2);
  expect(night.lamps).toBe(1);
  expect(night.stars).toBe(1);
  expect(sum(night.horizon)).toBeLessThan(sum(noon.horizon) / 8);
});

test('sunset is warmer than noon', () => {
  const dusk = skyAt(18 * 60 + 10),
    noon = skyAt(12 * 60);
  expect(dusk.horizon[0] / dusk.horizon[2]).toBeGreaterThan(
    1.6 * (noon.horizon[0] / noon.horizon[2]),
  );
});

test('the sky never jumps, and the light swaps only while it is off', () => {
  let before = skyAt(0);
  for (let m = 1; m <= 1440; m += 1) {
    const now = skyAt(m);
    for (const key of ['horizon', 'middle', 'zenith'] as const)
      now[key].forEach((v, i) =>
        expect(Math.abs(v - before[key][i]!)).toBeLessThan(0.03),
      );
    expect(Math.hypot(...now.direction)).toBeCloseTo(1);
    expect(now.direction[1]).toBeGreaterThan(-0.05);
    const turn = Math.hypot(
      ...now.direction.map((v, i) => v - before.direction[i]!),
    );
    if (turn > 0.2)
      expect(Math.min(now.strength, before.strength)).toBeLessThan(0.05);
    before = now;
  }
});
