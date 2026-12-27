import { afterEach, expect, test, vi } from 'vitest';
import { atOnce, breathe, inSlices, workBeside } from './slices';

afterEach(() => {
  workBeside(false);
  vi.restoreAllMocks();
});

function* counting(to: number, seen: number[]) {
  for (let i = 0; i < to; i += 1) {
    seen.push(i);
    yield;
  }
  return 'done';
}

test('pauses only when a piece has lasted long enough', async () => {
  let now = 1000;
  vi.spyOn(performance, 'now').mockImplementation(() => now);
  const pause = vi.spyOn(globalThis, 'setTimeout');
  await breathe(); // the first call begins a piece
  pause.mockClear();
  now += 20;
  await breathe();
  expect(pause).not.toHaveBeenCalled();
  workBeside(true); // beside the form pieces are shorter
  await breathe();
  expect(pause).toHaveBeenCalledTimes(1);
});

test('work that comes late may ask for shorter pieces while the player walks', async () => {
  let now = 5000;
  vi.spyOn(performance, 'now').mockImplementation(() => (now += 20));
  const pause = vi.spyOn(globalThis, 'setTimeout');
  await inSlices(counting(1, []));
  pause.mockClear();
  await inSlices(counting(4, []), undefined, () => 100_000);
  expect(pause).not.toHaveBeenCalled();
  await inSlices(counting(4, []), undefined, () => 9);
  expect(pause).toHaveBeenCalledTimes(4);
});

test('runs work to its end, at once or in pieces, and stops when nobody wants it', async () => {
  const all: number[] = [];
  expect(atOnce(counting(3, all))).toBe('done');
  expect(await inSlices(counting(3, all))).toBe('done');
  expect(all).toEqual([0, 1, 2, 0, 1, 2]);
  const some: number[] = [];
  expect(
    await inSlices(counting(9, some), () => some.length < 2),
  ).toBeUndefined();
  expect(some).toEqual([0, 1]);
});
