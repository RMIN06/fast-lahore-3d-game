import { afterAll, beforeAll, beforeEach, expect, test, vi } from 'vitest';
import { readdirSync, readFileSync } from 'node:fs';
import type RAPIER from '@dimforge/rapier3d-compat';
import {
  BoxGeometry,
  Group,
  Mesh,
  MeshStandardMaterial,
  PerspectiveCamera,
  PlaneGeometry,
  Scene,
} from 'three';
import { lifted } from '../realism/lift';
import type { Manifest } from '../realism/manifest';
import { flat } from '../state/flat';
import { physicsRef } from '../state/minigame-store';
import { campusBounds } from '../systems/campus-geometry';
import { createPhysicsWorld, initRapier } from '../systems/physics';
import type { World } from '../systems/physics';
import { loadedCampus } from '../world/campus';
import { campusPhysics, interiorLayouts } from '../world/interiors';
import { Around } from './around';
import { driveEvents } from './events';
import { driver } from './hook';
import { lightOf, lights } from './light';
import type { LightBox, LightPlace } from './light';
import { Motion } from './motion';
import type { Contact } from './motion';
import type { DrivePart, DriveView } from './parts';
import { SPECS } from './specs';
import { vehicleLines } from './walls';

vi.mock('../fx/sound', () => ({ fxPlay: vi.fn(() => true), fxWant: vi.fn() }));

// Dustbins, cones, pots and chairs of the real campus, and a car that runs into them.

const { campus } = loadedCampus;
const plants = readdirSync('public/world')
  .filter((f) => f.endsWith('.json'))
  .flatMap(
    (f) =>
      (JSON.parse(readFileSync(`public/world/${f}`, 'utf8')) as Manifest)
        .plants ?? [],
  );
const physics = campusPhysics(campus);
const boxes: LightBox[] = physics.colliders.flatMap((c) =>
  c.kind === 'box' && c.id.startsWith('solid:')
    ? [
        {
          id: c.id,
          x: c.center[0],
          y: c.center[1] - c.halfExtents[1],
          z: c.center[2],
          yaw: c.rotationY ?? 0,
          w: c.halfExtents[0] * 2,
          d: c.halfExtents[2] * 2,
          h: c.halfExtents[1] * 2,
        },
      ]
    : [],
);
const all = lightOf(boxes);

let world: World, around: Around, part: DrivePart, view: DriveView;
let ground: Mesh;
const scene = new Scene();
const models = new Map<string, Mesh>();
const colliders = new Map<string, RAPIER.Collider>();
beforeAll(async () => {
  const R = await initRapier();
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
  physicsRef.current = { R, world } as unknown as typeof physicsRef.current;
  driver.rig = {
    colliders,
    look: () => ({ yaw: 0, pitch: 0 }),
    setBody: () => undefined,
    clearFurniture: () => undefined,
  };
  flat.grow(plants);
  around = new Around(
    R,
    world,
    undefined,
    vehicleLines(campus, interiorLayouts(campus)),
  );
  // The campus as big meshes: here one box for each thing, and the ground.
  const north = new Group(),
    campusWorld = new Group(),
    root = new Group(),
    material = new MeshStandardMaterial();
  north.name = 'part:north';
  campusWorld.name = 'realistic-world';
  ground = new Mesh(
    new PlaneGeometry(400, 400).rotateX(-Math.PI / 2).translate(50, 0, 100),
    material,
  );
  north.add(ground);
  for (const t of all) {
    const m = new Mesh(
      new BoxGeometry(t.w - 0.02, t.h - 0.02, t.d - 0.02)
        .rotateY(t.yaw)
        .translate(t.x, t.y + t.h / 2, t.z),
      material,
    );
    models.set(t.id, m);
    north.add(m);
  }
  campusWorld.add(north);
  scene.add(campusWorld, root);
  scene.updateMatrixWorld(true);
  view = {
    car: undefined,
    effects: { root },
    fleet: { real: [], parked: [], friends: [], awake: [] },
    around,
    people: [],
    camera: new PerspectiveCamera(),
  } as unknown as DriveView;
  part = lights(view);
});
beforeEach(() => part.home());
afterAll(() => {
  part.dispose();
  driver.rig = undefined;
  physicsRef.current = undefined;
});

