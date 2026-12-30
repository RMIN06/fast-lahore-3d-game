import { afterAll, beforeAll, describe, expect, test, vi } from 'vitest';
import type RAPIER from '@dimforge/rapier3d-compat';
import { readFileSync } from 'node:fs';
import { PerspectiveCamera } from 'three';
import type { InstancedMesh } from 'three';
import type { Manifest } from '../realism/manifest';
import { makeVehicles, parkedField } from '../realism/vehicles';
import { usePlayerStore } from '../state/player-store';
import { campusBounds } from '../systems/campus-geometry';
import { createPhysicsWorld, initRapier } from '../systems/physics';
import type { Rapier, World } from '../systems/physics';
import { loadedCampus } from '../world/campus';
import { campusPhysics, interiorLayouts } from '../world/interiors';
import { Around } from './around';
import { boxOf, boxOnBox } from './boxes';
import { Crowd, pushed } from './dodge';
import type { Walker } from './dodge';
import type { DriveEffects } from './effects';
import { driveEvents } from './events';
import type { Crash } from './events';
import { Fleet, MOST } from './fleet';
import type { Vehicle } from './fleet';
import { driver } from './hook';
import { Motion } from './motion';
import type { Contact, Surroundings } from './motion';
import type { DrivePart, DriveView } from './parts';
import { pushing } from './pushing';
import { SPECS } from './specs';
import { boxOnCircle, boxOnLine, vehicleLines } from './walls';
import type { Box2 } from './walls';

vi.mock('../world/downloads', () => ({
  loadFile: () => new Promise(() => undefined),
}));
vi.mock('../fx/sound', () => ({ fxPlay: () => undefined }));

const contact = (): Contact => ({
  nx: 0,
  nz: 0,
  depth: 0,
  px: 0,
  pz: 0,
  what: '',
});
const box = (): Box2 => ({ x: 0, z: 0, yaw: 0, hx: 0, hz: 0 });
const none = { gas: 0, brake: 0, steer: 0, hand: false };

// ---- two on flat ground, without walls ----

type Kind = keyof typeof SPECS;
/** One runs into the other; both slide until they stand. */
function meet(a: Kind, b: Kind, speed: number, side = 0, turn = 0) {
  const one = new Motion(SPECS[a]),
    two = new Motion(SPECS[b]);
  one.put({ x: 0, y: 0, z: 0, yaw: 0 });
  const gap = SPECS[a].half[0] + Math.hypot(...SPECS[b].half) + 0.1;
  two.put({ x: gap, y: 0, z: side, yaw: turn });
  one.vx = speed;
  const p = box(),
    q = box();
  let before = 0,
    after = 0,
    worst = 0;
  const env: Surroundings = {
    wet: 0,
    ground: (_x, _z, _y, out) => {
      out.y = 0;
      out.kind = 'road';
      return true;
    },
    contacts(v, out) {
      const other = v === one ? two : one;
      boxOf(v, p);
      boxOf(other, q);
      const k = out[0]!;
      if (!boxOnBox(p, q, k)) return 0;
      k.what = k.id = 'other';
      k.mass = other.weight(k.px, k.pz, k.nx, k.nz);
      k.vx = other.vx + other.spin * (k.pz - other.z);
      k.vz = other.vz - other.spin * (k.px - other.x);
      before = Math.hypot(...both());
      return 1;
    },
    gave(k, jx, jz, v) {
      const [x0, z0] = both();
      const other = v === one ? two : one;
      other.give(k.px, k.pz, jx, jz);
      const [x1, z1] = both();
      after = Math.hypot(x1, z1);
      // `v` has its share already, so now the sum is the one from before.
      worst = Math.max(worst, Math.abs(after - before) / before);
      expect(Math.hypot(x1 - x0, z1 - z0)).toBeGreaterThan(0);
    },
  };
  const both = (): [number, number] => [
    one.vx * one.spec.mass + two.vx * two.spec.mass,
    one.vz * one.spec.mass + two.vz * two.spec.mass,
  ];
  let after1 = -1;
  for (let i = 0; i < 400; i += 1) {
    const was = two.speed;
    one.skid(1 / 60, env);
    if (after1 < 0 && two.speed > was + 0.1) after1 = one.speed;
    two.skid(1 / 60, env);
  }
  return {
    one,
    two,
    worst,
    far: Math.hypot(two.x - gap, two.z - side),
    after1,
  };
}

