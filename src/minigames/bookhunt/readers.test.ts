import { expect, test } from 'vitest';
import { actSpec } from '../../realism/acts';
import { campusFixtures } from '../../systems/fixtures';
import { campus, layouts } from '../classroom/testing';
import { pickChairs, readerAct, rowsOf, spotFor } from './readers';

test('the wanted book stands on a board, clear of the middle wall and the ends', () => {
  const heights = new Set<number>();
  for (let i = 0; i < 400; i += 1) {
    const { x, y } = spotFor(`A${i % 6}:A${i % 6}-${100 + i}`);
    expect(Math.abs(x)).toBeGreaterThan(0.028 + 0.02);
    expect(Math.abs(x)).toBeLessThan(1.1 - 0.04 - 0.028);
    heights.add(y);
  }
  expect(heights.size).toBe(3);
  expect(spotFor('C2:C2-411')).toEqual(spotFor('C2:C2-411'));
});

test('readers sit in twos and threes with gaps, on both sides of the hall', () => {
  const chairs = campusFixtures(campus, layouts).filter(
    (f) => f.kind === 'seat' && f.spaceId === 'E-G-LIBRARY',
  );
  const rows = rowsOf(chairs);
  expect(rows.flat()).toHaveLength(chairs.length);
  const list = pickChairs(chairs);
  expect(new Set(list.map((c) => c.chair.id)).size).toBe(list.length);
  const upright = new Map(list.map((c) => [c.chair.id, c.upright]));
  for (const row of rows) {
    const seen = row.map((c) => (upright.has(c.id) ? 'x' : '.')).join('');
    const groups = seen.match(/x+/g) ?? [];
    expect(groups.length, seen).toBeGreaterThan(1);
    for (const g of groups) expect([2, 3]).toContain(g.length);
    expect(seen).not.toMatch(/x\.x/);
    // Neighbours never sit the same way.
    row.slice(1).forEach((c, i) => {
      const a = upright.get(row[i]!.id),
        b = upright.get(c.id);
      if (a !== undefined && b !== undefined) expect(a).not.toBe(b);
    });
  }
  const middle = chairs.reduce((n, c) => n + c.position[0], 0) / chairs.length;
  const left = list.filter((c) => c.chair.position[0] < middle).length;
  expect(Math.abs(left - list.length / 2)).toBeLessThan(5);
  expect(list.length).toBeLessThan(31);
});

test('every act of a reader exists and is done sitting', () => {
  for (let i = 0; i < 300; i += 1)
    expect(actSpec(readerAct((i % 10) / 10, i % 2 === 0, i * 7))?.posture).toBe(
      'sit',
    );
});
