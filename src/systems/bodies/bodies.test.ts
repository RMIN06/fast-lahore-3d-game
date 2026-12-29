import { describe, expect, test } from 'vitest';
import { knockAt, newMoment, planKnock, RISE } from './knock';
import { smooth, Spring } from './spring';
import { warpShare, warpTime } from './warp';

describe('spring', () => {
  test('goes to its goal without going past it', () => {
    const s = new Spring();
    let last = 0;
    for (let t = 0; t < 1; t += 1 / 60) {
      const x = s.to(1, 0.1, 1 / 60);
      expect(x).toBeGreaterThanOrEqual(last);
      expect(x).toBeLessThanOrEqual(1);
      last = x;
    }
    expect(last).toBeGreaterThan(0.99);
  });
  test('looks the same at 30 and at 144 pictures a second', () => {
    const at = (hz: number) => {
      const s = new Spring();
      for (let i = 0; i < hz / 2; i += 1) s.to(2, 0.2, 1 / hz);
      return s.x;
    };
    expect(at(30)).toBeCloseTo(at(144), 6);
  });
});

describe('warp', () => {
  test.each([
    [0, 0.4, 0.2],
    [0, 0.4, 0.4],
    [0.1, 0.5, 1.1],
    [0, 0.3, 2],
  ])('from %s to the contact at %s in %s s', (start, contact, seconds) => {
    expect(warpTime(0, start, contact, seconds)).toBeCloseTo(start, 6);
    expect(warpTime(seconds, start, contact, seconds)).toBeCloseTo(contact, 6);
    let last = start;
    for (let k = 1; k <= 100; k += 1) {
      const t = warpTime((seconds * k) / 100, start, contact, seconds);
      expect(t).toBeGreaterThanOrEqual(last - 1e-9);
      last = t;
    }
    // After the hit it goes on at its own speed.
    expect(warpTime(seconds + 0.2, start, contact, seconds)).toBeCloseTo(
      contact + 0.2,
      6,
    );
  });
  test('the hit has its own speed', () => {
    const e = 1e-4;
    const v = (warpTime(0.5, 0, 0.4, 0.5) - warpTime(0.5 - e, 0, 0.4, 0.5)) / e;
    expect(v).toBeCloseTo(1, 2);
  });
  test('the shift is done at the contact', () => {
    expect(warpShare(0, 0.5)).toBe(0);
    expect(warpShare(0.5, 0.5)).toBe(1);
    expect(warpShare(0.1, 0)).toBe(1);
    expect(smooth(0.5)).toBe(0.5);
  });
});

describe('knock', () => {
  test('a small push is a stumble, a big one a roll', () => {
    expect(planKnock({ vx: 1, vz: 0 }).kind).toBe('stumble');
    expect(planKnock({ vx: 0, vz: 3 }).kind).toBe('feet');
    expect(planKnock({ vx: 4, vz: 3 }).kind).toBe('roll');
  });
  test.each([
    [1, 0],
    [0, 3],
    [4, 3],
    [-30, 20],
  ])('a push of %s, %s ends where the plan says, standing', (vx, vz) => {
    const p = planKnock({ vx, vz });
    const m = newMoment();
    let x = 0,
      z = 0;
    for (let t = 0; t < p.seconds + 0.05; t += 1 / 60) {
      knockAt(p, t, m);
      // Never a jump, and never through the ground or over a house.
      expect(Math.hypot(m.x - x, m.z - z)).toBeLessThan(0.12);
      expect(m.y).toBeGreaterThanOrEqual(-1e-6);
      expect(m.y).toBeLessThan(1.2);
      ({ x, z } = m);
    }
    expect(m.done).toBe(true);
    expect(m.x).toBeCloseTo(p.x, 4);
    expect(m.z).toBeCloseTo(p.z, 4);
    expect(p.seconds).toBeLessThan(4);
    if (p.kind === 'roll') expect(p.seconds).toBeGreaterThan(RISE);
  });
});
