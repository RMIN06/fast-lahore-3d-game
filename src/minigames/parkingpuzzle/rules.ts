// The parking puzzle without pictures: a yard of 6 × 6 squares, bikes (two
// squares) and carts (three) that roll only forwards and backwards, and one
// way out on the right. A slide of any length is one move.

export const SIZE = 6;
/** Your bike stands in this row and leaves to the right. */
export const EXIT_ROW = 2;

export interface Vehicle {
  /** 'A' is yours. */
  id: string;
  /** Lies along the row (rolls left and right); otherwise rolls up and down. */
  flat: boolean;
  /** The row or column it can never leave. */
  lane: number;
  length: number;
}
export interface Puzzle {
  vehicles: Vehicle[];
  /** First square of every vehicle along its lane. */
  start: number[];
}
export interface Move {
  vehicle: number;
  to: number;
}

/** Reads 36 letters, row by row; '.' is free. */
export function readPuzzle(text: string): Puzzle {
  if (text.length !== SIZE * SIZE)
    throw new Error(`A puzzle needs ${SIZE * SIZE} squares: "${text}"`);
  const ids = [...new Set(text.replaceAll('.', ''))].sort();
  if (ids[0] !== 'A') throw new Error('Your own bike (A) is missing');
  const start: number[] = [];
  const vehicles = ids.map((id) => {
    const cells = [...text].flatMap((c, i) => (c === id ? [i] : []));
    const first = cells[0]!,
      flat = cells[1] === first + 1,
      step = flat ? 1 : SIZE;
    const row = Math.floor(first / SIZE),
      col = first % SIZE;
    if (
      cells.length < 2 ||
      cells.length > 3 ||
      cells.some((c, i) => c !== first + i * step) ||
      (flat && col + cells.length > SIZE)
    )
      throw new Error(`Vehicle ${id} is broken in "${text}"`);
    start.push(flat ? col : row);
    return { id, flat, lane: flat ? row : col, length: cells.length };
  });
  if (!vehicles[0]!.flat || vehicles[0]!.lane !== EXIT_ROW)
    throw new Error('Your own bike must stand in the row of the way out');
  return { vehicles, start };
}

export const square = (v: Vehicle, at: number, i: number) =>
  v.flat ? v.lane * SIZE + at + i : (at + i) * SIZE + v.lane;

export function writePuzzle(p: Puzzle, at = p.start): string {
  const out = new Array<string>(SIZE * SIZE).fill('.');
  p.vehicles.forEach((v, k) => {
    for (let i = 0; i < v.length; i += 1) out[square(v, at[k]!, i)] = v.id;
  });
  return out.join('');
}

/** Which vehicle stands where; −1 is free. */
export function occupied(
  p: Puzzle,
  at: ArrayLike<number>,
  grid: Int8Array = new Int8Array(SIZE * SIZE),
): Int8Array {
  grid.fill(-1);
  p.vehicles.forEach((v, k) => {
    for (let i = 0; i < v.length; i += 1) grid[square(v, at[k]!, i)] = k;
  });
  return grid;
}

/** How far a vehicle can roll now: first and last possible square. */
export function range(
  p: Puzzle,
  at: ArrayLike<number>,
  k: number,
  grid = occupied(p, at),
): [number, number] {
  const v = p.vehicles[k]!;
  let lo = at[k]!,
    hi = lo;
  while (lo > 0 && grid[square(v, lo - 1, 0)]! < 0) lo -= 1;
  while (hi + v.length < SIZE && grid[square(v, hi + 1, v.length - 1)]! < 0)
    hi += 1;
  return [lo, hi];
}

export const free = (p: Puzzle, at: ArrayLike<number>) =>
  at[0] === SIZE - p.vehicles[0]!.length;

const keyOf = (at: ArrayLike<number>) => {
  let key = 0;
  for (let i = 0; i < at.length; i += 1) key = key * 5 + at[i]!;
  return key;
};
function readKey(key: number, n: number, out: Int8Array) {
  for (let i = n - 1; i >= 0; i -= 1) {
    out[i] = key % 5;
    key = Math.floor(key / 5);
  }
  return out;
}

/** Calls `each` for every position one move away. `at` is changed and put back. */
function neighbours(
  p: Puzzle,
  at: Int8Array,
  grid: Int8Array,
  each: (key: number, vehicle: number, to: number) => void,
) {
  occupied(p, at, grid);
  for (let k = 0; k < at.length; k += 1) {
    const [lo, hi] = range(p, at, k, grid),
      now = at[k]!;
    for (let to = lo; to <= hi; to += 1) {
      if (to === now) continue;
      at[k] = to;
      each(keyOf(at), k, to);
    }
    at[k] = now;
  }
}

/** Shortest way out from a position; undefined when there is none. */
export function solve(
  p: Puzzle,
  from: ArrayLike<number> = p.start,
  limit = 400_000,
): Move[] | undefined {
  const n = p.vehicles.length;
  const at = Int8Array.from(from),
    grid = new Int8Array(SIZE * SIZE);
  const first = keyOf(at);
  const came = new Map<number, { key: number; vehicle: number; to: number }>();
  came.set(first, { key: -1, vehicle: 0, to: 0 });
  const queue = [first];
  let found = free(p, at) ? first : -1;
  for (let i = 0; i < queue.length && found < 0; i += 1) {
    if (came.size > limit) return undefined;
    const key = queue[i]!;
    neighbours(p, readKey(key, n, at), grid, (next, vehicle, to) => {
      if (found >= 0 || came.has(next)) return;
      came.set(next, { key, vehicle, to });
      queue.push(next);
      if (vehicle === 0 && to === SIZE - p.vehicles[0]!.length) found = next;
    });
  }
  if (found < 0) return undefined;
  const way: Move[] = [];
  for (let k = found; k !== first; k = came.get(k)!.key) {
    const { vehicle, to } = came.get(k)!;
    way.push({ vehicle, to });
  }
  return way.reverse();
}

