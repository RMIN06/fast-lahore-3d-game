// 2048: a 4 × 4 board where equal numbers slide together. Tiles keep their own
// id, so the picture can move them. Pure rules; the picture is Twenty48.tsx.

export const SIZE = 4;
export type Way = 'up' | 'down' | 'left' | 'right';
export interface Tile {
  id: number;
  value: number;
  x: number;
  y: number;
  /** What it became in the last move. */
  state: 'new' | 'joined' | 'still';
  /** Slides under the tile it joined and is gone after the next move. */
  gone?: boolean;
}
export interface Board {
  tiles: Tile[];
  score: number;
  /** Points of the last move. */
  gained: number;
  moves: number;
  nextId: number;
  /** 2048 has been reached; one may go on. */
  won: boolean;
  over: boolean;
}

const live = (b: Board) => b.tiles.filter((t) => !t.gone);
const at = (tiles: readonly Tile[], x: number, y: number) =>
  tiles.find((t) => t.x === x && t.y === y);

function add(b: Board, random: () => number) {
  const tiles = live(b);
  const free: [number, number][] = [];
  for (let y = 0; y < SIZE; y += 1)
    for (let x = 0; x < SIZE; x += 1) if (!at(tiles, x, y)) free.push([x, y]);
  const cell = free[Math.floor(random() * free.length)];
  if (!cell) return;
  b.tiles.push({
    id: b.nextId,
    value: random() < 0.9 ? 2 : 4,
    x: cell[0],
    y: cell[1],
    state: 'new',
  });
  b.nextId += 1;
}

export function newBoard(random: () => number = Math.random): Board {
  const b: Board = {
    tiles: [],
    score: 0,
    gained: 0,
    moves: 0,
    nextId: 1,
    won: false,
    over: false,
  };
  add(b, random);
  add(b, random);
  return b;
}

/** Can anything still move? */
export function canMove(b: Board): boolean {
  const tiles = live(b);
  if (tiles.length < SIZE * SIZE) return true;
  return tiles.some((t) =>
    [at(tiles, t.x + 1, t.y), at(tiles, t.x, t.y + 1)].some(
      (o) => o?.value === t.value,
    ),
  );
}

/** The board after a move, or undefined when nothing would move. */
export function slide(
  b: Board,
  way: Way,
  random: () => number = Math.random,
): Board | undefined {
  const flat = way === 'left' || way === 'right',
    back = way === 'right' || way === 'down';
  const from = live(b);
  const next: Board = {
    ...b,
    tiles: [],
    gained: 0,
    moves: b.moves + 1,
  };
  let moved = false;
  for (let line = 0; line < SIZE; line += 1) {
    const row = from
      .filter((t) => (flat ? t.y : t.x) === line)
      .sort((p, q) => (flat ? p.x - q.x : p.y - q.y) * (back ? -1 : 1));
    let place = 0;
    let last: Tile | undefined;
    const put = (n: number) => (back ? SIZE - 1 - n : n);
    for (const t of row) {
      if (last && last.value === t.value && last.state !== 'joined') {
        // Both slide to the same cell; the new tile appears on top of them.
        const { x, y } = last;
        last.gone = true;
        next.tiles.push({ ...t, x, y, state: 'still', gone: true });
        last = {
          id: next.nextId,
          value: t.value * 2,
          x,
          y,
          state: 'joined',
        };
        next.nextId += 1;
        next.tiles.push(last);
        next.gained += last.value;
        if (last.value >= 2048) next.won = true;
        moved = true;
        continue;
      }
      const x = flat ? put(place) : line,
        y = flat ? line : put(place);
      if (x !== t.x || y !== t.y) moved = true;
      last = { id: t.id, value: t.value, x, y, state: 'still' };
      next.tiles.push(last);
      place += 1;
    }
  }
  if (!moved) return undefined;
  next.score += next.gained;
  add(next, random);
  next.over = !canMove(next);
  return next;
}
