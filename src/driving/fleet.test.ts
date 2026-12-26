import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import type RAPIER from '@dimforge/rapier3d-compat';
import { readFileSync } from 'node:fs';
import type { Manifest } from '../realism/manifest';
import { parkedField } from '../realism/vehicles';
import { campusBounds } from '../systems/campus-geometry';
import { FurnitureSwitch } from '../systems/furniture-colliders';
import { createPhysicsWorld, initRapier } from '../systems/physics';
import type { World } from '../systems/physics';
import { loadedCampus } from '../world/campus';
import { campusPhysics, interiorLayouts } from '../world/interiors';
import { Fleet } from './fleet';
import { driver } from './hook';

// Parked vehicles become real ones: the box of the one goes, the others stay.

let fleet: Fleet, world: World, furniture: FurnitureSwitch;
const gone: number[] = [];
let shape: RAPIER.Ball;
beforeAll(async () => {
  const { campus } = loadedCampus;
  const R = await initRapier();
  const bounds = campusBounds(campus),
    p = campusPhysics(campus),
    colliders = new Map<string, RAPIER.Collider>();
  world = createPhysicsWorld(
    R,
    p.colliders,
    {
      groundCenter: bounds.center,
      groundHalfSize: bounds.size,
      groundHoles: p.groundHoles,
    },
    colliders,
  );
  furniture = new FurnitureSwitch(
    R,
    world,
    p.colliders,
    interiorLayouts(campus),
  );
  parkedField.current = {
    spots: ['south', 'extras'].flatMap(
      (f) =>
        (JSON.parse(readFileSync(`public/world/${f}.json`, 'utf8')) as Manifest)
          .vehicles ?? [],
    ),
    take: (i: number) => void gone.push(i),
    home: () => undefined,
  } as unknown as typeof parkedField.current;
  driver.rig = {
    colliders,
    look: () => ({ yaw: 0, pitch: 0 }),
    setBody: () => undefined,
    clearFurniture: (m, x, z) => furniture.remove(m, x, z),
  };
  fleet = new Fleet(R, world);
  shape = new R.Ball(0.1);
  world.step();
});
afterAll(() => {
  parkedField.current = undefined;
  driver.rig = undefined;
});
const blocked = (p: { x: number; y: number; z: number }) =>
  Boolean(
    world.intersectionWithShape(
      { x: p.x, y: p.y + 0.55, z: p.z },
      { x: 0, y: 0, z: 0, w: 1 },
      shape,
    ),
  );

describe('the vehicles of the campus', () => {
  test('there are bikes and cars in the open and in the basements', () => {
    const count = (low: boolean, bike: boolean) =>
      fleet.parked.filter(
        (p) => p.y < -1 === low && (p.kind === 'bike') === bike,
      ).length;
    expect(count(false, true)).toBeGreaterThan(150);
    expect(count(false, false)).toBeGreaterThan(50);
    expect(count(true, true)).toBeGreaterThan(20);
    expect(count(true, false)).toBeGreaterThan(50);
  });

  test('one out of a row of motorbikes leaves the others where they are', () => {
    const row = fleet.parked.filter((p) => p.kind === 'bike' && p.y > -1);
    const p = row[Math.floor(row.length / 2)]!;
    const next = row.filter(
      (q) => q !== p && Math.hypot(q.x - p.x, q.z - p.z) < 3,
    );
    expect(next.length).toBeGreaterThan(1);
    expect([p, ...next].every(blocked)).toBe(true);
    const v = fleet.take(p);
    world.step();
    expect(gone).toEqual([p.field]);
    expect(blocked(p)).toBe(false);
    expect(next.every(blocked)).toBe(true);
    expect(v.stand).toBe(1);
    // A second one of the same row.
    fleet.take(next[0]!);
    world.step();
    expect(blocked(next[0]!)).toBe(false);
    expect(next.slice(1).every(blocked)).toBe(true);
    // E finds it where it stands now.
    fleet.settle(v);
    world.step();
    expect(blocked(p)).toBe(true);
    const found = fleet.near([p.x + 0.9, p.y, p.z], () => undefined);
    expect(found.some((f) => f.id === `drive:${v.id}`)).toBe(true);
    expect(found.some((f) => f.id === `drive:${p.id}`)).toBe(false);
  });

  test('in a basement the box goes for good, also when the floor is built again', () => {
    const p = fleet.parked.find((q) => q.kind === 'sedan' && q.y < -1)!;
    furniture.update([p.x, p.y, p.z]);
    world.step();
    expect(blocked(p)).toBe(true);
    fleet.take(p);
    world.step();
    expect(blocked(p)).toBe(false);
    furniture.update([0, 0, 0]);
    furniture.update([p.x, p.y, p.z]);
    world.step();
    expect(blocked(p)).toBe(false);
  });

  test('one that is taken out of the world leaves nothing', () => {
    const n = world.colliders.len(),
      bodies = world.bodies.len();
    const v = fleet.add('van', { x: 0, y: 0, z: 0, yaw: 1 }, 0xffffff);
    fleet.settle(v);
    fleet.remove(v);
    expect(world.colliders.len()).toBe(n);
    expect(world.bodies.len()).toBe(bodies);
  });
});
