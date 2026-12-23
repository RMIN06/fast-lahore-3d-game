// Snake: a grid, a snake, a samosa. Pure rules; the picture is Snake.tsx.

export const COLS = 15,
  ROWS = 17;
export type Cell = readonly [number, number];
export type Way = 'up' | 'down' | 'left' | 'right';
const STEP: Record<Way, Cell> = {
  up: [0, -1],
  down: [0, 1],
  left: [-1, 0],
  right: [1, 0],
};
const OPPOSITE: Record<Way, Way> = {
  up: 'down',
  down: 'up',
  left: 'right',
  right: 'left',
};

export interface Snake {
  /** Head first. */
  body: Cell[];
  /** Where the tail was before the last step, for smooth drawing. */
  left: Cell;
  way: Way;
  /** Turns pressed ahead of time, at most two. */
  turns: Way[];
  food: Cell;
  /** Hot chai: worth more, but it gets cold (steps left). */
  chai: { at: Cell; steps: number } | undefined;
  eaten: number;
  score: number;
  grow: number;
  phase: 'ready' | 'on' | 'over';
}

const same = (a: Cell, b: Cell) => a[0] === b[0] && a[1] === b[1];

/** A free cell, or undefined when the board is full. */
function freeCell(taken: readonly Cell[], random: () => number) {
  const free: Cell[] = [];
  for (let y = 0; y < ROWS; y += 1)
    for (let x = 0; x < COLS; x += 1)
      if (!taken.some((c) => c[0] === x && c[1] === y)) free.push([x, y]);
  return free[Math.floor(random() * free.length)];
}

export function newSnake(random: () => number = Math.random): Snake {
  const y = Math.floor(ROWS / 2);
  const body: Cell[] = [
    [5, y],
    [4, y],
    [3, y],
  ];
  return {
    body,
    left: [2, y],
    way: 'right',
    turns: [],
    food: freeCell(body, random)!,
    chai: undefined,
    eaten: 0,
    score: 0,
    grow: 0,
    phase: 'ready',
  };
}

/** Remembers a turn; going straight back is not one. */
export function turn(s: Snake, way: Way): boolean {
  const last = s.turns.at(-1) ?? s.way;
  if (s.turns.length >= 2 || way === last || way === OPPOSITE[last])
    return false;
  s.turns.push(way);
  return true;
}

/** Seconds per step: brisk at first, a little faster with every bite. */
export const pace = (eaten: number) => Math.max(0.078, 0.165 - eaten * 0.0026);
export const CHAI_EVERY = 6,
  CHAI_STEPS = 45;

/** One step. Says what happened. */
export function step(
  s: Snake,
  random: () => number = Math.random,
): 'moved' | 'ate' | 'chai' | 'over' {
  s.way = s.turns.shift() ?? s.way;
  const [dx, dy] = STEP[s.way];
  const head: Cell = [s.body[0]![0] + dx, s.body[0]![1] + dy];
  const tail = s.body[s.body.length - 1]!;
  const wall = head[0] < 0 || head[1] < 0 || head[0] >= COLS || head[1] >= ROWS;
  // The tail moves away in this very step, unless the snake grows.
  if (
    wall ||
    s.body.some((c) => same(c, head) && (s.grow > 0 || !same(c, tail)))
  ) {
    s.phase = 'over';
    return 'over';
  }
  s.body.unshift(head);
  s.left = tail;
  if (s.grow > 0) s.grow -= 1;
  else s.body.pop();
  if (s.chai && (s.chai.steps -= 1) <= 0) s.chai = undefined;
  if (s.chai && same(head, s.chai.at)) {
    // The quicker, the hotter, the better.
    s.score += 3 + Math.ceil(s.chai.steps / 9);
    s.chai = undefined;
    s.grow += 1;
    return 'chai';
  }
  if (!same(head, s.food)) return 'moved';
  s.eaten += 1;
  s.score += 1;
  s.grow += 1;
  const taken = [...s.body, ...(s.chai ? [s.chai.at] : [])];
  const next = freeCell(taken, random);
  if (!next) {
    s.phase = 'over'; // the board is full: a perfect game
    return 'over';
  }
  s.food = next;
  if (s.eaten % CHAI_EVERY === 0 && !s.chai) {
    const at = freeCell([...taken, next], random);
    if (at) s.chai = { at, steps: CHAI_STEPS };
  }
  return 'ate';
}
