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
import { rampFloors, rampFrom, rampMouth } from './ramp';
import { campusFurniture } from '../systems/fixtures';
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
        }
        car.hits.length = 0;
      }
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

describe('the car ramp', () => {
  test('has a free end before the barrier and one in each basement', () => {
    const around = new Around(R, world, undefined, lines);
    const standing = campusFurniture(campus, layouts).flatMap((f) => {
      const kind = {
        car_hatch: 'hatch',
        car_sedan: 'sedan',
        car_van: 'van',
        car_suv: 'suv',
        bike: 'bike',
      }[f.model as string] as 'hatch' | undefined;
      return kind && f.buildingId
        ? [
            {
              x: f.position[0],
              y: f.position[1],
              z: f.position[2],
              yaw: f.yaw + Math.PI / 2,
              kind,
            },
          ]
        : [];
    });
    const floors = rampFloors(layouts, around, standing);
    const basements = layouts
      .flatMap((l) => l.floors)
      .filter((f) => f.rooms.some((r) => r.kind === 'parking'));
    expect(floors.length).toBe(basements.length);
    const mouth = rampMouth();
    for (const e of [mouth, ...floors]) {
      const m = new Motion(SPECS.suv);
      m.put(e, around);
      expect(Math.abs(m.y - e.y)).toBeLessThan(0.2);
      const list = Array.from({ length: 8 }, () => ({
        nx: 0,
        nz: 0,
        depth: 0,
        px: 0,
        pz: 0,
        what: '',
      }));
      expect(around.contacts(m, list)).toBe(0);
      // And one gets away from there.
      for (let i = 0; i < 90; i += 1)
        m.step(1 / 60, { gas: 0.6, brake: 0, steer: 0, hand: false }, around);
      expect(Math.hypot(m.x - e.x, m.z - e.z)).toBeGreaterThan(2);
      expect(rampFrom([mouth, ...floors], e).length).toBe(floors.length);
    }
  });
});
