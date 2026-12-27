import { describe, expect, test } from 'vitest';
import { Vector3 } from 'three';
import { BAND_POLE, starField } from './stars';

describe('the stars', () => {
  const { at, color, light, count } = starField();

  test('are a few thousand, all above the horizon, the same every night', () => {
    expect(count).toBeGreaterThan(2500);
    expect(count).toBeLessThan(6000);
    for (let i = 0; i < count; i += 1) {
      expect(at[i * 3 + 1]).toBeGreaterThanOrEqual(0);
      expect(
        Math.hypot(at[i * 3]!, at[i * 3 + 1]!, at[i * 3 + 2]!),
      ).toBeCloseTo(1, 4);
    }
    expect(starField().at).toEqual(at);
  });

  test('a few are bright and most are faint', () => {
    const lit = Array.from({ length: count }, (_, i) => light[i * 2]!);
    const over = (l: number) => lit.filter((x) => x > l).length;
    expect(over(1.5)).toBeGreaterThan(3);
    expect(over(1.5)).toBeLessThan(40);
    expect(over(0.5)).toBeGreaterThan(over(1.5) * 4);
    expect(over(0.2)).toBeLessThan(count * 0.4);
  });

  test('their colours are slight', () => {
    for (const c of color) {
      expect(c).toBeGreaterThan(0.55);
      expect(c).toBeLessThan(1.25);
    }
  });

  test('the band is denser than the sky beside it, and there is no grid', () => {
    const d = new Vector3();
    let inside = 0,
      beside = 0;
    const heights = new Set<number>();
    for (let i = 0; i < count; i += 1) {
      const off = Math.abs(d.fromArray(at, i * 3).dot(BAND_POLE));
      if (off < 0.15) inside += 1;
      else if (off > 0.5 && off < 0.65) beside += 1;
      heights.add(Math.round(at[i * 3 + 1]! * 1e5));
    }
    // Both strips are equally large.
    expect(inside).toBeGreaterThan(beside * 1.8);
    expect(heights.size).toBeGreaterThan(count * 0.95);
  });
});
