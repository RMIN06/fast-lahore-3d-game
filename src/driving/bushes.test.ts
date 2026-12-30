import { afterAll, beforeAll, beforeEach, expect, test } from 'vitest';
import { readdirSync, readFileSync } from 'node:fs';
import type RAPIER from '@dimforge/rapier3d-compat';
import { Group, PerspectiveCamera } from 'three';
import type { Manifest } from '../realism/manifest';
import { flat } from '../state/flat';
import { campusBounds, pointInPolygon } from '../systems/campus-geometry';
import { createPhysicsWorld, initRapier } from '../systems/physics';
import type { Rapier, World } from '../systems/physics';
import { loadedCampus } from '../world/campus';
import { campusPhysics, interiorLayouts } from '../world/interiors';
import { Around } from './around';
import { bushes } from './bushes';
import { driveEvents } from './events';
import type { Crash } from './events';
import { driver } from './hook';
import { Motion } from './motion';
import type { Contact } from './motion';
import type { DrivePart, DriveView } from './parts';
import { ENTER, inBox, soft, softBoxes } from './soft';
import type { BoxAt } from './soft';
import { SPECS } from './specs';
import { vehicleLines } from './walls';

// Hedges of the real campus: which boxes they are, and what a vehicle does in them.

const { campus } = loadedCampus;
const lines = vehicleLines(campus, interiorLayouts(campus));
const plants = readdirSync('public/world')
  .filter((f) => f.endsWith('.json'))
  .flatMap(
    (f) =>
      (JSON.parse(readFileSync(`public/world/${f}`, 'utf8')) as Manifest)
        .plants ?? [],
  );
const physics = campusPhysics(campus);
const solids: BoxAt[] = physics.colliders.flatMap((c) =>
  c.kind === 'box' && c.id.startsWith('solid:')
    ? [
        {
          id: c.id,
          x: c.center[0],
          z: c.center[2],
          hx: c.halfExtents[0],
          hz: c.halfExtents[2],
          yaw: c.rotationY ?? 0,
        },
      ]
    : [],
);
const hedgesAt = softBoxes(solids, plants);

let R: Rapier, world: World, around: Around, part: DrivePart, view: DriveView;
const colliders = new Map<string, RAPIER.Collider>();
beforeAll(async () => {
  R = await initRapier();
  const bounds = campusBounds(campus);
  world = createPhysicsWorld(
    R,
    physics.colliders,
    {
      groundCenter: bounds.center,
      groundHalfSize: bounds.size,
      groundHoles: physics.groundHoles,
    },
    colliders,
  );
  world.step();
  driver.rig = {
    colliders,
    look: () => ({ yaw: 0, pitch: 0 }),
    setBody: () => undefined,
    clearFurniture: () => undefined,
  };
  flat.grow(plants);
  around = new Around(R, world, undefined, lines);
  view = {
    car: undefined,
    effects: { root: new Group() },
    fleet: { real: [], parked: [], friends: [] },
    around,
    people: [],
    camera: new PerspectiveCamera(),
  } as unknown as DriveView;
  part = bushes(view);
});
beforeEach(() => part.home());
afterAll(() => {
  part.dispose();
  driver.rig = undefined;
});

/** Hedges with free ground on both sides, and a way through each. */
function crossings(kind: 'sedan' | 'bike') {
  const spec = SPECS[kind];
  const list: Contact[] = Array.from({ length: 8 }, () => ({
    nx: 0,
    nz: 0,
    depth: 0,
    px: 0,
    pz: 0,
    what: '',
  }));
  const ways = [];
  hedge: for (const [id, mine] of hedgesAt) {
    const b = solids.find((s) => s.id === id)!;
    if (b.hx < 5) continue;
    for (const along of [0, 0.3, -0.3, 0.6, -0.6])
      for (const side of [1, -1]) {
        const cos = Math.cos(b.yaw),
          sin = Math.sin(b.yaw);
        // Across: along the local z of the box.
        const at = (far: number) => ({
          x: b.x + cos * b.hx * along + sin * far * side,
          z: b.z - sin * b.hx * along + cos * far * side,
        });
        const yaw = Math.atan2(-cos * side, sin * side);
        let ok = true;
        for (let far = -7; far <= 6 && ok; far += 0.5) {
          if (Math.abs(far) < spec.half[0] + 0.6) continue;
          const m = new Motion(spec);
          const p = at(far);
          m.put({ x: p.x, y: 0.2, z: p.z, yaw }, around);
          ok = Math.abs(m.y) < 0.3 && around.contacts(m, list) === 0;
        }
        if (!ok) continue;
        ways.push({ id, plants: mine, box: b, start: at(-6), yaw });
        continue hedge;
      }
  }
  return ways;
}
const crossing = (kind: 'sedan' | 'bike') => crossings(kind)[0]!;

