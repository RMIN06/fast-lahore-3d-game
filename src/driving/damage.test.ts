import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import type { Camera } from 'three';
import { Matrix4 } from 'three';
import { useMiniGameStore } from '../state/minigame-store';
import { usePlayerStore } from '../state/player-store';
import { crowd } from '../state/salam-store';
import {
  CLEAR,
  fireNow,
  isBurning,
  isDead,
  LONGER,
  RING,
  useFireStore,
} from './burn';
import {
  BATTERED,
  Condition,
  GLASS_BACK,
  harm,
  Ledger,
  MODELS,
  paceOf,
  share,
  stateOf,
  Wearing,
  WRECK_NEAR,
  WRECK_STAYS,
} from './damage';
import { driveEvents } from './events';
import type { Blast, Crash } from './events';
import type { Vehicle } from './fleet';
import { driver } from './hook';
import { Motion } from './motion';
import type { DriveView } from './parts';
import { Sharing } from './sharing';
import type { Wreck } from './sharing';
import { SPECS } from './specs';

// The numbers of the damage, and the part of driving with a small fleet of
// plain objects. No picture and no physics.

const DT = 1 / 60;

describe('one vehicle', () => {
  test('what a hit does', () => {
    expect(harm(4)).toBe(0);
    expect(harm(2.5)).toBe(0);
    expect(harm(8)).toBeCloseTo(8.8);
    expect(harm(12)).toBeCloseTo(35.2);
    expect(harm(30)).toBe(45);
    expect(harm(8, true)).toBeCloseTo(8.8 * 1.4);
  });
  test('the states and what is left of the speed', () => {
    expect([0, 1, 29, 30, 59, 60, 99, 100].map(stateOf)).toEqual([
      'new',
      'dented',
      'dented',
      'battered',
      'battered',
      'smoking',
      'smoking',
      'finished',
    ]);
    expect([20, 40, 80].map(paceOf)).toEqual([1, 0.9, 0.7]);
  });
  test('bumps while parking leave nothing', () => {
    const c = new Condition('a', SPECS.sedan);
    for (let i = 0; i < 50; i += 1) c.hit(3.9, 1, 2.29, 0);
    expect(c.damage).toBe(0);
    expect(c.dents).toHaveLength(0);
  });
  test('three to five hits at 12 m/s finish a car', () => {
    const c = new Condition('a', SPECS.sedan);
    let n = 0;
    while (c.damage < 100) {
      c.hit(12, 1, 2.29, 0);
      n += 1;
    }
    expect(n).toBeGreaterThanOrEqual(3);
    expect(n).toBeLessThanOrEqual(5);
  });
  test('dents lie on the skin, at most four, none too deep', () => {
    const c = new Condition('a', SPECS.hatch);
    for (let i = 0; i < 60; i += 1) {
      const a = i * 1.7;
      c.hit(8 + (i % 5), 0.2, Math.cos(a) * 3, Math.sin(a) * 1.2);
    }
    expect(c.dents.length).toBeLessThanOrEqual(4);
    expect(c.dents.length).toBeGreaterThan(1);
    const [hx, hz] = SPECS.hatch.half;
    for (const d of c.dents) {
      expect(d.depth).toBeLessThanOrEqual(0.12);
      if (d.side) expect(Math.abs(d.z)).toBeCloseTo(hz);
      else expect(Math.abs(d.x)).toBeCloseTo(hx);
    }
  });
  test('windows: cracked, gone, and whole again when nobody looks', () => {
    const c = new Condition('a', SPECS.sedan);
    c.hit(5.5, 1, 2.29, 0);
    expect(c.glass).toBe('whole');
    c.hit(7, 1, 2.29, 0);
    expect(c.glass).toBe('cracked');
    c.hit(10, 1, 2.29, 0);
    expect(c.glass).toBe('gone');
    c.hit(7, 1, 2.29, 0);
    expect(c.glass).toBe('gone');
    c.update(GLASS_BACK + 1, true);
    expect(c.glass).toBe('gone');
    c.update(DT, false);
    expect(c.glass).toBe('whole');
    expect(c.dents.length).toBeGreaterThan(0);
  });
  test('a window breaks on the side of the hit, the others with heavy damage', () => {
    const [hx, hz] = SPECS.sedan.half;
    const after = (speed: number, x: number, z: number) => {
      const c = new Condition('a', SPECS.sedan);
      c.hit(speed, 1, x, z);
      return c.panes;
    };
    // A bump with the front at 36 km/h: whoever sits behind looks through a whole one.
    expect(after(9.9, hx, 0.2)).toEqual(['cracked', 'whole', 'whole', 'whole']);
    expect(after(10.1, hx, 0)).toEqual(['gone', 'whole', 'whole', 'whole']);
    expect(after(8, -hx, 0)).toEqual(['whole', 'cracked', 'whole', 'whole']);
    expect(after(8, 0.3, hz)).toEqual(['whole', 'whole', 'cracked', 'whole']);
    expect(after(8, 0.3, -hz)).toEqual(['whole', 'whole', 'whole', 'cracked']);

    const c = new Condition('a', SPECS.sedan);
    c.hit(10, 1, hx, 0);
    c.hit(10, 1, hx, 0);
    expect(c.damage).toBeLessThan(60);
    expect(c.panes[1]).toBe('whole');
    for (let i = 0; i < 2; i += 1) c.hit(10, 1, hx, 0);
    expect(c.damage).toBeGreaterThanOrEqual(60);
    expect(c.panes).toEqual(['gone', 'cracked', 'cracked', 'cracked']);
    c.update(GLASS_BACK + 1, false);
    expect(c.glass).toBe('whole');
  });
  test('the light one of two gets more', () => {
    expect(share(1, 1)).toBe(1);
    expect(share(1.2, 0.17)).toBeLessThan(0.3);
    const l = new Ledger();
    const [car, bike] = l.crash(
      10,
      { id: 'car', spec: SPECS.sedan, x: 2.29, z: 0 },
      { id: 'bike', spec: SPECS.bike, x: 0, z: 0.2 },
    );
    expect(bike).toBeGreaterThan(car * 3);
  });
});