describe('two vehicles', () => {
  test('what the one loses the other one gets', () => {
    for (const [a, b] of [
      ['sedan', 'hatch'],
      ['bike', 'suv'],
      ['suv', 'bike'],
      ['van', 'van'],
    ] as const)
      for (const side of [0, 0.5])
        for (const turn of [0, 0.7, 1.57]) {
          const { worst, far } = meet(a, b, 9, side, turn);
          expect(worst).toBeLessThan(0.02);
          expect(far).toBeGreaterThan(0.001);
        }
  });

  test('a motorbike flies farther than a jeep, and costs less speed', () => {
    const bike = meet('sedan', 'bike', 9),
      jeep = meet('sedan', 'suv', 9);
    expect(bike.far).toBeGreaterThan(jeep.far * 2);
    expect(bike.after1).toBeGreaterThan(jeep.after1 + 2);
    expect(jeep.far).toBeGreaterThan(0.5);
    // Both stand in the end, and not in each other.
    for (const { one, two } of [bike, jeep]) {
      expect(one.speed + two.speed).toBe(0);
      const p = box(),
        q = box(),
        k = contact();
      boxOf(one, p);
      boxOf(two, q);
      if (boxOnBox(p, q, k)) expect(k.depth).toBeLessThan(0.03);
    }
  });

  test('hit at a corner it turns', () => {
    const { two } = meet('sedan', 'hatch', 9, 1.2);
    expect(Math.abs(two.yaw)).toBeGreaterThan(0.1);
  });

  test('one that has a wall behind it stops the other one like a wall', () => {
    const m = new Motion(SPECS.hatch);
    const env: Surroundings = {
      wet: 0,
      ground: (_x, _z, _y, out) => {
        out.y = 0;
        out.kind = 'road';
        return true;
      },
      contacts: (v, out) => {
        Object.assign(out[0]!, {
          nx: -1,
          nz: 0,
          depth: Math.max(0, v.x),
          px: v.x + 1.8,
          pz: 0,
          mass: undefined,
        });
        return v.x >= 0 ? 1 : 0;
      },
    };
    m.put({ x: 0, y: 0, z: 0, yaw: 0 });
    m.skid(1 / 60, env);
    expect(m.backedBy(1, 0)).toBe(true);
    expect(m.backedBy(-1, 0)).toBe(false);
    expect(m.backedBy(0, 1)).toBe(false);
  });
});

// ---- on the campus ----

const { campus } = loadedCampus;
const layouts = interiorLayouts(campus);
const lines = vehicleLines(campus, layouts);
const spots = ['south', 'extras'].flatMap(
  (f) =>
    (JSON.parse(readFileSync(`public/world/${f}.json`, 'utf8')) as Manifest)
      .vehicles ?? [],
);
let R: Rapier,
  world: World,
  fleet: Fleet,
  around: Around,
  part: DrivePart,
  view: DriveView,
  shade: InstancedMesh;
const camera = new PerspectiveCamera();
/** The campus at the start of a visit. */
async function build() {
  R = await initRapier();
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
  driver.rig = {
    colliders,
    look: () => ({ yaw: 0, pitch: 0 }),
    setBody: () => undefined,
    clearFurniture: () => undefined,
  };
  const field = makeVehicles(spots, 1);
  shade = field.group.children[0] as InstancedMesh;
  fleet = new Fleet(R, world);
  around = new Around(R, world, undefined, lines);
  around.nameOf = fleet.nameOf;
  around.isThing = fleet.isThing;
  view = {
    car: undefined,
    fleet,
    around,
    effects: {} as DriveEffects,
    people: around.people,
    camera,
  };
  part = pushing(view);
  world.step();
}
beforeAll(build);
afterAll(() => {
  part.dispose();
  parkedField.current = undefined;
  driver.rig = undefined;
});

