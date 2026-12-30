import { expect, test } from 'vitest';
import { Soon } from './soon';

function* count(log: number[], to: number) {
  for (let i = 1; i <= to; i += 1) {
    log.push(i);
    yield;
  }
  return to;
}

test('it is made in small pieces, and only once', () => {
  const log: number[] = [];
  const thing = new Soon(() => count(log, 3));
  expect(log).toEqual([]);
  expect(thing.step(0)).toBe(false); // the time is over after one piece
  expect(log).toEqual([1]);
  expect(thing.step(Infinity)).toBe(true);
  expect(thing.get()).toBe(3);
  expect(thing.get()).toBe(3);
  expect(log).toEqual([1, 2, 3]);
});

test('whoever needs it early gets it at once', () => {
  const log: number[] = [];
  const thing = new Soon(() => count(log, 5));
  thing.step(0);
  expect(thing.get()).toBe(5);
  expect(log).toEqual([1, 2, 3, 4, 5]);
  expect(thing.step(0)).toBe(true);
});

test('what nobody wants any more is left', () => {
  const log: number[] = [];
  let wanted = true;
  const thing = new Soon(
    () => count(log, 5),
    () => wanted,
  );
  thing.step(0);
  wanted = false;
  expect(thing.step(0)).toBe(true);
  expect(log).toEqual([1]);
});