/**
 * Everything that can be reached from the start, with the number of moves each
 * position is away from freedom. For making levels.
 */
export function distances(
  p: Puzzle,
  limit: number,
): Map<number, number> | undefined {
  const n = p.vehicles.length,
    at = Int8Array.from(p.start),
    grid = new Int8Array(SIZE * SIZE);
  const seen = new Set([keyOf(at)]),
    all = [...seen];
  for (let i = 0; i < all.length; i += 1) {
    if (all.length > limit) return undefined;
    neighbours(p, readKey(all[i]!, n, at), grid, (next) => {
      if (seen.has(next)) return;
      seen.add(next);
      all.push(next);
    });
  }
  const far = new Map<number, number>();
  const queue = all.filter((k) => free(p, readKey(k, n, at)));
  for (const k of queue) far.set(k, 0);
  for (let i = 0; i < queue.length; i += 1) {
    const d = far.get(queue[i]!)! + 1;
    neighbours(p, readKey(queue[i]!, n, at), grid, (next) => {
      if (far.has(next)) return;
      far.set(next, d);
      queue.push(next);
    });
  }
  return far;
}

/** A random yard with this many bikes and carts, or undefined if it got too full. */
function scatter(random: () => number, bikes: number, carts: number) {
  const grid = new Array<string>(SIZE * SIZE).fill('.');
  const put = (
    id: string,
    flat: boolean,
    lane: number,
    at: number,
    n: number,
  ) => {
    const v = { id, flat, lane, length: n };
    for (let i = 0; i < n; i += 1)
      if (grid[square(v, at, i)] !== '.') return false;
    for (let i = 0; i < n; i += 1) grid[square(v, at, i)] = id;
    return true;
  };
  put('A', true, EXIT_ROW, Math.floor(random() * 3), 2);
  let name = 66;
  for (let k = 0; k < bikes + carts; k += 1) {
    const n = k < carts ? 3 : 2;
    let ok = false;
    for (let t = 0; t < 40 && !ok; t += 1) {
      const flat = random() < 0.45,
        lane = Math.floor(random() * SIZE);
      // Something lying in your own row could never get out of the way.
      if (flat && lane === EXIT_ROW) continue;
      ok = put(
        String.fromCharCode(name),
        flat,
        lane,
        Math.floor(random() * (SIZE - n + 1)),
        n,
      );
    }
    if (!ok) return undefined;
    name += 1;
  }
  return readPuzzle(grid.join(''));
}

/**
 * Makes a level: tries random yards, looks at everything that can happen in
 * each, and takes a position that needs `moves` moves (or nearly).
 */
export function makeLevel(
  random: () => number,
  moves: number,
  bikes: number,
  carts: number,
  tries: number,
  limit = 25_000,
): { yard: string; moves: number } | undefined {
  let best: { yard: string; moves: number } | undefined;
  for (let t = 0; t < tries; t += 1) {
    const p = scatter(random, bikes, carts);
    if (!p) continue;
    const far = distances(p, limit);
    if (!far?.size) continue;
    let pick = -1,
      d = 0;
    for (const [key, n] of far)
      if (n <= moves && n > d) {
        d = n;
        pick = key;
      }
    if (d <= (best?.moves ?? 0)) continue;
    best = {
      moves: d,
      yard: writePuzzle(p, [
        ...readKey(pick, p.vehicles.length, new Int8Array(p.vehicles.length)),
      ]),
    };
    if (d === moves) break;
  }
  return best;
}

/** One game: positions, the way back, and what counts as a move. */
export class Parking {
  readonly puzzle: Puzzle;
  at: number[];
  private readonly past: { vehicle: number; from: number }[] = [];

  constructor(yard: string) {
    this.puzzle = readPuzzle(yard);
    this.at = [...this.puzzle.start];
  }
  get moves() {
    return this.past.length;
  }
  get done() {
    return free(this.puzzle, this.at);
  }
  range(k: number) {
    return range(this.puzzle, this.at, k);
  }
  /** Rolls to a square; pushing the same one again is still the same move. */
  roll(k: number, to: number): boolean {
    const [lo, hi] = this.range(k);
    const from = this.at[k]!;
    if (to === from || to < lo || to > hi) return false;
    this.at[k] = to;
    const last = this.past.at(-1);
    if (last?.vehicle !== k) this.past.push({ vehicle: k, from });
    else if (last.from === to) this.past.pop();
    return true;
  }
  /** Takes back the last move; returns which vehicle rolled back. */
  undo(): number | undefined {
    const m = this.past.pop();
    if (!m) return undefined;
    this.at[m.vehicle] = m.from;
    return m.vehicle;
  }
  reset() {
    this.at = [...this.puzzle.start];
    this.past.length = 0;
  }
  hint(): Move | undefined {
    return this.done ? undefined : solve(this.puzzle, this.at)?.[0];
  }
}