const random = (seed: number) => () =>
  (seed = (seed * 16807) % 2147483647) / 2147483647;
const poses = () =>
  fleet.parked.map((p) => [p.x, p.y, p.z, p.yaw, p.lean ?? 0, p.gone]);
const over = (m: { x: number; z: number; yaw: number }, kind: Kind) => {
  const b = box(),
    k = contact();
  Object.assign(b, { x: m.x, z: m.z, yaw: m.yaw });
  [b.hx, b.hz] = SPECS[kind].half;
  let deep = 0;
  for (const l of lines)
    if (l.y1 > 50 && boxOnLine(b, l.a[0], l.a[1], l.b[0], l.b[1], k))
      deep = Math.max(deep, k.depth);
  return deep;
};
const within = (
  x: number,
  z: number,
  p: readonly (readonly [number, number])[],
) => {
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
};
const indoors = campus.buildings.flatMap((b) =>
  b.footprint ? [b.footprint] : [],
);
const yard = () => fleet.parked.filter((p) => p.field !== undefined);

/** A car at the wheel, as drive.ts does it. */
function wheel(kind: Kind): Vehicle {
  const v = fleet.add(kind, { x: 0, y: 0, z: 0, yaw: 0 }, 0xffffff);
  v.engine = true;
  view.car = v;
  return v;
}
function frame(v: Vehicle, gas = 1) {
  v.motion.step(1 / 60, { ...none, gas }, around);
  v.motion.hits.length = 0;
  part.update(1 / 60, view);
}
/** In front of a parked vehicle, on free ground, with this speed; false: no room. */
function aim(
  v: Vehicle,
  p: { x: number; z: number },
  a: number,
  speed: number,
) {
  const list = Array.from({ length: 16 }, contact);
  for (const far of [3.5, 4.5, 6]) {
    v.motion.put(
      { x: p.x - Math.cos(a) * far, y: 0, z: p.z + Math.sin(a) * far, yaw: a },
      around,
    );
    if (
      around.contacts(v.motion, list) ||
      Math.abs(v.motion.y) > 0.5 ||
      indoors.some((b) => within(v.motion.x, v.motion.z, b)) ||
      !within(v.motion.x, v.motion.z, campus.boundary.polygon!)
    )
      continue;
    v.motion.vx = Math.cos(a) * speed;
    v.motion.vz = -Math.sin(a) * speed;
    return true;
  }
  return false;
}
/** Home again, as `Drive.home`. */
function home() {
  part.home();
  for (const v of [...fleet.real]) fleet.remove(v);
  view.car = undefined;
  around.people.length = 0;
  world.step();
}

function wild(seed: number, pushes: number) {
  const next = random(seed),
    all = yard();
  const deep = new Map(all.map((p) => [p, over(p, p.kind)]));
  const k = contact(),
    b = box();
  let hit = 0,
    most = 0,
    slow = 0,
    frames = 0;
  for (let i = 0; hit < pushes && i < pushes * 6; i += 1) {
    const kind = (['sedan', 'suv', 'bike', 'van', 'hatch'] as const)[i % 5]!;
    const p = all[Math.floor(next() * all.length)]!;
    const v = wheel(kind);
    if (!aim(v, p, next() * 6.28, 5 + next() * 12)) {
      fleet.remove(v);
      continue;
    }
    hit += 1;
    // Some people stand about who do not get out of the way.
    around.people.length = 0;
    for (let n = 0; n < 6; n += 1) {
      const q = {
        x: p.x + next() * 12 - 6,
        y: 0,
        z: p.z + next() * 12 - 6,
        r: n % 2 ? 0.36 : 1.3,
      };
      const taken = [...all, v.motion].some((o) => {
        boxOf(
          'spec' in o ? o : Object.assign(new Motion(SPECS[o.kind]), o, {}),
          b,
        );
        b.hx += 0.1;
        b.hz += 0.1;
        return (
          Math.abs(o.x - q.x) < 5 &&
          Math.abs(o.z - q.z) < 5 &&
          boxOnCircle(b, q.x, q.z, q.r, k)
        );
      });
      if (!taken) around.people.push(q);
    }
    for (let f = 0; f < 150; f += 1) {
      const t = performance.now();
      frame(v, f < 60 ? 1 : 0);
      slow += performance.now() - t;
      frames += 1;
      most = Math.max(most, fleet.awake.length);
      for (const { motion: m, parked } of fleet.awake) {
        expect(Number.isFinite(m.x + m.y + m.z + m.yaw + m.lean)).toBe(true);
        for (const q of around.people) {
          boxOf(m, b);
          if (boxOnCircle(b, q.x, q.z, q.r, k))
            expect(k.depth).toBeLessThan(0.03);
        }
        expect(over(m, m.spec.kind)).toBeLessThan(
          Math.max(0.12, (parked && deep.get(parked)) ?? 0) + 0.02,
        );
      }
    }
    fleet.remove(v);
  }
  return { hit, most, ms: slow / frames };
}

