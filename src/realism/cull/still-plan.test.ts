import { describe, expect, test } from 'vitest';
import {
  due,
  FRESH,
  hurry,
  PARTS,
  partsFor,
  share,
  type Aim,
} from './still-plan';

const at = (x: number, z: number, dx = 0.3, dz = 0.2): Aim => {
  const dy = Math.sqrt(1 - dx * dx - dz * dz);
  return { x, y: 0, z, dx, dy, dz };
};

describe('when the still shadows are drawn anew', () => {
  test('not while nothing changes', () => {
    expect(due(at(4, 8), at(4, 8), 0.5, false)).toBe(false);
  });
  test('when the box moved on, the sun turned, something was moved or it is old', () => {
    expect(due(at(4, 8), at(8, 8), 0.5, false)).toBe(true);
    expect(due(at(4, 8), at(4, 8, 0.303), 0.5, false)).toBe(true);
    expect(due(at(4, 8), at(4, 8), 0.5, true)).toBe(true);
    expect(due(at(4, 8), at(4, 8), FRESH + 0.1, false)).toBe(true);
  });
  test('a part waits for shadows that are due, but not long, and never after a jump', () => {
    expect(hurry(true, PARTS, 1)).toBe(false);
    expect(hurry(true, PARTS, 8)).toBe(true);
    expect(hurry(true, 2, 1)).toBe(true);
    expect(hurry(false, PARTS, 1)).toBe(true);
  });
  test('spread out for a step, at once for a jump', () => {
    expect(partsFor(at(0, 0), at(4, 0))).toBe(PARTS);
    expect(partsFor(at(0, 0), at(12, 0))).toBeLessThan(PARTS);
    expect(partsFor(at(0, 0), at(60, 0))).toBe(1);
    expect(partsFor(at(0, 0), at(0, 0, -0.5))).toBe(1);
  });
});

describe('cutting the work into parts', () => {
  const cut = (weights: number[], parts: number) => {
    const ends: number[] = [];
    share(weights, weights.length, parts, ends);
    return ends;
  };
  test('about the same weight each, every thing once', () => {
    const weights = Array.from({ length: 97 }, (_, i) => 1 + ((i * 7) % 11)),
      ends = cut(weights, 5),
      all = weights.reduce((a, b) => a + b, 0);
    expect(ends).toHaveLength(5);
    expect(ends[4]).toBe(97);
    let from = 0;
    for (const end of ends) {
      const sum = weights.slice(from, end).reduce((a, b) => a + b, 0);
      expect(Math.abs(sum - all / 5)).toBeLessThan(12);
      expect(end).toBeGreaterThanOrEqual(from);
      from = end;
    }
  });
  test('works with one part, one heavy thing and nothing at all', () => {
    expect(cut([3, 4], 1)).toEqual([2]);
    expect(cut([], 3)).toEqual([0, 0, 0]);
    const ends = cut([100], 3);
    expect(ends).toHaveLength(3);
    expect(ends[2]).toBe(1);
  });
});
