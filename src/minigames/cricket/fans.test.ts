import { expect, test } from 'vitest';
import { cricketCourt } from '../sports/courts';
import { places } from '../sports/stands';
import { frontRow, lateness, standsUp } from './fans';
import { groundOf } from './ground';

const court = cricketCourt({
  id: 'cricket',
  label: '',
  y: 0,
  center: [0, 0],
  u: [1, 0],
  v: [0, 1],
  length: 0,
  width: 0,
});
const stand = places('cricket', court);
const row = frontRow(stand);

test('a row of chairs before every group, outside the rope', () => {
  const groups = new Set(
    stand.filter((p) => p.seat === undefined).map((p) => p.group),
  );
  expect(row.length).toBe(groups.size * 4);
  const { edge } = groundOf(court);
  const inside = (a: number, b: number) => {
    let is = false;
    edge.forEach((p, i) => {
      const q = edge[(i + 1) % edge.length]!;
      if (p[1] > b !== q[1] > b)
        if (a < ((q[0] - p[0]) * (b - p[1])) / (q[1] - p[1]) + p[0]) is = !is;
    });
    return is;
  };
  for (const p of row) {
    const dx = p.x - court.center[0],
      dz = p.z - court.center[1];
    const a = dx * court.u[0] + dz * court.u[1],
      b = dx * court.v[0] + dz * court.v[1];
    expect(inside(a, b)).toBe(false);
    // Nobody sits on the feet of those who stand behind.
    for (const s of stand)
      expect(Math.hypot(s.x - p.x, s.z - p.z)).toBeGreaterThan(0.6);
  }
});

test('some are early, most are not, a few are late', () => {
  const all = Array.from({ length: 200 }, (_, i) => lateness(i / 200));
  expect(all.filter((t) => t < 0.16).length).toBeGreaterThan(20);
  expect(all.filter((t) => t > 1).length).toBeGreaterThan(15);
  expect(Math.max(...all)).toBeLessThan(2);
});

test('a six lifts nearly all of them, a four only some', () => {
  const up = (what: 'six' | 'four' | 'wicket') =>
    Array.from({ length: 200 }, (_, i) => standsUp(what, i / 200)).filter(
      Boolean,
    ).length;
  expect(up('six')).toBeGreaterThan(160);
  expect(up('four')).toBeLessThan(100);
  expect(up('wicket')).toBeGreaterThan(up('four'));
});