describe('on the campus', () => {
  test('200 wild pushes: nothing in a building, over a line or into somebody', () => {
    const start = poses(),
      boxes = world.colliders.len() - fleet.boxes().colliders,
      dark = Array.from(shade.instanceMatrix.array);
    const { hit, most, ms } = wild(11, 200);
    expect(hit).toBe(200);
    expect(most).toBeGreaterThan(3);
    expect(most).toBeLessThanOrEqual(MOST);
    const far = yard().filter(
      (p, i) => Math.hypot(p.x - spots[i]!.x, p.z - spots[i]!.z) > 0.5,
    );
    expect(far.length).toBeGreaterThan(60);
    for (const p of yard()) {
      for (const b of indoors) expect(within(p.x, p.z, b)).toBe(false);
      expect(within(p.x, p.z, campus.boundary.polygon!)).toBe(true);
    }
    console.info(
      `${far.length} moved, ${most} at once, ${ms.toFixed(2)} ms per frame`,
    );
    home();
    expect(poses()).toEqual(
      start.map(([x, y, z, r]) => [x, y, z, r, 0, false]),
    );
    expect(Array.from(shade.instanceMatrix.array)).toEqual(dark);
    expect(world.colliders.len() - fleet.boxes().colliders).toBe(boxes);
    expect(fleet.awake.length + fleet.low.length + fleet.moved.size).toBe(0);
  });

  test('the same drive ends the same', async () => {
    const ends: unknown[] = [];
    for (let i = 0; i < 2; i += 1) {
      part.dispose();
      await build();
      wild(5, 12);
      ends.push(poses());
      home();
    }
    expect(ends[1]).toEqual(ends[0]);
  });

  /** Those of a kind, the one with the most room around it first: the rows are packed. */
  const roomy = (kind: string) => {
    const all = yard();
    const room = (p: (typeof all)[number]) =>
      Math.min(
        ...all.map((q) => (q === p ? 99 : Math.hypot(q.x - p.x, q.z - p.z))),
      );
    return all
      .filter((p) => p.kind === kind)
      .map((p) => ({ p, room: room(p) }))
      .sort((a, b) => b.room - a.room)
      .map(({ p }) => p);
  };

  /** Drives into the first car that has room before it. */
  const ram = (speed: number, kind: 'bike' | 'sedan' = 'sedan') => {
    const v = wheel('sedan');
    for (const p of kind === 'bike' ? yard() : roomy(kind))
      if (p.kind === kind)
        for (let k = 0; k < 8; k += 1)
          if (aim(v, p, p.yaw + (k * Math.PI) / 4, speed)) {
            const at = { x: p.x, z: p.z };
            frame(v, 0);
            for (let i = 0; i < 40 && !fleet.awake.length; i += 1) frame(v, 0);
            if (fleet.awake.some((a) => a.parked === p))
              return {
                v,
                p,
                at,
                moved: () => Math.hypot(p.x - at.x, p.z - at.z),
              };
          }
    throw new Error('nobody to ram');
  };

  test('both vehicles tell their crash, each with its own share', () => {
    const told: Crash[] = [];
    const off = driveEvents.onCrash((c) => told.push({ ...c }));
    const { p, moved } = ram(9);
    expect(told[0]).toMatchObject({
      vehicle: p.id,
      driven: false,
      what: 'vehicle',
    });
    expect(told[0]!.speed).toBeGreaterThan(2);
    expect(told[0]!.speed).toBeLessThan(9);
    for (let i = 0; i < 300; i += 1) part.update(1 / 60, view);
    off();
    expect(moved()).toBeGreaterThan(0.3);
    expect(fleet.awake).toHaveLength(0);
    home();
  });

  test('a parking bump moves nothing', () => {
    const v = wheel('sedan'),
      p = roomy('suv')[0]!;
    for (let k = 0; k < 16; k += 1) if (aim(v, p, (k * Math.PI) / 8, 1)) break;
    for (let i = 0; i < 240; i += 1) {
      v.motion.vx *= 1;
      frame(v, 0);
    }
    expect(fleet.awake).toHaveLength(0);
    expect(fleet.moved.size).toBe(0);
    home();
  });

  test('a motorbike falls, lies, and is pushed on; who takes it lifts it up', () => {
    const { v } = ram(9, 'bike');
    for (let i = 0; i < 300; i += 1) part.update(1 / 60, view);
    const p = [...fleet.moved.keys()].find((q) => Math.abs(q.lean ?? 0) > 0.1)!;
    expect(Math.abs(p.lean ?? 0)).toBeGreaterThan(0.1);
    fleet.remove(v);
    view.car = undefined;
    const real = fleet.take(p);
    expect(real.motion.lean).toBe(p.lean);
    expect(real.motion.x).toBe(p.x);
    fleet.free(real);
    for (let i = 0; i < 60; i += 1) real.motion.rest(1 / 60);
    expect(Math.abs(real.motion.lean)).toBeLessThan(0.02);
    // And it is at its place again with everything else.
    fleet.remove(real);
    fleet.back(p.id);
    expect(p.x).toBe(spots[p.field!]!.x);
    home();
  });

  test('one that is taken while it slides goes on as a real one', () => {
    const { p } = ram(9);
    const a = fleet.awake.find((q) => q.parked === p)!;
    const real = fleet.take(p);
    expect(a.real).toBe(real);
    fleet.settle(real);
    expect(real.body).toBeUndefined();
    const x = real.motion.x,
      z = real.motion.z;
    for (let i = 0; i < 300; i += 1) part.update(1 / 60, view);
    expect(Math.hypot(real.motion.x - x, real.motion.z - z)).toBeGreaterThan(
      0.1,
    );
    expect(real.body).toBeDefined();
    fleet.remove(real);
    fleet.back(p.id);
    home();
  });

  test('a pushed car stops before the player on foot', () => {
    const p = roomy('sedan')[0]!;
    const a = fleet.wake(p.id)!,
      m = a.motion;
    let far = 9;
    const b = box(),
      k = contact();
    for (let i = 0; i < 16; i += 1) {
      // Where it has room to slide to: along or across, whatever is free.
      const way = (i * Math.PI) / 8,
        x = p.x + Math.cos(way) * 3.2,
        z = p.z + Math.sin(way) * 3.2;
      if (!around.free(x, 0.1, z)) continue;
      usePlayerStore.setState({ position: [x, 0.05, z] });
      m.give(
        m.x,
        m.z,
        Math.cos(way) * 7 * m.spec.mass,
        Math.sin(way) * 7 * m.spec.mass,
      );
      for (let f = 0; f < 120; f += 1) {
        around.people.length = 0;
        part.update(1 / 60, view);
        boxOf(m, b);
        expect(boxOnCircle(b, x, z, 0.38, k)).toBe(false);
        far = Math.min(far, Math.hypot(m.x - x, m.z - z));
      }
      break;
    }
    expect(far).toBeLessThan(3.2);
    home();
  });

  test('a blast throws what stands near, not what burns', () => {
    const p = yard().find((q) => q.kind === 'hatch')!;
    driveEvents.blast({ x: p.x, y: 0, z: p.z, radius: 8, vehicle: p.id });
    expect(fleet.awake.length).toBeGreaterThan(0);
    expect(fleet.awake.length).toBeLessThanOrEqual(MOST);
    expect(fleet.awake.some((a) => a.parked === p)).toBe(false);
    for (let i = 0; i < 300; i += 1) part.update(1 / 60, view);
    expect(fleet.awake).toHaveLength(0);
    home();
  });

  test('before a door it goes home when nobody is near', () => {
    const { p, v } = ram(9);
    for (let i = 0; i < 300; i += 1) part.update(1 / 60, view);
    fleet.remove(v);
    view.car = undefined;
    const m = fleet.moved.get(p)!,
      door = campus.buildings.find((b) => b.id === 'F')!.entries![0]!.position!;
    [m.x, m.z] = [door[0], door[1]];
    [p.x, p.z] = [door[0], door[1]];
    camera.position.set(door[0], 1.6, door[1]);
    camera.updateMatrixWorld();
    for (let i = 0; i < 130; i += 1) part.update(1 / 60, view);
    expect(fleet.moved.has(p)).toBe(true);
    camera.position.set(-500, 1.6, -500);
    camera.updateMatrixWorld();
    for (let i = 0; i < 130; i += 1) part.update(1 / 60, view);
    expect(fleet.moved.has(p)).toBe(false);
    expect(p.x).toBe(spots[p.field!]!.x);
    home();
  });
});

