import { describe, expect, test } from 'vitest';
import { freePlace, isFreePlace } from './free-place';
import type { Box, Size } from './free-place';

const box = (left: number, top: number, w: number, h: number): Box => ({
  left,
  top,
  right: left + w,
  bottom: top + h,
});
const small: Size = { width: 960, height: 540 },
  large: Size = { width: 1280, height: 720 };
const sizeIn = (sizes: Size[], width: number) =>
  sizes.find((s) => s.width === width)!;

describe('the place of the talk during a game', () => {
  test('is its own row while that is free', () => {
    const home = { left: 22, top: 300 };
    const taken = [box(22, 140, 120, 30), box(900, 20, 268, 500)];
    expect(freePlace(home, [{ width: 290, height: 80 }], taken, large)).toEqual(
      { ...home, width: 290 },
    );
  });

  test('is never on the strip along the bottom nor on the keys at the left', () => {
    for (const screen of [small, large]) {
      const taken = [
        box(20, 16, 190, 70),
        box(10, 140, 200, 130),
        box(10, screen.height - 60, screen.width - 20, 50),
        box(20, screen.height - 330, 240, 260),
        box(screen.width - 288, 20, 268, screen.height - 90),
      ];
      const sizes = [
        { width: 200, height: 150 },
        { width: 330, height: 100 },
      ];
      const spot = freePlace({ left: 10, top: 277 }, sizes, taken, screen);
      expect(isFreePlace(spot, sizeIn(sizes, spot.width), taken, screen)).toBe(
        true,
      );
    }
  });

  test('keeps out of the middle when the edge has room too', () => {
    const taken = [box(0, 100, 260, 440)];
    const spot = freePlace(
      { left: 22, top: 300 },
      [{ width: 290, height: 60 }],
      taken,
      small,
    );
    expect(spot.top + 60).toBeLessThanOrEqual(0.14 * small.height + 20);
  });

  test('stays whole on the screen when nothing is free', () => {
    const size = { width: 290, height: 90 };
    const spot = freePlace(
      { left: 22, top: 500 },
      [size],
      [box(0, 0, 960, 540)],
      small,
    );
    expect(spot.left).toBeGreaterThanOrEqual(0);
    expect(spot.top).toBeGreaterThanOrEqual(0);
    expect(spot.left + size.width).toBeLessThanOrEqual(960);
    expect(spot.top + size.height).toBeLessThanOrEqual(540);
  });
});
