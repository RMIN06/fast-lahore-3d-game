import { describe, expect, it } from 'vitest';
import { bump, kept } from './bump';
import { SPECS } from './specs';

/** A car at the origin, nose along +x. */
const car = (speed: number, kind: 'hatch' | 'bike' = 'hatch', yaw = 0) => ({
  spec: SPECS[kind],
  x: 0,
  y: 0,
  z: 0,
  yaw,
  vx: Math.cos(yaw) * speed,
  vz: -Math.sin(yaw) * speed,
});
const at = (x: number, z: number, y = 0) => ({ id: 'p2', x, y, z });
const front = SPECS.hatch.half[0] + SPECS.hatch.mid;
const wide = SPECS.hatch.half[1];

describe('a car and a friend', () => {
  it('throws him along its way and to his side, harder when it is faster', () => {
    const slow = bump(car(4), at(front + 0.1, 0.4))!;
    const fast = bump(car(9), at(front + 0.1, 0.4))!;
    expect(slow.vx).toBeGreaterThan(1);
    expect(slow.vz).toBeGreaterThan(0.3);
    expect(Math.hypot(fast.vx, fast.vz)).toBeGreaterThan(
      1.5 * Math.hypot(slow.vx, slow.vz),
    );
    expect(bump(car(9), at(front + 0.1, -0.4))!.vz).toBeLessThan(-0.6);
  });
  it('the same whichever way the car looks', () => {
    const yaw = 1.1;
    const p = at(
      Math.cos(yaw) * (front + 0.1) + Math.sin(yaw) * 0.4,
      -Math.sin(yaw) * (front + 0.1) + Math.cos(yaw) * 0.4,
    );
    const a = bump(car(6), at(front + 0.1, 0.4))!;
    const b = bump(car(6, 'hatch', yaw), p)!;
    expect(Math.hypot(b.vx, b.vz)).toBeCloseTo(Math.hypot(a.vx, a.vz), 5);
    expect(b.vx * Math.cos(yaw) - b.vz * Math.sin(yaw)).toBeCloseTo(a.vx, 5);
  });
  it('a slow one only pushes him aside: a step', () => {
    const p = bump(car(1.2), at(front + 0.1, 0.5))!;
    expect(Math.hypot(p.vx, p.vz)).toBeLessThan(1.6);
    expect(p.vz).toBeGreaterThan(0.3);
    expect(kept(car(1.2))).toBe(1);
  });
  it('does not touch who stands behind it, beside it, far away or a floor lower', () => {
    expect(bump(car(6), at(-front - 0.1, 0))).toBeUndefined();
    expect(bump(car(6), at(0, wide + 0.5))).toBeUndefined();
    expect(bump(car(6), at(front + 1, 0))).toBeUndefined();
    expect(bump(car(6), at(front, 0, -3))).toBeUndefined();
    expect(bump(car(0.1), at(front, 0))).toBeUndefined();
  });
  it('backwards too', () => {
    const p = bump(car(-3), at(-SPECS.hatch.half[0], 0.3))!;
    expect(p.vx).toBeLessThan(-1);
    expect(bump(car(-3), at(front + 0.1, 0.3))).toBeUndefined();
  });
  it('the car loses a little speed, a motorbike more', () => {
    expect(kept(car(8))).toBeGreaterThan(0.7);
    expect(kept(car(8))).toBeLessThan(1);
    expect(kept(car(8, 'bike'))).toBeLessThan(kept(car(8)));
  });
});
