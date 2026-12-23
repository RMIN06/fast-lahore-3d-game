import { expect, test } from 'vitest';
import { canMove, newBoard, slide } from './rules';
import type { Board } from './rules';

const board = (rows: number[][]): Board => ({
  ...newBoard(() => 0),
  tiles: rows.flatMap((row, y) =>
    row.flatMap((value, x) =>
      value
        ? [{ id: 100 + y * 4 + x, value, x, y, state: 'still' as const }]
        : [],
    ),
  ),
});
const rowsOf = (b: Board, without = true) => {
  const rows = Array.from({ length: 4 }, () => [0, 0, 0, 0]);
  for (const t of b.tiles)
    if (!t.gone && !(without && t.state === 'new')) rows[t.y]![t.x] = t.value;
  return rows;
};

test('a new board has two tiles', () => {
  expect(newBoard().tiles).toHaveLength(2);
});

test('equal numbers join once per move, nearest the wall first', () => {
  const b = slide(
    board([
      [2, 2, 2, 0],
      [2, 2, 2, 2],
      [4, 0, 4, 8],
      [0, 0, 0, 0],
    ]),
    'left',
    () => 0.999,
  )!;
  expect(rowsOf(b)).toEqual([
    [4, 2, 0, 0],
    [4, 4, 0, 0],
    [8, 8, 0, 0],
    [0, 0, 0, 0],
  ]);
  expect(b.score).toBe(4 + 4 + 4 + 8);
  const r = slide(board([[2, 2, 2, 0], [], [], []]), 'right')!;
  expect(rowsOf(r)[0]).toEqual([0, 0, 2, 4]);
});

test('up and down work on columns', () => {
  const rows = [[2], [0], [2], [4]].map((r) => [...r, 0, 0, 0]);
  expect(rowsOf(slide(board(rows), 'up')!).map((r) => r[0])).toEqual([
    4, 4, 0, 0,
  ]);
  expect(rowsOf(slide(board(rows), 'down')!).map((r) => r[0])).toEqual([
    0, 0, 4, 4,
  ]);
});

test('a move that changes nothing is not a move; a stuck board is over', () => {
  const b = board([[2, 4, 0, 0], [], [], []]);
  expect(slide(b, 'left')).toBeUndefined();
  const full = board([
    [2, 4, 2, 4],
    [4, 2, 4, 2],
    [2, 4, 2, 4],
    [4, 2, 4, 8],
  ]);
  expect(canMove(full)).toBe(false);
  full.tiles[0]!.value = 4;
  expect(canMove(full)).toBe(true);
});

test('reaching 2048 wins, and the joined tiles are swept away next time', () => {
  const b = slide(board([[1024, 1024, 0, 0], [], [], []]), 'left')!;
  expect(b.won).toBe(true);
  expect(b.tiles.filter((t) => t.gone)).toHaveLength(2);
  expect(slide(b, 'down')!.tiles.filter((t) => t.gone)).toHaveLength(0);
});
