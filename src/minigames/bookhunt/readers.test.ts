import { expect, test } from 'vitest';
import { actSpec } from '../../realism/acts';
import { campusFixtures } from '../../systems/fixtures';
import { campus, layouts } from '../classroom/testing';
import { pickChairs, readerAct, spotFor } from './readers';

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

test('readers sit on both sides of the hall, each on a chair of their own', () => {
  const chairs = campusFixtures(campus, layouts).filter(
    (f) => f.kind === 'seat' && f.spaceId === 'E-G-LIBRARY',
  );
  const list = pickChairs(chairs, 22);
  expect(new Set(list.map((c) => c.id)).size).toBe(22);
  const middle = chairs.reduce((n, c) => n + c.position[0], 0) / chairs.length;
  const left = list.filter((c) => c.position[0] < middle).length;
  expect(left).toBeGreaterThan(4);
  expect(left).toBeLessThan(18);
});

test('every act of a reader exists and is done sitting', () => {
  for (let i = 0; i < 300; i += 1)
    expect(actSpec(readerAct((i % 10) / 10, i * 7))?.posture).toBe('sit');
});
