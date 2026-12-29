import { expect, test } from 'vitest';
import { withoutVehicles, footMap, type FootMap } from './foot-shade';

const at = (m: FootMap, x: number, z: number) =>
  m.data[Math.floor((z - m.z) / 0.25) * m.wide + Math.floor((x - m.x) / 0.25)]!;

test('the ground is dark at the foot of a wall and clear a metre and a half away', () => {
  const m = footMap(
    [
      [
        [0, 0],
        [20, 0],
        [20, 10],
        [0, 10],
      ],
    ],
    [],
  );
  expect(at(m, 10.1, 5)).toBe(255);
  expect(at(m, 10.1, -0.1)).toBeGreaterThan(70);
  expect(at(m, 10.1, -0.6)).toBeLessThan(at(m, 10.1, -0.1));
  expect(at(m, 10.1, -1.5)).toBe(0);
});

test('a turned bench lies where its solid lies, and a thin post leaves a trace', () => {
  // As the solids of the campus turn: `r` round the upright axis, seen in x and z.
  const m = footMap(
    [],
    [
      { x: 0, z: 0, w: 4, d: 0.5, r: Math.PI / 4 },
      { x: 12, z: 12, w: 0.1, d: 0.1, r: 0 },
    ],
  );
  expect(at(m, 1.1, -1.1)).toBeGreaterThan(60);
  expect(at(m, 1.1, 1.1)).toBeLessThan(5);
  expect(at(m, 12, 12)).toBeGreaterThan(5);
});

test('a car that can drive away leaves no dark ground; walls and benches beside it do', () => {
  const car = { x: 10, z: 5, w: 4.2, d: 1.7, r: 0.6 },
    bench = { x: 10, z: 8, w: 1.8, d: 0.5, r: 0.6 },
    hall = { x: 10, z: 5, w: 30, d: 20, r: 0 };
  expect(withoutVehicles([car, bench, hall], [{ x: 10.2, z: 5 }])).toEqual([
    bench,
    hall,
  ]);
});
