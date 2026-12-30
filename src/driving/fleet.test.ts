import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import type RAPIER from '@dimforge/rapier3d-compat';
import { readFileSync } from 'node:fs';
import { Group } from 'three';
import { MiniGameRunner } from '../minigames/runner';
import type { MiniGameDef, Session } from '../minigames/types';
import type { Manifest } from '../realism/manifest';
import { parkedField } from '../realism/vehicles';
import { campusBounds } from '../systems/campus-geometry';
import {
  FurnitureSwitch,
  PAST_FURNITURE,
} from '../systems/furniture-colliders';
import { pickFocus } from '../systems/interaction';
import { createPhysicsWorld, initRapier } from '../systems/physics';
import type { Rapier, World } from '../systems/physics';
import { loadedCampus } from '../world/campus';
import { campusPhysics, interiorLayouts } from '../world/interiors';
import { Around } from './around';
import { pushOut } from './dodge';
import { exitPlace } from './exit';
import { Fleet, placeInView } from './fleet';
import type { Vehicle } from './fleet';
import type { Contact } from './motion';
import { SPECS } from './specs';
import { vehicleLines } from './walls';
import { driver } from './hook';

// Parked vehicles become real ones: the box of the one goes, the others stay.

let fleet: Fleet, world: World, furniture: FurnitureSwitch;
const gone: number[] = [],
  here: number[] = [];
let shape: RAPIER.Ball, rapier: Rapier;
beforeAll(async () => {
  const { campus } = loadedCampus;
  const R = (rapier = await initRapier());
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
    back: (i: number) => void here.push(i),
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

  test('back at its place: picture and box, also out of a row and in a basement', () => {
    const open = fleet.parked.filter((q) => !q.gone && q.y > -1);
    const row = open.filter((q) => q.kind === 'bike'),
      car = open.find((q) => q.kind === 'sedan')!,
      low = fleet.parked.find(
        (q) => !q.gone && q.kind === 'hatch' && q.y < -1,
      )!;
    furniture.update([low.x, low.y, low.z]);
    for (const p of [row[row.length - 1]!, car, low])
      // Twice: the second time it has the box of the first time.
      for (let i = 0; i < 2; i += 1) {
        const v = fleet.take(p);
        expect(v.home).toBe(p.id);
        fleet.remove(v);
        world.step();
        expect(blocked(p), `${p.id} away`).toBe(false);
        fleet.back(p.id);
        world.step();
        expect(blocked(p), `${p.id} back`).toBe(true);
        expect(p.gone).toBe(false);
        if (p.field !== undefined) expect(here).toContain(p.field);
      }
  });

  test('one that has driven home leaves a free place, and comes back to it', () => {
    const p = fleet.parked.find(
      (q) => q.kind === 'hatch' && q.y > -1 && !q.gone,
    )!;
    const { bodies } = fleet.boxes();
    expect(blocked(p)).toBe(true);
    fleet.sendAway(p);
    fleet.fresh();
    expect(gone.at(-1)).toBe(p.field);
    expect(blocked(p)).toBe(false);
    // Somebody parks there meanwhile.
    expect(fleet.placeFree(p)).toBe(true);
    const v = fleet.add('sedan', p, 0xffffff);
    expect(fleet.placeFree(p)).toBe(false);
    fleet.remove(v);
    fleet.back(p.id);
    fleet.fresh();
    expect(here.at(-1)).toBe(p.field);
    expect(blocked(p)).toBe(true);
    expect(p.gone || p.away).toBe(false);
    expect(fleet.boxes().bodies).toBe(bodies);
  });

  test('a car taken and left during a game is no leak, one of the game is', () => {
    const runner = new MiniGameRunner(
      () => world,
      new Group(),
      () => 0,
      () => fleet.boxes(),
    );
    const session = {
      result: () => undefined,
      dispose: () => undefined,
    } as unknown as Session;
    const def = { start: () => session } as unknown as MiniGameDef;
    const play = (what: () => void) => {
      runner.start(def, '', {} as Parameters<typeof runner.start>[2]);
      what();
      const { bodies, colliders } = runner.stop()!;
      return [bodies, colliders];
    };
    const row = fleet.parked.filter(
      (q) => !q.gone && q.kind === 'bike' && q.y > -1,
    );
    const p = row[Math.floor(row.length / 3)]!;
    expect(play(() => fleet.settle(fleet.take(p)))).toEqual([0, 0]);
    let mine: Vehicle | undefined;
    expect(
      play(() => {
        mine = fleet.add('van', { x: 0, y: 0, z: 0, yaw: 1 }, 0xffffff);
        fleet.settle(mine);
      }),
    ).toEqual([1, 1]);
    fleet.remove(mine!);
  });
});

