import { beforeAll, describe, expect, test } from 'vitest';
import { readFileSync } from 'node:fs';
import type { Manifest } from '../realism/manifest';
import { campusBounds } from '../systems/campus-geometry';
import { createPhysicsWorld, initRapier } from '../systems/physics';
import type { Rapier, World } from '../systems/physics';
import { loadedCampus } from '../world/campus';
import { campusPhysics, interiorLayouts } from '../world/interiors';
import { Around } from './around';
import { exitPlace } from './exit';
import { Motion } from './motion';
import type { Controls } from './motion';
import { SPECS } from './specs';
import { vehicleLines } from './walls';

// The rules of driving on the real campus.

const { campus } = loadedCampus;
const layouts = interiorLayouts(campus);
const lines = vehicleLines(campus, layouts);
let R: Rapier, world: World;
beforeAll(async () => {
  R = await initRapier();
  const bounds = campusBounds(campus);
  const p = campusPhysics(campus);
  world = createPhysicsWorld(R, p.colliders, {
    groundCenter: bounds.center,
    groundHalfSize: bounds.size,
    groundHoles: p.groundHoles,
  });
  world.step();
});
const spots = ['south', 'extras'].flatMap(
  (f) =>
    (JSON.parse(readFileSync(`public/world/${f}.json`, 'utf8')) as Manifest)
      .vehicles ?? [],
);
const GO: Controls = { gas: 1, brake: 0, steer: 0, hand: false };
const yard = campus.areas.find((a) => a.id === 'gate3-road')!.polygon!;
const mid = (p: readonly (readonly [number, number])[]) => [
  p.reduce((s, q) => s + q[0], 0) / p.length,
  p.reduce((s, q) => s + q[1], 0) / p.length,
];

describe('on the campus', () => {
  test('every kind drives wild for two minutes and stays on the ground and on the campus', () => {
    let seed = 7;
    const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    for (const kind of ['hatch', 'bike', 'van', 'suv', 'sedan'] as const) {
      const around = new Around(R, world, undefined, lines);
      const car = new Motion(SPECS[kind]);
      const [x, z] = mid(yard);
      car.put({ x: x!, y: 0, z: z!, yaw: random() * 6 }, around);
      let far = 0,
        steer = 0,
        gas = 1,
        still = 0,
        back = 0;
      const where: string[] = [];
      for (let i = 0; i < 7200; i += 1) {
        back -= 1;
        if (i % 40 === 0 && back < 0) {
          steer = Math.round(random() * 2 - 1);
          gas = random() < 0.75 ? 1 : 0;
        }
        const x0 = car.x,
          z0 = car.z;
        car.step(
          1 / 60,
          { gas, brake: 1 - gas, steer, hand: random() < 0.03 },
          around,
        );
        far += Math.hypot(car.x - x0, car.z - z0);
        expect(Number.isFinite(car.x + car.z + car.y + car.yaw)).toBe(true);
        expect(car.y).toBeGreaterThan(-0.7);
        expect(car.y).toBeLessThan(1.4);
        expect(Math.abs(car.slope)).toBeLessThan(0.5);
        expect(car.speed).toBeLessThan(car.spec.top * 1.1);
        for (const l of layouts) {
          const b = campus.buildings.find((q) => q.id === l.buildingId)!;
          expect(within(car.x, car.z, b.footprint!)).toBe(false);
        }
        expect(within(car.x, car.z, campus.boundary.polygon!)).toBe(true);
        // Like anybody else: back a little and round it.
        still = car.speed < 0.3 ? still + 1 : Math.max(0, still - 0.5);
        if (still > 40 && gas && back < 0) {
          gas = 0;
          steer = -steer || 1;
          back = 90;
          still = 0;
          where.push(`${car.x.toFixed(0)},${car.z.toFixed(0)}`);
        }
        car.hits.length = 0;
      }
      console.log(
        kind,
        'm',
        Math.round(far),
        car.x.toFixed(1),
        car.z.toFixed(1),
        where.length,
        where.slice(0, 12).join(' '),
      );
      expect(far).toBeGreaterThan(150);
    }
  });

  test('beside every parked vehicle there is a way to get out', () => {
    const around = new Around(R, world, undefined, lines);
    let none = 0;
    for (const s of spots.filter((v) => v.kind !== 'bike')) {
      const at = exitPlace(
        SPECS[s.kind],
        { x: s.x, y: s.y ?? 0, z: s.z, yaw: s.r },
        {
          floor: (x, z, y) => around.floor(x, z, y),
          free: (x, y, z) => around.free(x, y, z),
          open: () => true,
        },
      );
      if (!at) none += 1;
    }
    expect(none).toBe(0);
  });
});

function within(
  x: number,
  z: number,
  p: readonly (readonly [number, number])[],
) {
  let hit = false;
  p.forEach((a, i) => {
    const b = p[(i + 1) % p.length]!;
    if (
      a[1] > z !== b[1] > z &&
      x < ((b[0] - a[0]) * (z - a[1])) / (b[1] - a[1]) + a[0]
    )
      hit = !hit;
  });
  return hit;
}
void GO;
