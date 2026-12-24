import { expect, test } from 'vitest';
import { CHAI_EVERY, COLS, newSnake, ROWS, pace, step, turn } from './rules';
import type { Cell } from './rules';

const first = () => 0;
/** The row in which it starts. */
const Y = Math.floor(ROWS / 2);

test('it walks, eats and grows by one', () => {
  const s = newSnake(first);
  s.food = [7, Y];
  expect(step(s, first)).toBe('moved');
  expect(step(s, first)).toBe('ate');
  expect(s.body).toHaveLength(3);
  step(s, first);
  expect(s.body).toHaveLength(4);
  expect(s.score).toBe(1);
  expect(s.body.some((c) => c[0] === s.food[0] && c[1] === s.food[1])).toBe(
    false,
  );
});

test('two quick turns are both remembered, turning back is refused', () => {
  const s = newSnake(first);
  expect(turn(s, 'left')).toBe(false);
  expect(turn(s, 'up')).toBe(true);
  expect(turn(s, 'left')).toBe(true);
  expect(turn(s, 'down')).toBe(false); // no more than two ahead
  step(s, first);
  expect(s.way).toBe('up');
  step(s, first);
  expect(s.way).toBe('left');
});

test('walls and the own body end it; the tail makes room', () => {
  const s = newSnake(first);
  s.food = [0, 0];
  for (let i = 0; i < COLS - 6; i += 1) expect(step(s, first)).toBe('moved');
  expect(step(s, first)).toBe('over');
  const ring = newSnake(first);
  ring.food = [0, 0];
  ring.body = [
    [5, 5],
    [5, 6],
    [6, 6],
    [6, 5],
  ] as Cell[];
  ring.way = 'up';
  turn(ring, 'right');
  expect(step(ring, first)).toBe('moved'); // follows its own tail
  ring.grow = 1;
  turn(ring, 'down');
  expect(step(ring, first)).toBe('over'); // the tail stays this time
});

test('chai comes, is worth more when hot, and goes cold', () => {
  const s = newSnake(first);
  s.eaten = CHAI_EVERY - 1;
  s.food = [6, Y];
  step(s, first);
  expect(s.chai).toBeDefined();
  s.food = [0, ROWS - 1];
  s.chai = { at: [7, Y], steps: 40 };
  expect(step(s, first)).toBe('chai');
  expect(s.score).toBe(1 + 3 + 5);
  s.chai = { at: [0, 0], steps: 1 };
  step(s, first);
  expect(s.chai).toBeUndefined();
});

test('it gets faster, but never too fast', () => {
  expect(pace(10)).toBeLessThan(pace(0));
  expect(pace(500)).toBeGreaterThan(0.07);
});