const list: Contact[] = Array.from({ length: 8 }, () => ({
  nx: 0,
  nz: 0,
  depth: 0,
  px: 0,
  pz: 0,
  what: '',
}));
/** A free way that leads to the thing: where it begins, or nothing. */
function wayTo(t: LightPlace, kind: 'sedan' | 'bike', run = 4.5) {
  const spec = SPECS[kind];
  for (let k = 0; k < 16; k += 1) {
    const yaw = (k * Math.PI) / 8,
      cos = Math.cos(yaw),
      sin = Math.sin(yaw);
    let ok = true,
      level: number | undefined;
    for (let s = -run; s <= 2 && ok; s += 0.4) {
      const m = new Motion(spec);
      m.put({ x: t.x + cos * s, y: t.y + 0.1, z: t.z - sin * s, yaw }, around);
      level ??= m.y; // no rim of a pool on the way
      ok =
        Math.abs(m.y - t.y) < 0.3 &&
        Math.abs(m.y - level) < 0.2 &&
        around.contacts(m, list) === 0;
    }
    part.home();
    if (ok) return { x: t.x - cos * run, y: t.y, z: t.z + sin * run, yaw };
  }
  return undefined;
}
function go(m: Motion, speed: number, seconds: number) {
  const car = { id: 'real:0', home: 'yard:1', spec: m.spec, motion: m };
  Object.assign(view, { car });
  m.vx = Math.cos(m.yaw) * speed;
  m.vz = -Math.sin(m.yaw) * speed;
  let least = Infinity;
  for (let i = 0; i < seconds * 60; i += 1) {
    m.step(1 / 60, { gas: 0.4, brake: 0, steer: 0, hand: false }, around);
    part.update(1 / 60, view);
    least = Math.min(least, m.speed);
  }
  Object.assign(view, { car: undefined });
  return least;
}
const settle = () => {
  for (let i = 0; i < 600; i += 1) part.update(1 / 60, view);
};
const thrown = () => scene.getObjectByName('light-things')!.children;
const whole = (m: Mesh) => {
  const { array } = m.geometry.index!;
  for (let i = 0; i < array.length; i += 3)
    if (array[i] === array[i + 1]) return false;
  return true;
};

test('which things of the campus are light', () => {
  const n: Record<string, number> = {};
  for (const t of all) n[t.kind.name] = (n[t.kind.name] ?? 0) + 1;
  expect(n).toEqual({
    bin: 16,
    'round bin': 4,
    cone: 7,
    'clay pot': 10,
    pot: 9,
    'plant pot': 6,
    board: 2,
    post: 6,
    barrow: 1,
    chair: 40,
  });
});

test.each(['bin', 'round bin', 'cone', 'clay pot', 'pot', 'board', 'post'])(
  'a car throws a %s away and drives on',
  (name) => {
    let tried = 0;
    const crashes: string[] = [];
    const off = driveEvents.onCrash((c) => crashes.push(c.what));
    for (const t of all) {
      if (t.kind.name !== name || tried === 2) continue;
      // Between the tables of the cafe and round the pool only a motorbike has room.
      const kind = /board|post/.test(name) ? 'bike' : 'sedan',
        from = wayTo(t, kind) ?? wayTo(t, kind, 3.2);
      if (!from) continue;
      tried += 1;
      const m = new Motion(SPECS[kind]);
      m.put(from, around);
      const box = colliders.get(t.id)!;
      const least = go(m, 9, 0.5);
      expect(least, t.id).toBeGreaterThan(7.5); // never like a wall
      expect(thrown().length, t.id).toBeGreaterThan(0);
      expect(whole(models.get(t.id)!)).toBe(false);
      expect(whole(ground)).toBe(true);
      settle();
      const at = box.translation();
      expect(Math.hypot(at.x - t.x, at.z - t.z), t.id).toBeGreaterThan(1.5);
      expect(at.y - t.y).toBeLessThan(1.2);
      expect(box.isEnabled()).toBe(true);

      // A match that clears the ground, or a new start: it stands again.
      for (const back of lifted) back();
      expect(thrown()).toHaveLength(0);
      expect(whole(models.get(t.id)!)).toBe(true);
      expect(box.translation().x).toBeCloseTo(t.x, 3);
      expect(box.translation().y).toBeCloseTo(t.y + t.h / 2, 3);
    }
    off();
    expect(tried).toBeGreaterThan(0);
    expect(crashes).toEqual([]); // no dent, no broken glass, nobody is hurt
  },
);