test('people jump away from a pushed car as well', () => {
  const m = new Motion(SPECS.sedan);
  m.put({ x: 0, y: 0, z: 0, yaw: 0 });
  m.vx = 5;
  const people = new Crowd();
  const shouts: string[] = [];
  people.onShout = (id) => shouts.push(id);
  const who: Walker[] = [
    { id: 'walks', at: [4, 0, 0.2], stays: false },
    { id: 'sits', at: [5, 0, 0], stays: true },
  ];
  pushed.sliding.push(m);
  for (let i = 0; i < 40; i += 1) people.update(1 / 60, who, undefined, []);
  pushed.sliding.length = 0;
  expect(shouts).toEqual(['walks']);
  expect(Math.abs(0.2 + people.of('walks')!.z)).toBeGreaterThan(
    SPECS.sedan.half[1],
  );
});

describe('pushed on the computer of a friend', () => {
  test('a motorbike glides to where it lies there, with a box again', () => {
    home();
    const p = yard().find((q) => q.kind === 'bike')!;
    const to = { x: p.x + 1.2, y: p.y, z: p.z, yaw: p.yaw + 0.4, lean: 1.3 };
    const boxes = fleet.boxes().colliders;
    expect(fleet.lead(p.id, to, true)).toBe(true);
    let last = p.x;
    for (let i = 0; i < 40; i += 1) {
      part.update(1 / 60, view);
      expect(Math.abs(p.x - last)).toBeLessThan(0.3);
      last = p.x;
    }
    expect(p.x).toBeCloseTo(to.x, 2);
    expect(p.lean).toBeCloseTo(1.3, 2);
    expect(fleet.awake).toHaveLength(0);
    expect(fleet.boxes().colliders).toBeGreaterThanOrEqual(boxes);
    // The same word once more changes nothing.
    expect(fleet.lead(p.id, to, true)).toBe(true);
    expect(fleet.awake).toHaveLength(0);
    home();
  });
  test('without more news it stays where it is; unknown ones are left out', () => {
    home();
    const p = yard()[0]!;
    fleet.lead(
      p.id,
      { x: p.x + 1, y: p.y, z: p.z, yaw: p.yaw, lean: 0 },
      false,
    );
    for (let i = 0; i < 60 * 4; i += 1) part.update(1 / 60, view);
    expect(fleet.awake).toHaveLength(0);
    const nowhere = { x: 0, y: 0, z: 0, yaw: 0, lean: 0 };
    expect(fleet.lead('yard:9999', nowhere, true)).toBe(true);
    home();
  });
});