describe('getting out where one got in', () => {
  test('works at every parked vehicle, on free ground', () => {
    const { campus } = loadedCampus;
    const around = new Around(
      rapier,
      world,
      undefined,
      vehicleLines(campus, interiorLayouts(campus)),
    );
    const none: string[] = [];
    const slid: string[] = [];
    let far = 0;
    for (const p of [...fleet.parked]) {
      if (p.gone) continue;
      if (p.y < -1) furniture.update([p.x, p.y, p.z]);
      const v = fleet.take(p);
      world.step();
      // Nobody touches a pedal: it stays where it was parked.
      v.motion.settleNow(around);
      for (let i = 0; i < 40; i += 1)
        v.motion.step(
          1 / 60,
          { gas: 0, brake: 0, steer: 0, hand: false },
          around,
        );
      const moved = Math.hypot(v.motion.x - p.x, v.motion.z - p.z);
      if (moved > 0.12)
        slid.push(
          `${p.id} ${p.kind} ${moved.toFixed(2)} ${v.motion.hits.map((h) => `${h.what}@${(h.x - p.x).toFixed(1)},${(h.z - p.z).toFixed(1)}`).join(' ')}`,
        );
      v.motion.put(p);
      const at = exitPlace(v.spec, p, around);
      if (!at) none.push(`${p.id} ${p.kind}`);
      else {
        expect(around.free(at.x, at.y, at.z)).toBe(true);
        expect(
          pushOut({ ...p, spec: v.spec }, at.x, at.z, 0.2),
        ).toBeUndefined();
        far = Math.max(far, Math.hypot(at.x - p.x, at.z - p.z));
      }
      // Left there again, as in the game.
      fleet.settle(v);
    }
    expect(none).toEqual([]);
    expect(slid).toEqual([]);
    expect(far).toBeLessThan(5);
  });
});

describe('E at every parked vehicle', () => {
  test('who has just got out and looks along the car gets in again with E', () => {
    const spec = SPECS.sedan;
    for (const turn of [0, 0.8, 2.5, -1.9]) {
      const v = { x: 5, z: -3, yaw: turn };
      const [ax, az] = spec.door;
      const feet: [number, number, number] = [
        v.x + Math.cos(turn) * ax + Math.sin(turn) * az,
        0,
        v.z - Math.sin(turn) * ax + Math.cos(turn) * az,
      ];
      const sees = (look: number) => {
        const [x, z] = placeInView(spec, v, feet, look);
        return pickFocus(feet, look, [
          {
            id: 'car',
            type: 'fixture',
            position: [x, 0, z],
            height: 1,
            label: '',
            verb: '',
          },
        ]);
      };
      // Along the nose, at the car, and to the tail; not with the back to it.
      expect(sees(turn - Math.PI / 2)).toBeDefined();
      expect(sees(turn)).toBeDefined();
      expect(sees(turn + Math.PI)).toBeUndefined();
    }
  });

  test('somebody can stand beside it, and it is the one that E means', () => {
    const { campus } = loadedCampus;
    const around = new Around(
      rapier,
      world,
      undefined,
      vehicleLines(campus, interiorLayouts(campus)),
    );
    const never: string[] = [];
    for (const p of fleet.parked) {
      if (p.gone) continue;
      if (p.y < -1) {
        furniture.update([p.x, p.y, p.z]);
        world.step();
      }
      let ok = false;
      for (let r = 0.8; r < 3.4 && !ok; r += 0.2)
        for (let k = 0; k < 16 && !ok; k += 1) {
          const a = (k * Math.PI) / 8,
            x = p.x + Math.cos(a) * r,
            z = p.z + Math.sin(a) * r;
          if (!around.free(x, p.y, z)) continue;
          const yaw = Math.atan2(x - p.x, z - p.z);
          const list = fleet.near([x, p.y, z], () => undefined);
          const eye = { x, y: p.y + 1.5, z };
          const f = pickFocus([x, p.y, z], yaw, list, (c) => {
            const to = {
              x: c.position[0] - eye.x,
              y: c.position[1] + c.height - eye.y,
              z: c.position[2] - eye.z,
            };
            const d = Math.hypot(to.x, to.y, to.z);
            const hit = world.castRay(
              new rapier.Ray(eye, { x: to.x / d, y: to.y / d, z: to.z / d }),
              d,
              true,
              undefined,
              PAST_FURNITURE,
            );
            return Boolean(hit && hit.timeOfImpact < d - 0.35);
          });
          ok = f?.id === `drive:${p.id}`;
        }
      if (!ok) never.push(`${p.id} ${p.kind}`);
    }
    expect(never).toEqual([]);
  });
});

test('nobody who gets in finds it somewhere else: what is parked stays where it stands', () => {
  const { campus } = loadedCampus;
  const around = new Around(
    rapier,
    world,
    undefined,
    vehicleLines(campus, interiorLayouts(campus)),
  );
  around.nameOf = fleet.nameOf;
  around.isThing = fleet.isThing;
  const touched: Contact[] = Array.from({ length: 16 }, () => ({
    nx: 0,
    nz: 0,
    depth: 0,
    px: 0,
    pz: 0,
    what: '',
  }));
  const jumps: string[] = [];
  let bikes = 0;
  for (const p of fleet.parked.filter((q) => !q.gone)) {
    furniture.update([p.x, p.y, p.z]);
    const v = fleet.take(p),
      { motion: m } = v;
    fleet.free(v);
    world.step();
    m.settleNow(around);
    const close = around.contacts(m, touched);
    // As in drive.ts: the handbrake holds it until the engine runs.
    for (let i = 0; i < 90; i += 1)
      m.step(1 / 60, { gas: 0, brake: 0, steer: 0, hand: i < 38 }, around);
    const far = Math.hypot(m.x - p.x, m.z - p.z);
    // A few motorbikes stand so close that they touch: a hand's breadth apart.
    if (p.kind === 'bike' && close && far < 0.12) bikes += 1;
    else if (far > 0.02) jumps.push(`${p.id} ${p.kind} ${far.toFixed(2)} m`);
    fleet.remove(v);
    fleet.back(p.id);
    world.step();
  }
  furniture.update([0, 0, 0]);
  expect(jumps).toEqual([]);
  expect(bikes).toBeLessThan(10);
});