/** Drives straight on, one picture after the other, as drive.ts does it. */
function go(m: Motion, speed: number, seconds: number, gas = 0) {
  const car = { id: 'real:0', home: 'yard:1', spec: m.spec, motion: m };
  Object.assign(view, { car });
  view.fleet.real.splice(0, 9, car as never);
  m.vx = Math.cos(m.yaw) * speed;
  m.vz = -Math.sin(m.yaw) * speed;
  const speeds: number[] = [];
  for (let i = 0; i < seconds * 60; i += 1) {
    m.step(1 / 60, { gas, brake: 0, steer: 0, hand: false }, around);
    part.update(1 / 60, view);
    speeds.push(m.speed);
  }
  return speeds;
}
const far = (b: BoxAt, m: Motion) =>
  Math.abs((m.x - b.x) * Math.sin(b.yaw) + (m.z - b.z) * Math.cos(b.yaw));

test('39 boxes are hedges; the wide one is a planter and stays hard', () => {
  const all = solids.filter((b) =>
    plants.some((p) => /^(red)?hedge$/.test(p.kind) && inBox(b, p.x, p.z)),
  );
  expect(all.length).toBe(40);
  expect(hedgesAt.size).toBe(39);
  const hard = all.filter((b) => !hedgesAt.has(b.id));
  expect(hard).toHaveLength(1);
  expect(Math.min(hard[0]!.hx, hard[0]!.hz)).toBeGreaterThan(1);
});

test('a soft box holds nothing but its hedge, and stands in no wall', () => {
  for (const id of hedgesAt.keys()) {
    const b = solids.find((s) => s.id === id)!;
    for (let k = -1; k <= 1; k += 0.05) {
      const x = b.x + Math.cos(b.yaw) * b.hx * k,
        z = b.z - Math.sin(b.yaw) * b.hx * k;
      // Never without a plant: the box would be something else there.
      const next = Math.min(
        ...hedgesAt
          .get(id)!
          .map((i) => Math.hypot(plants[i]!.x - x, plants[i]!.z - z)),
      );
      expect(next, id).toBeLessThan(0.9);
      const other = solids.find((s) => s !== b && inBox(s, x, z));
      if (other) expect(hedgesAt.has(other.id), `${id} ${other.id}`).toBe(true);
    }
  }
});

test('slowly a hedge holds the car', () => {
  const { start, yaw, box, plants: mine } = crossing('sedan');
  const m = new Motion(SPECS.sedan);
  m.put({ ...start, y: 0, yaw }, around);
  go(m, ENTER - 0.4, 8, 0.02);
  expect(far(box, m)).toBeGreaterThan(m.spec.half[0]);
  expect(mine.some(flat.isFlat)).toBe(false);
});

