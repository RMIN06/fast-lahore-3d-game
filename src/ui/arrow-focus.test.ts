import { expect, test } from 'vitest';
import { nextBox, wrapBox } from './arrow-focus';
import type { Box } from './arrow-focus';

const box = (left: number, top: number, width = 100, height = 40): Box => ({
  left,
  top,
  right: left + width,
  bottom: top + height,
});

test('a menu in one column goes up and down, and round at the ends', () => {
  const menu = [0, 50, 100].map((top) => box(0, top));
  expect(nextBox(menu[0]!, menu, 'down')).toBe(1);
  expect(nextBox(menu[2]!, menu, 'up')).toBe(1);
  expect(nextBox(menu[2]!, menu, 'down')).toBe(-1);
  expect(nextBox(menu[1]!, menu, 'right')).toBe(-1);
  expect(wrapBox(menu[2]!, menu, 'down')).toBe(0);
  expect(wrapBox(menu[0]!, menu, 'up')).toBe(2);
});

test('tiles: sideways stays in the row, up and down keeps the column', () => {
  // 0 1 2
  // 3 4 5
  const tiles = [0, 1, 2, 3, 4, 5].map((i) =>
    box((i % 3) * 110, Math.floor(i / 3) * 110, 100, 100),
  );
  expect(nextBox(tiles[1]!, tiles, 'right')).toBe(2);
  expect(nextBox(tiles[2]!, tiles, 'right')).toBe(-1);
  expect(nextBox(tiles[1]!, tiles, 'down')).toBe(4);
  expect(nextBox(tiles[5]!, tiles, 'up')).toBe(2);
  expect(nextBox(tiles[3]!, tiles, 'left')).toBe(-1);
});

test('a short row is not skipped for a longer one behind it', () => {
  const from = box(240, 0);
  const rows = [box(0, 130), box(0, 260), box(120, 260), box(240, 260)];
  expect(nextBox(from, rows, 'down')).toBe(0);
});

test('a tilted phone: neighbours that overlap a little still count', () => {
  const a = box(0, 0),
    b = box(94, 3),
    c = box(2, 36);
  expect(nextBox(a, [b, c], 'right')).toBe(0);
  expect(nextBox(a, [b, c], 'down')).toBe(1);
});

test('works with boxes of the page, whose sides are getters', () => {
  class Rect implements Box {
    constructor(private readonly at: number) {}
    get left() {
      return 0;
    }
    get right() {
      return 100;
    }
    get top() {
      return this.at;
    }
    get bottom() {
      return this.at + 40;
    }
  }
  const menu = [0, 50, 100].map((top) => new Rect(top));
  expect(nextBox(menu[0]!, menu, 'down')).toBe(1);
  expect(wrapBox(menu[0]!, menu, 'up')).toBe(2);
  expect(wrapBox(menu[2]!, menu, 'down')).toBe(0);
});
