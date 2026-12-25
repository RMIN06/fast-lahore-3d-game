import { describe, expect, test } from 'vitest';
import {
  BEST,
  basket,
  judge,
  lastPoint,
  newDuel,
  outside,
  pressureOf,
  winnerOf,
  zoneFor,
} from './duel-rules';

describe('1 v 1 rules', () => {
  test('the painted arc: three at the top, two inside, three in the corner', () => {
    const half = 11;
    expect(outside(3.4, 0, half)).toBe(true);
    expect(outside(3.8, 0, half)).toBe(false);
    expect(outside(9, 3, half)).toBe(false);
    expect(outside(10.4, 6.4, half)).toBe(true);
    expect(outside(10.4, 6, half)).toBe(false);
  });
  test('the green is smaller from far, under pressure and at a hard level', () => {
    const wide = (z: ReturnType<typeof zoneFor>) => z.green[1] - z.green[0];
    const near = zoneFor('jumper', 3, 0, 1);
    expect(wide(near)).toBeGreaterThan(wide(zoneFor('jumper', 7, 0, 1)));
    expect(wide(near)).toBeGreaterThan(wide(zoneFor('jumper', 3, 1, 1)));
    expect(wide(near)).toBeGreaterThan(wide(zoneFor('jumper', 3, 0, 0.7)));
    expect(wide(zoneFor('layup', 1, 0, 1))).toBeGreaterThan(wide(near));
    expect(near.fair[0]).toBeLessThan(near.green[0]);
    expect(near.fair[1]).toBeGreaterThan(near.green[1]);
  });
  test('green goes in, early is short, late is long', () => {
    const zone = zoneFor('jumper', 5, 0.3, 1);
    const random = () => 0.5;
    expect(judge(BEST, zone, 0.3, random)).toMatchObject({
      timing: 'perfect',
      good: true,
    });
    const early = judge(0.3, zone, 0.3, random),
      late = judge(0.98, zone, 0.3, random);
    expect(early).toMatchObject({ timing: 'early', good: false });
    expect(early.long).toBeLessThan(-0.2);
    expect(late).toMatchObject({ timing: 'late', good: false });
    expect(late.long).toBeGreaterThan(0.2);
  });
  test('a hand in the face disturbs more than a man behind', () => {
    expect(pressureOf(0.8, 1, true)).toBeGreaterThan(0.9);
    expect(pressureOf(0.8, -1, false)).toBeLessThan(0.3);
    expect(pressureOf(3, 1, true)).toBe(0);
  });
  test('the first to reach the points wins, and nothing counts after', () => {
    const m = newDuel(7);
    basket(m, 'you', 3);
    basket(m, 'them', 2);
    expect(lastPoint(m, 'you')).toBe(false);
    basket(m, 'you', 2);
    expect(lastPoint(m, 'you')).toBe(true);
    basket(m, 'you', 2);
    expect(winnerOf(m)).toBe('you');
    basket(m, 'them', 3);
    expect(m).toMatchObject({
      you: 7,
      them: 2,
      marks: ['you', 'them', 'you', 'you'],
    });
  });
});
