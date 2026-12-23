import { expect, test } from 'vitest';
import {
  covers,
  fits,
  fitsAnywhere,
  index,
  lay,
  linePoints,
  newWindow,
  SIZE,
  sizeOf,
  turned,
} from './rules';
import type { Cell, Piece } from './rules';

const bar = (n: number): Cell[] =>
  Array.from({ length: n }, (_, i): Cell => [i, 0]);
const piece = (cells: Cell[], glazed = false): Piece => ({
  cells,
  glazed,
  tint: 1,
});

test('a new hand has three pieces, one of them glazed', () => {
  for (let i = 0; i < 30; i += 1) {
    const { hand } = newWindow();
    expect(hand).toHaveLength(3);
    expect(hand.filter((p) => p!.glazed)).toHaveLength(1);
  }
});

test('pieces turn and stay inside the window', () => {
  expect(sizeOf(turned(bar(3)))).toEqual([1, 3]);
  const { grid } = newWindow();
  expect(fits(grid, bar(3), SIZE - 3, 0)).toBe(true);
  expect(fits(grid, bar(3), SIZE - 2, 0)).toBe(false);
  let back: Cell[] = bar(3);
  for (let i = 0; i < 4; i += 1) back = turned(back);
  expect(back).toEqual(bar(3));
});

test('a glazed piece also fills its mirror image, only where it is free', () => {
  const w = newWindow();
  w.grid[index(7, 0)] = 1;
  expect(covers(w.grid, piece(bar(2), true), 0, 0)).toEqual({
    own: [0, 1],
    mirror: [index(6, 0)],
  });
  // Over the middle it is its own mirror image.
  expect(covers(w.grid, piece(bar(2), true), 3, 3).mirror).toEqual([]);
});

test('a full row opens, scores, and a streak adds more', () => {
  const w = newWindow();
  for (let x = 0; x < 4; x += 1) w.grid[index(x, 2)] = 1;
  w.hand = [piece(bar(4)), piece(bar(1)), undefined];
  const { window: next, opened, gained } = lay(w, 0, 4, 2)!;
  expect(opened).toHaveLength(8);
  expect(next.grid.every((c) => c === 0)).toBe(true);
  expect(gained).toBe(4 + 10);
  expect(next.streak).toBe(1);
  expect(linePoints(2, 1)).toBe(30);
  expect(linePoints(1, 3)).toBe(20);
  expect(lay(next, 0, 0, 0)).toBeUndefined(); // that slot is empty now
});

test('a glazed piece can close a row from both sides', () => {
  const w = newWindow();
  w.hand = [piece(bar(4), true), undefined, undefined];
  const { opened, window: next } = lay(w, 0, 0, 5)!;
  expect(opened).toHaveLength(8);
  expect(next.hand.filter(Boolean)).toHaveLength(3); // the next hand
});

test('it is over when no piece fits in any turn', () => {
  const w = newWindow();
  // Every second cell is filled: only single tiles fit.
  w.grid = w.grid.map((_, i) => ((i + Math.floor(i / SIZE)) % 2 ? 1 : 0));
  expect(fitsAnywhere(w.grid, bar(2))).toBe(false);
  w.hand = [piece(bar(1)), piece(bar(3)), piece(bar(2))];
  expect(lay(w, 0, 0, 0)!.window.over).toBe(true);
});
