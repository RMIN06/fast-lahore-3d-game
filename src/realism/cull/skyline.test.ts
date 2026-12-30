import { describe, expect, test } from 'vitest';
import { Skyline, type Wall } from './skyline';

const wall = (ax: number, az: number, bx: number, bz: number, top = 8) => ({
  of: 'A',
  ax,
  az,
  bx,
  bz,
  top,
});

describe('what a wall hides', () => {
  const line = new Skyline();
  // 20 m wide, 10 m before the eye.
  const one: Wall[] = [wall(10, -10, 10, 10)];
  test('something low and narrow behind it', () => {
    line.look(0, 1.6, 0, one);
    expect(line.hides(20, -3, 24, 3, 3)).toBe(true);
  });
  test('nothing before it, beside it, half behind it or higher than the sight over it', () => {
    line.look(0, 1.6, 0, one);
    expect(line.hides(5, -1, 7, 1, 3)).toBe(false);
    expect(line.hides(20, 40, 24, 44, 3)).toBe(false);
    expect(line.hides(20, 10, 24, 30, 3)).toBe(false);
    // The sight over the wall is 14.4 m high at 20 m.
    expect(line.hides(20, -3, 24, 3, 14)).toBe(true);
    expect(line.hides(20, -3, 24, 3, 15)).toBe(false);
  });
  test('works across the seam of the circle, in both senses', () => {
    line.look(0, 1.6, 0, [wall(-10, 10, -10, -10)]);
    expect(line.hides(-24, -3, -20, 3, 3)).toBe(true);
    line.look(0, 1.6, 0, [wall(-10, -10, -10, 10)]);
    expect(line.hides(-24, -3, -20, 3, 3)).toBe(true);
  });
  test('a gap between two walls lets the sight through', () => {
    line.look(0, 1.6, 0, [wall(10, -10, 10, -1), wall(10, 1, 10, 10)]);
    expect(line.hides(20, -3, 24, 3, 3)).toBe(false);
    expect(line.hides(20, -12, 24, -8, 3)).toBe(true);
  });
  test('the far wall of a house, seen through its door, hides nothing', () => {
    line.look(0, 1.6, 0, [{ ...one[0]!, in: [1, 0] }]);
    expect(line.hides(20, -3, 24, 3, 3)).toBe(true);
    line.look(0, 1.6, 0, [{ ...one[0]!, in: [-1, 0] }]);
    expect(line.hides(20, -3, 24, 3, 3)).toBe(false);
  });
  test('a house that is gone, a low wall and the box around the eye hide nothing', () => {
    line.look(0, 1.6, 0, one, () => true);
    expect(line.hides(20, -3, 24, 3, 3)).toBe(false);
    line.look(0, 9, 0, one);
    expect(line.hides(20, -3, 24, 3, 3)).toBe(false);
    line.look(0, 1.6, 0, one);
    expect(line.hides(-50, -50, 50, 50, 3)).toBe(false);
  });
});

test('never hides what a straight line from the eye reaches', () => {
  let seed = 7;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const line = new Skyline();
  /** Does the line from the eye to a point pass through one of the walls? */
  const stopped = (
    walls: Wall[],
    e: [number, number, number],
    p: [number, number, number],
  ) =>
    walls.some((w) => {
      const dx = p[0] - e[0],
        dz = p[2] - e[2],
        wx = w.bx - w.ax,
        wz = w.bz - w.az,
        den = dx * wz - dz * wx;
      if (Math.abs(den) < 1e-9) return false;
      const t = ((w.ax - e[0]) * wz - (w.az - e[2]) * wx) / den,
        u = ((w.ax - e[0]) * dz - (w.az - e[2]) * dx) / den;
      return (
        t > 0 && t < 1 && u >= 0 && u <= 1 && e[1] + (p[1] - e[1]) * t <= w.top
      );
    });
  let hidden = 0;
  for (let round = 0; round < 4000; round += 1) {
    const walls = Array.from({ length: 6 }, () => {
      const x = rnd() * 160 - 80,
        z = rnd() * 160 - 80,
        a = rnd() * 7,
        l = 10 + rnd() * 60;
      return wall(
        x,
        z,
        x + Math.cos(a) * l,
        z + Math.sin(a) * l,
        4 + rnd() * 9,
      );
    });
    const e: [number, number, number] = [0, 1 + rnd() * 5, 0];
    line.look(...e, walls);
    const x = rnd() * 200 - 100,
      z = rnd() * 200 - 100,
      w = 1 + rnd() * 15,
      top = 1 + rnd() * 9;
    if (!line.hides(x, z, x + w, z + w, top)) continue;
    hidden += 1;
    for (let i = 0; i < 40; i += 1)
      expect(
        stopped(walls, e, [x + rnd() * w, rnd() * top, z + rnd() * w]),
      ).toBe(true);
  }
  expect(hidden).toBeGreaterThan(200);
});
