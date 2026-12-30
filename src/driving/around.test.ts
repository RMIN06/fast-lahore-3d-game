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
let R: Rapier, world: World, bare: World;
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
  // Only the ground: no wall and no gate.
  bare = createPhysicsWorld(R, [], {
    groundCenter: bounds.center,
    groundHalfSize: bounds.size,
  });
  bare.step();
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
        // (With its back to a wall it waits for the gas and does not go back for ever.)
        if (back > 0) still = 0;
        else still = car.speed < 0.3 ? still + 1 : Math.max(0, still - 0.5);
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

  test('nothing is parked outside the campus', () => {
    expect(spots.length).toBeGreaterThan(20);
    for (const s of spots)
      expect(within(s.x, s.z, campus.boundary.polygon!)).toBe(true);
  });

  test.each([
    ['with the walls and gates', () => world],
    ['by the line of campus.json alone', () => bare],
  ])(
    'straight at the edge with full speed, everywhere, %s: the houses outside are never reached',
    (_, where) => {
      const edge = campus.boundary.polygon!;
      const around = new Around(R, where(), undefined, lines);
      let runs = 0,
        touched = 0;
      edge.forEach((a, i) => {
        const b = edge[(i + 1) % edge.length]!;
        const long = Math.hypot(b[0] - a[0], b[1] - a[1]);
        const ux = (b[0] - a[0]) / long,
          uz = (b[1] - a[1]) / long;
        for (let t = 7; t < long - 6; t += 14)
          for (const turn of [0, 0.9])
            // On a slow computer a picture is long.
            for (const dt of [1 / 60, 1 / 15]) {
              const x = a[0] + ux * t,
                z = a[1] + uz * t;
              const side = within(x - uz, z + ux, edge) ? 1 : -1;
              const cos = Math.cos(turn),
                sin = Math.sin(turn);
              // The way out, turned a little along the edge.
              const wx = uz * side * cos + ux * sin,
                wz = -ux * side * cos + uz * sin;
              const from = { x: x - wx * 9, z: z - wz * 9 };
              if (!within(from.x, from.z, edge)) continue;
              const car = new Motion(SPECS.sedan);
              car.put({ ...from, y: 0, yaw: Math.atan2(-wz, wx) }, around);
              car.vx = wx * car.spec.top;
              car.vz = wz * car.spec.top;
              runs += 1;
              let least = Infinity;
              for (let k = 0; k * dt < 1.5; k += 1) {
                car.step(
                  dt,
                  { gas: 1, brake: 0, steer: 0, hand: false },
                  around,
                );
                car.hits.length = 0;
                expect(within(car.x, car.z, edge)).toBe(true);
                least = Math.min(
                  least,
                  Math.abs((car.x - a[0]) * -uz + (car.z - a[1]) * ux),
                );
              }
              if (least < 3) touched += 1;
            }
      });
      // Elsewhere a building, a tree or a court stands before the edge.
      expect(runs).toBeGreaterThan(100);
      expect(touched).toBeGreaterThan(runs / 4);
    },
  );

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

describe('the stairs of F Block', () => {
  test.each(['hatch', 'sedan', 'suv', 'van', 'bike'] as const)(
    'a %s climbs both of them and stops before the house',
    (kind) => {
      const { footprint } = campus.buildings.find((b) => b.id === 'F')!;
      for (const [from, to] of [
        [
          [92.3, 156.6],
          [104, 154.4],
        ],
        [
          [93, 196.4],
          [103.2, 193.6],
        ],
      ] as const) {
        const around = new Around(R, world, undefined, lines);
        const car = new Motion(SPECS[kind]);
        const yaw = Math.atan2(from[1] - to[1], to[0] - from[0]);
        car.put({ x: from[0], y: 0, z: from[1], yaw }, around);
        const low = car.y;
        for (let i = 0; i < 480; i += 1) {
          car.step(1 / 60, { gas: 1, brake: 0, steer: 0, hand: false }, around);
          car.hits.length = 0;
          expect(within(car.x, car.z, footprint!)).toBe(false);
        }
        // Eight steps of 15 cm; a long car has its tail still on the last ones.
        expect(car.y - low).toBeGreaterThan(0.8);
        expect(car.y).toBeLessThan(1.25);
      }
    },
  );
});