/** A fleet of plain objects, as much of it as the part needs. */
function setup(n = 6) {
  const parked = Array.from({ length: n }, (_, i) => ({
    id: `yard:${i}`,
    kind: i === 5 ? ('bike' as const) : ('sedan' as const),
    x: i * 5,
    y: 0,
    z: 300,
    yaw: 0,
    colour: 0xffffff,
    field: i,
    gone: false,
  }));
  const real: Vehicle[] = [];
  const friends: Vehicle[] = [];
  const fleet = {
    parked,
    real,
    friends,
    awake: [],
    moved: new Map(),
    take(p: (typeof parked)[number]) {
      p.gone = true;
      const motion = new Motion(SPECS[p.kind]);
      motion.put(p);
      const v = {
        id: `real:${real.length}`,
        home: p.id,
        spec: SPECS[p.kind],
        motion,
        model: undefined,
        alarm: 0,
        engine: false,
      } as unknown as Vehicle;
      real.push(v);
      return v;
    },
    settle: () => undefined,
    remove: (v: Vehicle) => void real.splice(real.indexOf(v), 1),
    back: (id: string) => void (parked.find((p) => p.id === id)!.gone = false),
  };
  const nothing = () => undefined;
  const d = {
    car: undefined,
    fleet,
    around: { open: () => true },
    effects: {
      fumes: vi.fn(),
      blaze: vi.fn(),
      boom: vi.fn(),
      shards: vi.fn(),
      crash: nothing,
    },
    people: [],
    camera: { matrixWorld: new Matrix4() } as unknown as Camera,
  } as unknown as DriveView & { car: Vehicle | undefined };
  const part = new Wearing(d);
  const run = (seconds: number, each?: (t: number) => void) => {
    for (let t = 0; t < seconds; t += DT) {
      each?.(t);
      part.update(DT, d);
    }
  };
  return { d, part, fleet, parked, real, run };
}
const crash = (more: Partial<Crash>): Crash => ({
  vehicle: 'yard:0',
  driven: true,
  speed: 12,
  x: 2.3,
  y: 0,
  z: 300,
  nx: -1,
  nz: 0,
  what: 'wall',
  other: undefined,
  ...more,
});
const person = (id: string, x: number, z: number, state = 'idle') => {
  const people = crowd.people as Map<string, unknown>;
  people.set(id, {
    npc: { position: [x, 0, z] },
    motion: { activity: 'none', state },
    yaw: 0,
  });
};

