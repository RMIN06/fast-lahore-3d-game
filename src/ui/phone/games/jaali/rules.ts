// Jaali: fit pieces of tile into an 8 × 8 lattice window (a jaali, as in the
// old houses of Lahore). A full row or column opens and lets the light in. The
// glazed piece of each hand is laid twice: its mirror image on the other half
// of the window fills whatever is free there. Pure rules; own design.

export const SIZE = 8;
export type Cell = readonly [number, number];
export interface Piece {
  cells: Cell[];
  glazed: boolean;
  /** Colour number, so a piece keeps its colour on the board. */
  tint: number;
}
export interface Window {
  /** 0 is open, otherwise tint + 1. Row by row. */
  grid: number[];
  hand: (Piece | undefined)[];
  score: number;
  lines: number;
  /** Moves in a row that opened something. */
  streak: number;
  laid: number;
  over: boolean;
}

const shape = (...rows: string[]): Cell[] =>
  rows.flatMap((row, y) =>
    [...row].flatMap((c, x): Cell[] => (c === '#' ? [[x, y]] : [])),
  );
/** Shape, and how often it comes. */
const SHAPES: readonly [Cell[], number][] = [
  [shape('#'), 2],
  [shape('##'), 4],
  [shape('###'), 5],
  [shape('####'), 3],
  [shape('#####'), 1],
  [shape('##', '##'), 5],
  [shape('#.', '##'), 5],
  [shape('#..', '###'), 3],
  [shape('..#', '###'), 3],
  [shape('.#.', '###'), 3],
  [shape('##.', '.##'), 2],
  [shape('.##', '##.'), 2],
  [shape('#..', '#..', '###'), 2],
  [shape('.#.', '###', '.#.'), 1],
  [shape('###', '###'), 1],
  [shape('#.#', '###'), 1],
];
const WEIGHT = SHAPES.reduce((s, [, w]) => s + w, 0);

/** Width and height. */
export const sizeOf = (cells: readonly Cell[]): Cell => [
  Math.max(...cells.map((c) => c[0])) + 1,
  Math.max(...cells.map((c) => c[1])) + 1,
];
/** A quarter turn to the right. */
export function turned(cells: readonly Cell[]): Cell[] {
  const [, h] = sizeOf(cells);
  return cells.map(([x, y]): Cell => [h - 1 - y, x]);
}

export const index = (x: number, y: number) => y * SIZE + x;

/** Do the cells of a piece fit with its corner at (x, y)? */
export const fits = (
  grid: readonly number[],
  cells: readonly Cell[],
  x: number,
  y: number,
): boolean =>
  cells.every(([cx, cy]) => {
    const px = x + cx,
      py = y + cy;
    return px >= 0 && py >= 0 && px < SIZE && py < SIZE && !grid[index(px, py)];
  });

/** Somewhere, in some turn. */
export function fitsAnywhere(
  grid: readonly number[],
  cells: readonly Cell[],
): boolean {
  let now = [...cells];
  for (let turn = 0; turn < 4; turn += 1, now = turned(now))
    for (let y = 0; y < SIZE; y += 1)
      for (let x = 0; x < SIZE; x += 1) if (fits(grid, now, x, y)) return true;
  return false;
}

/** Every cell a move would fill: the piece, then what the mirror adds. */
export function covers(
  grid: readonly number[],
  piece: Pick<Piece, 'cells' | 'glazed'>,
  x: number,
  y: number,
): { own: number[]; mirror: number[] } {
  const own = piece.cells.map(([cx, cy]) => index(x + cx, y + cy));
  const mirror = piece.glazed
    ? piece.cells
        .map(([cx, cy]) => index(SIZE - 1 - x - cx, y + cy))
        .filter((i) => !grid[i] && !own.includes(i))
    : [];
  return { own, mirror };
}

function draw(random: () => number, glazed: boolean): Piece {
  let r = random() * WEIGHT,
    pick = SHAPES.length - 1;
  for (let i = 0; i < SHAPES.length; i += 1) {
    r -= SHAPES[i]![1];
    if (r < 0) {
      pick = i;
      break;
    }
  }
  let cells = SHAPES[pick]![0];
  for (let t = Math.floor(random() * 4); t > 0; t -= 1) cells = turned(cells);
  return { cells, glazed, tint: glazed ? 0 : 1 + (pick % 4) };
}

/** Three pieces, one of them glazed; at least one can be laid. */
function newHand(grid: readonly number[], random: () => number): Piece[] {
  const glazed = Math.floor(random() * 3);
  let hand: Piece[] = [];
  for (let tries = 0; tries < 12; tries += 1) {
    hand = [0, 1, 2].map((i) => draw(random, i === glazed));
    if (hand.some((p) => fitsAnywhere(grid, p.cells))) return hand;
  }
  // Nearly full: the smallest tile still finds its gap.
  hand[0] = { cells: SHAPES[0]![0], glazed: glazed === 0, tint: 1 };
  return hand;
}

export function newWindow(random: () => number = Math.random): Window {
  const grid = Array.from({ length: SIZE * SIZE }, () => 0);
  return {
    grid,
    hand: newHand(grid, random),
    score: 0,
    lines: 0,
    streak: 0,
    laid: 0,
    over: false,
  };
}

/** Full rows and columns as lists of cells. */
export function fullLines(grid: readonly number[]): number[][] {
  const lines: number[][] = [];
  for (let n = 0; n < SIZE; n += 1) {
    const row = Array.from({ length: SIZE }, (_, i) => index(i, n)),
      column = Array.from({ length: SIZE }, (_, i) => index(n, i));
    for (const line of [row, column])
      if (line.every((i) => grid[i])) lines.push(line);
  }
  return lines;
}

/** 10 for one line, 30 for two, 60 for three…, more in a streak. */
export const linePoints = (lines: number, streak: number) =>
  lines ? 5 * lines * (lines + 1) + 5 * (streak - 1) : 0;

export interface Laid {
  window: Window;
  /** Cells that opened, for the light. */
  opened: number[];
  mirrored: number;
  gained: number;
}
/** Lays piece `slot` with its corner at (x, y). Undefined when it does not fit. */
export function lay(
  w: Window,
  slot: number,
  x: number,
  y: number,
  random: () => number = Math.random,
): Laid | undefined {
  const piece = w.hand[slot];
  if (!piece || w.over || !fits(w.grid, piece.cells, x, y)) return undefined;
  const { own, mirror } = covers(w.grid, piece, x, y);
  const grid = [...w.grid];
  for (const i of [...own, ...mirror]) grid[i] = piece.tint + 1;
  const lines = fullLines(grid);
  const opened = [...new Set(lines.flat())];
  for (const i of opened) grid[i] = 0;
  const streak = lines.length ? w.streak + 1 : 0;
  const gained = own.length + mirror.length + linePoints(lines.length, streak);
  let hand = w.hand.map((p, i) => (i === slot ? undefined : p));
  if (hand.every((p) => !p)) hand = newHand(grid, random);
  return {
    window: {
      grid,
      hand,
      score: w.score + gained,
      lines: w.lines + lines.length,
      streak,
      laid: w.laid + 1,
      over: !hand.some((p) => p && fitsAnywhere(grid, p.cells)),
    },
    opened,
    mirrored: mirror.length,
    gained,
  };
}
