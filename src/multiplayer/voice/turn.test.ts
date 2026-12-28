import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { Turn } from './turn';

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

it('the first words wait while three others have the places, and none is lost', () => {
  const out: number[] = [];
  let full = true;
  const turn = new Turn(
    (p) => out.push(p[0]!),
    () => full,
  );
  for (let i = 0; i < 5; i += 1) {
    turn.send(new Uint8Array([i]));
    vi.advanceTimersByTime(60);
  }
  expect(out).toEqual([]);
  full = false;
  vi.advanceTimersByTime(20);
  expect(out).toEqual([0, 1, 2, 3, 4]);
  turn.send(new Uint8Array([5]));
  expect(out.at(-1)).toBe(5);
});

it('a fourth one who talks for long is not heard later than half a second', () => {
  const out: number[] = [];
  let full = true;
  const turn = new Turn(
    (p) => out.push(p[0]!),
    () => full,
  );
  for (let i = 0; i < 50; i += 1) turn.send(new Uint8Array([i]));
  full = false;
  vi.advanceTimersByTime(20);
  expect(out).toEqual([42, 43, 44, 45, 46, 47, 48, 49]);
});