test.each(['sedan', 'bike'] as const)(
  'a %s goes through; the hedge takes its speed once and lies flat',
  (kind) => {
    const { start, yaw, box, plants: mine } = crossing(kind);
    const told: Crash[] = [];
    const off = driveEvents.onCrash((c) => told.push({ ...c }));
    const m = new Motion(SPECS[kind]);
    m.put({ ...start, y: 0, yaw }, around);
    const speeds = go(m, 9, 1.2, 0.5);
    off();
    // On the other side.
    expect(far(box, m)).toBeGreaterThan(m.spec.half[0]);
    expect(Math.hypot(m.x - start.x, m.z - start.z)).toBeGreaterThan(7);
    const drops = speeds.filter((v, i) => i > 0 && speeds[i - 1]! - v > 0.5);
    expect(drops).toHaveLength(1);
    expect(told).toHaveLength(1);
    expect(told[0]).toMatchObject({ what: 'bush', vehicle: 'yard:1' });
    expect(told[0]!.speed).toBeCloseTo(kind === 'bike' ? 3 : 1.5, 1);
    const down = mine.filter(flat.isFlat);
    expect(down.length).toBeGreaterThan(0);
    // Only where it went through.
    expect(down.length).toBeLessThan(mine.length / 2);
    part.home();
    expect(mine.some((i) => flat.at(i))).toBe(false);
  },
);

test('one that stops in a hedge gets out again', () => {
  const { start, yaw, box } = crossing('sedan');
  const m = new Motion(SPECS.sedan);
  m.put({ ...start, y: 0, yaw }, around);
  for (let i = 0; i < 300 && far(box, m) > 0.8; i += 1) go(m, 5, 1 / 60);
  expect(far(box, m)).toBeLessThanOrEqual(0.8);
  // Stands there for a while, longer than the plants lie.
  m.vx = m.vz = 0;
  for (let i = 0; i < 80; i += 1) part.update(1, view);
  go(m, 0, 4, 0.4);
  expect(far(box, m)).toBeGreaterThan(m.spec.half[0] + 0.3);
});

test('what is no hedge stays hard at any speed', () => {
  const m = new Motion(SPECS.suv);
  m.vx = 20;
  for (const b of solids) {
    const c = colliders.get(b.id)!;
    expect(soft.isHedge(c.handle)).toBe(hedgesAt.has(b.id));
    if (!hedgesAt.has(b.id)) expect(soft.isSoft(c.handle, m)).toBe(false);
  }
});

test.each(['sedan', 'bike'] as const)(
  'a %s that drives wild through the gardens enters no building and never falls',
  (kind) => {
    let seed = 11;
    const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const ways = crossings(kind);
    expect(ways.length).toBeGreaterThan(2);
    const m = new Motion(SPECS[kind]);
    Object.assign(view, {
      car: { id: 'real:0', home: 'yard:1', spec: m.spec, motion: m },
    });
    let gas = 1,
      steer = 0,
      through = 0;
    const off = driveEvents.onCrash(
      (c) => (through += Number(c.what === 'bush')),
    );
    for (let i = 0; i < ways.length * 600; i += 1) {
      if (i % 600 === 0) {
        // From the next hedge: straight through it first.
        const { start, yaw } = ways[i / 600]!;
        m.put({ ...start, y: 0, yaw }, around);
        steer = 0;
        gas = 1;
      }
      if (i % 600 > 90 && i % 45 === 0) {
        steer = Math.round(random() * 2 - 1);
        gas = random() < 0.75 ? 1 : 0;
      }
      m.step(1 / 60, { gas, brake: 1 - gas, steer, hand: false }, around);
      part.update(1 / 60, view);
      m.hits.length = 0;
      expect(m.y).toBeGreaterThan(-0.7);
      expect(m.y).toBeLessThan(1.4);
      expect(flat.lying).toBeLessThan(260);
      for (const b of campus.buildings)
        if (b.footprint)
          expect(pointInPolygon([m.x, m.z], b.footprint), b.id).toBe(false);
    }
    off();
    expect(through).toBeGreaterThanOrEqual(ways.length);
  },
);

test('the car of a friend lays the hedge down, too, and nothing slows it', () => {
  flat.home();
  const i = [...hedgesAt.values()].find((p) => p.length)![0]!;
  const p = flat.plants[i]!;
  const v = new Motion(SPECS.sedan);
  v.put({ x: p.x - 3, y: p.y ?? 0, z: p.z, yaw: 0 });
  view.fleet.friends.push({ motion: v, spec: v.spec } as never);
  for (let n = 0; n < 40; n += 1) {
    v.x += 0.15;
    part.update(1 / 60, view);
  }
  view.fleet.friends.length = 0;
  expect(flat.isFlat(i)).toBe(true);
});