let blasts: Blast[], off: () => void;
let s: ReturnType<typeof setup>;
beforeEach(() => {
  blasts = [];
  off = driveEvents.onBlast((b) => blasts.push({ ...b }));
  usePlayerStore.setState({ position: [0, 0, 303] });
  s = setup();
});
afterEach(() => {
  s.part.dispose();
  off();
  (crowd.people as Map<string, unknown>).clear();
  driver.dodge = undefined;
  useMiniGameStore.setState({ active: undefined });
});

describe('the part of driving', () => {
  test('both of a crash are damaged, and one hit told twice counts once', () => {
    const { part, d } = s;
    d.car = s.fleet.take(s.parked[0]!);
    driveEvents.crash(crash({ what: 'vehicle', other: 'yard:1' }));
    const a = part.ledger.get('yard:0')!.damage;
    expect(a).toBeCloseTo(35.2);
    expect(part.ledger.get('yard:1')!.damage).toBeCloseTo(35.2);
    driveEvents.crash(
      crash({
        vehicle: 'yard:1',
        driven: false,
        other: 'yard:0',
        what: 'vehicle',
      }),
    );
    expect(part.ledger.get('yard:1')!.damage).toBe(a);
    expect(part.ledger.get('yard:0')!.damage).toBe(a);
    driveEvents.crash(crash({ what: 'bush' }));
    expect(part.ledger.get('yard:0')!.damage).toBe(a);
    // One that slides into the next: each tells its own.
    driveEvents.crash(
      crash({
        vehicle: 'yard:2',
        driven: false,
        other: 'yard:3',
        what: 'vehicle',
        speed: 8,
      }),
    );
    expect(part.ledger.get('yard:2')!.damage).toBeCloseTo(8.8);
    expect(part.ledger.get('yard:3')).toBeUndefined();
  });

  test('damaged ones close by get a model, three at most, and give it back', () => {
    const { part, run, real, parked } = s;
    for (const p of parked) part.set(p.id, BATTERED + 5);
    run(4);
    expect(real).toHaveLength(MODELS);
    usePlayerStore.setState({ position: [0, 0, 500] });
    run(2);
    expect(real).toHaveLength(0);
    expect(parked.every((p) => !p.gone)).toBe(true);
    // The damage is remembered.
    expect(part.ledger.get('yard:0')!.damage).toBe(BATTERED + 5);
  });

  test('at 100 it burns for seven seconds and goes up, others only suffer', () => {
    const { part, run, real, d } = s;
    d.car = s.fleet.take(s.parked[0]!);
    part.set('yard:0', 100);
    run(0.3);
    const v = real[0]!;
    expect(isBurning(v.motion)).toBe(true);
    expect(isDead(v.motion)).toBe(true);
    expect(fireNow.at).toBeDefined();
    expect(useFireStore.getState().show).toBe('in');
    run(RING - 0.6);
    expect(blasts).toHaveLength(0);
    run(0.6);
    expect(blasts).toHaveLength(1);
    expect(blasts[0]).toMatchObject({ vehicle: 'yard:0', x: 0, z: 300 });
    expect(fireNow.at).toBeUndefined();
    expect(part.ledger.get('yard:0')).toMatchObject({
      burnt: true,
      dead: true,
      glass: 'gone',
    });
    // 5 m away gets something, 10 m away nothing; and no second fire.
    expect(part.ledger.get('yard:1')!.damage).toBe(40);
    expect(part.ledger.get('yard:2')).toBeUndefined();
    part.ledger.get('yard:1')!.damage = 95;
    driveEvents.blast(blasts[0]!);
    expect(part.ledger.get('yard:1')!.damage).toBe(99);
    run(10);
    expect(blasts).toHaveLength(2);
  });

  test('people run, and it waits for one who cannot get away', () => {
    const { part, run, d } = s;
    for (let i = 0; i < 6; i += 1) person(`p${i}`, i - 2, 302);
    part.set('yard:0', 100);
    run(5);
    for (let i = 0; i < 6; i += 1) {
      const a = driver.dodge!(`p${i}`)!;
      expect(Math.hypot(i - 2 + a.x, 2 + a.z)).toBeGreaterThan(CLEAR);
    }
    run(RING - 4);
    expect(blasts).toHaveLength(1);
    // Shut in on all sides: the fire goes out and nothing goes up.
    part.home();
    (d.around as unknown as { open: () => boolean }).open = () => false;
    part.set('yard:0', 100);
    run(RING + LONGER + 1);
    expect(blasts).toHaveLength(1);
    expect(part.ledger.get('yard:0')!.dead).toBe(true);
    expect(fireNow.at).toBeUndefined();
  });

  test('a runner of a game counts as well', () => {
    const { part, run, d } = s;
    (d.people as unknown as object[]).push({ x: 3, y: 0, z: 302, r: 0.4 });
    part.set('yard:0', 100);
    run(RING + 2);
    expect(blasts).toHaveLength(0);
    (d.people as unknown as object[]).length = 0;
    run(1);
    expect(blasts).toHaveLength(1);
  });

  test('no fire beside people who sit, in a basement, or in a game without driving', () => {
    const { part, run, parked } = s;
    const dead = (id: string) => {
      part.set(id, 100);
      run(RING + 1);
      expect(blasts).toHaveLength(0);
      expect(part.ledger.get(id)).toMatchObject({ dead: true, burnt: false });
      part.home();
    };
    person('sits', 12, 300, 'sit');
    dead('yard:0');
    (crowd.people as Map<string, unknown>).clear();
    parked[1]!.y = -3;
    dead('yard:1');
    useMiniGameStore.setState({ active: { id: 'x' } as never });
    dead('yard:2');
  });

  test('a dead car rolls out, a battered one is slower', () => {
    const { part, run, real, d } = s;
    d.car = s.fleet.take(s.parked[0]!);
    const m = real[0]!.motion;
    const go = (v: number) => {
      m.vx = v;
      m.vz = 0;
      m.ahead = v;
    };
    Object.defineProperty(m, 'speed', { get: () => Math.hypot(m.vx, m.vz) });
    part.set('yard:0', 70);
    run(3, () => go(Math.max(m.vx, 25)));
    run(3, () => (m.ahead = m.vx));
    expect(m.vx).toBeLessThanOrEqual(SPECS.sedan.top * 0.7 + 0.01);
    part.set('yard:0', 100);
    // Gas does nothing any more.
    run(6.5, () => {
      m.vx += 4 * DT;
      m.ahead = m.vx;
    });
    expect(m.vx).toBeLessThan(0.2);
  });

  test('the wreck goes when time and distance are right', () => {
    const c = new Condition('a', SPECS.sedan);
    c.finish(true);
    c.update(WRECK_STAYS + 1, false);
    expect(c.repaired(WRECK_NEAR - 1)).toBe(false);
    expect(c.repaired(WRECK_NEAR + 1)).toBe(true);
    const young = new Condition('b', SPECS.sedan);
    young.finish(true);
    young.update(5, false);
    expect(young.repaired(200)).toBe(false);
  });

  test('home: nothing is left of it', () => {
    const { part, run } = s;
    person('p', 2, 302);
    part.set('yard:0', 100);
    run(2);
    part.home('yard:0');
    expect(fireNow.at).toBeUndefined();
    run(RING + 2);
    expect(blasts).toHaveLength(0);
    part.home();
    expect(part.ledger.all.size).toBe(0);
    expect(driver.dodge).toBeUndefined();
    expect(useFireStore.getState().show).toBeUndefined();
  });
});

