import { expect, test } from 'vitest';
import { skyAt } from './sky';
import { sunTimes } from './time';

const sum = (c: readonly number[]) => c.reduce((a, b) => a + b, 0);

test('noon is bright, midnight is dark but lit by the moon, lamps and stars', () => {
  const noon = skyAt(12 * 60 + 15),
    night = skyAt(0);
  expect(noon.strength).toBeGreaterThan(5);
  expect(noon.lamps).toBe(0);
  expect(noon.day).toBe(1);
  expect(night.strength).toBeGreaterThan(0.2);
  expect(night.lamps).toBe(1);
  // Faces turned away from the moon can be read, and it stays far darker than a day.
  expect(Math.min(...night.around)).toBeGreaterThan(0.15);
  expect(night.strength).toBeLessThan(noon.strength / 3);
  expect(sum(noon.around)).toBe(0);
  expect(night.stars).toBe(1);
  expect(sum(night.horizon)).toBeLessThan(sum(noon.horizon) / 8);
});

test('low sun warms the horizon, and the sky glows where the sun sets', () => {
  const { set } = sunTimes();
  const late = skyAt(set - 25),
    noon = skyAt(12 * 60),
    dusk = skyAt(set + 15);
  expect(late.horizon[0] / late.horizon[2]).toBeGreaterThan(
    1.6 * (noon.horizon[0] / noon.horizon[2]),
  );
  expect(noon.horizon[2]).toBeGreaterThan(noon.horizon[0]); // blue haze, not grey
  expect(late.glow).toBeGreaterThan(0.8);
  expect(dusk.glow).toBeGreaterThan(0.8);
  // The glow stays in the west after sunset, while the light comes from the moon.
  expect(dusk.sun[0]).toBeLessThan(-0.9);
  expect(dusk.direction[0]).toBeGreaterThan(0);
  expect(noon.glow).toBe(0);
  expect(skyAt(0).glow).toBe(0);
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