test('slowly it is pushed along, and a motorbike gets past, too', () => {
  const t = all.find((b) => b.kind.name === 'bin' && wayTo(b, 'bike'))!;
  const m = new Motion(SPECS.bike);
  m.put(wayTo(t, 'bike')!, around);
  expect(go(m, 6, 1)).toBeGreaterThan(4);
  expect(thrown().length).toBeGreaterThan(0); // two of them stand side by side
  part.home();
  const slow = new Motion(SPECS.sedan),
    u = all.find((b) => b.kind.name === 'bin' && wayTo(b, 'sedan'))!;
  slow.put(wayTo(u, 'sedan', 3)!, around);
  go(slow, 1, 3);
  expect(Math.hypot(slow.vx, slow.vz)).toBeGreaterThan(0.8);
  expect(thrown().length).toBeGreaterThan(0);
});

test('the plant goes with its pot, and comes back with it', () => {
  const t = all.find((b) => b.kind.name === 'clay pot' && wayTo(b, 'sedan'))!;
  const i = plants.findIndex((p) => Math.hypot(p.x - t.x, p.z - t.z) < 0.2);
  const m = new Motion(SPECS.sedan);
  m.put(wayTo(t, 'sedan')!, around);
  expect(flat.carried(i)).toBeUndefined();
  go(m, 9, 1);
  const by = flat.carried(i)!;
  expect(by).toBeDefined();
  part.home();
  expect(flat.carried(i)).toBeUndefined();
});

test('a chair flies, but not while somebody sits on it; its table stays', () => {
  const t = all.find((b) => b.kind.name === 'chair')!;
  const drive = () => {
    const v = new Motion(SPECS.sedan);
    // As a friend drives it: his own page looks after what stops him.
    v.put({ x: t.x - 4, y: t.y, z: t.z, yaw: 0 });
    v.vx = 8;
    view.fleet.friends.push({ motion: v, spec: v.spec } as never);
    for (let n = 0; n < 40; n += 1) {
      v.x += 8 / 60;
      part.update(1 / 60, view);
    }
    view.fleet.friends.length = 0;
  };
  (view.people as unknown[]).push({ x: t.x, y: t.y, z: t.z, r: 0.3 });
  drive();
  expect(whole(models.get(t.id)!)).toBe(true);
  (view.people as unknown[]).length = 0;
  drive();
  expect(whole(models.get(t.id)!)).toBe(false);
});

test('a friend who drives into a bin throws it here as well', () => {
  const t = all.find((b) => b.kind.name === 'bin')!;
  const v = new Motion(SPECS.sedan);
  v.put({ x: t.x - 4, y: t.y, z: t.z, yaw: 0 });
  v.vx = 9;
  view.fleet.friends.push({ motion: v, spec: v.spec } as never);
  for (let n = 0; n < 40; n += 1) {
    v.x += 9 / 60;
    part.update(1 / 60, view);
  }
  view.fleet.friends.length = 0;
  expect(thrown().length).toBeGreaterThan(0);
  expect(v.vx).toBe(9);
});