describe('friends in a room', () => {
  /** Two computers with the same campus. */
  const two = () => {
    const [a, b] = [setup(), setup()];
    const share = (s: typeof a) =>
      new Sharing(s.d, s.part, (id) => s.part.home(id));
    return { a, b, tells: share(a), hears: share(b) };
  };

  test('a bent parked car is bent for the others, and nobody says it twice', () => {
    const { a, b, tells, hears } = two();
    driveEvents.crash(crash({ vehicle: 'yard:0', speed: 11 }));
    // Both parts hear the same event here: the second computer begins anew.
    b.part.home();
    const told = tells.wrecks();
    expect(told).toHaveLength(1);
    expect(tells.wrecks()).toHaveLength(0);
    expect(hears.take('p2', told[0]!)).toBe(true);
    const [one, other] = [a, b].map((s) => s.part.ledger.get('yard:0')!);
    expect(other!.damage).toBeCloseTo(one!.damage, 0);
    expect(other!.dents).toHaveLength(one!.dents.length);
    expect(other!.panes).toEqual(one!.panes);
    // No echo.
    expect(hears.wrecks()).toHaveLength(0);
    // Somebody new gets all of it.
    expect(hears.wrecks(true)).toHaveLength(1);
    a.part.dispose();
    b.part.dispose();
  });

  test('a fallen motorbike with a model of its own is told as lying', () => {
    const { a, b, tells } = two();
    const bike = a.parked.find((p) => p.kind === 'bike')!;
    a.fleet.take(bike).motion.down = -0.4;
    expect(tells.moved()).toMatchObject([{ id: bike.id, lean: -0.4 }]);
    a.part.dispose();
    b.part.dispose();
  });

  test('the car a friend drives keeps its dents when he gets out', () => {
    const { a, b, hears } = two();
    const w: Wreck = {
      id: '',
      mine: true,
      damage: 40,
      dents: [[2, 0, 0.1, 0]],
      panes: '1000',
      state: 0,
      boom: false,
    };
    // Not seen yet: it waits.
    expect(hears.take('p2', w)).toBe(false);
    const motion = new Motion(SPECS.sedan);
    const v = hears.drives(
      'p2',
      { spec: SPECS.sedan, motion, model: undefined, colour: 1 },
      undefined,
      undefined,
    );
    expect(hears.take('p2', w)).toBe(true);
    b.run(0.1);
    expect(b.part.ledger.get('friend:p2')!.damage).toBe(40);
    const stands = b.fleet.take(b.parked[3]!);
    hears.gone(v, stands);
    b.run(0.1);
    expect(b.part.ledger.get('yard:3')!.dents).toHaveLength(1);
    expect(b.fleet.friends).toHaveLength(0);
    a.part.dispose();
    b.part.dispose();
  });

  test('it goes up when the page of the driver says so, not by itself', () => {
    const { a, b, hears } = two();
    const fire: Wreck = {
      id: 'yard:0',
      mine: false,
      damage: 100,
      dents: [],
      panes: '1111',
      state: 3,
      boom: false,
    };
    const blasts: Blast[] = [];
    const off = driveEvents.onBlast((x) => blasts.push({ ...x }));
    hears.take('p2', fire);
    b.run(RING + 2);
    expect(fireNow.at).toBeDefined();
    expect(blasts).toHaveLength(0);
    hears.take('p2', { ...fire, state: 2, boom: true });
    b.run(0.1);
    expect(blasts).toHaveLength(1);
    expect(blasts[0]!.told).toBe(true);
    // What it does to the others comes from the same page.
    expect(b.part.ledger.get('yard:1')).toBeUndefined();
    // His word is lost: it burns out all the same.
    hears.take('p2', { ...fire, id: 'yard:3' });
    b.run(RING + LONGER + 4);
    expect(b.part.ledger.get('yard:3')!.burnt).toBe(true);
    expect(blasts).toHaveLength(1);
    off();
    a.part.dispose();
    b.part.dispose();
  });
});
