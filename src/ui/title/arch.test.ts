import { describe, expect, it } from 'vitest';
import { archPath, between, openArch, pictureIn } from './arch';
import { hourAt, minutesAt } from './day';

const small = { x: 1000, y: 200, w: 300, h: 510 };
const screen = { w: 1600, h: 900 };

describe('the arch from page to page', () => {
  it('starts and ends exactly at its two windows', () => {
    const wide = openArch(screen.w, screen.h);
    for (const [t, rect] of [
      [0, small],
      [1, wide],
    ] as const)
      for (const side of ['x', 'y', 'w', 'h'] as const)
        expect(between(small, wide, t)[side]).toBeCloseTo(rect[side], 6);
  });

  it('is open so wide that the whole window lies in its straight part', () => {
    const { x, y, w, h } = openArch(screen.w, screen.h);
    expect(x).toBeLessThanOrEqual(0);
    expect(x + w).toBeGreaterThanOrEqual(screen.w);
    expect(y + 0.343 * h).toBeLessThanOrEqual(0);
    expect(y + h).toBeGreaterThanOrEqual(screen.h);
  });

  it('is always filled by the picture behind it', () => {
    const wide = openArch(screen.w, screen.h);
    for (let t = 0; t <= 1; t += 0.05) {
      const rect = between(small, wide, t),
        { s, x, y } = pictureIn(rect, screen);
      const left = Math.max(0, rect.x),
        right = Math.min(screen.w, rect.x + rect.w);
      expect(x).toBeLessThanOrEqual(left + 1);
      expect(x + screen.w * s).toBeGreaterThanOrEqual(right - 1);
      expect(y).toBeLessThanOrEqual(Math.max(0, rect.y) + 1);
      expect(y + screen.h * s).toBeGreaterThanOrEqual(
        Math.min(screen.h, rect.y + rect.h) - 1,
      );
    }
  });

  it('draws a closed outline', () => {
    expect(archPath(small)).toMatch(/^M1000\.0 710\.0 L.*Z$/);
  });
});

describe('the day while the campus loads', () => {
  it('runs from dawn to night and never leaves its hours', () => {
    expect(
      [-1, 0, 0.2, 0.5, 0.8, 1, 2].map((s) => hourAt(minutesAt(s))),
    ).toEqual([0, 0, 1, 2, 3, 4, 4]);
    expect(minutesAt(0)).toBe(360);
    expect(minutesAt(1)).toBe(1200);
  });
});
