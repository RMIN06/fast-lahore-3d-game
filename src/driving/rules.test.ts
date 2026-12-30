import { describe, expect, test } from 'vitest';
import { INPUT_MAP } from '../systems/input-map';
import { Crowd, pushOut, safeSpeed } from './dodge';
import type { Mover, Walker } from './dodge';
import { exitPlace, exitPlaces, wayOut } from './exit';
import { Motion } from './motion';
import type { Contact, Controls, GroundAt, Surroundings } from './motion';
import { SPECS } from './specs';

const KINDS = ['hatch', 'sedan', 'van', 'suv', 'bike'] as const;

/** A flat world with a step, a ramp or a wall where a test wants one. */
function plain(
  height: (x: number, z: number) => number = () => 0,
  contacts: Surroundings['contacts'] = () => 0,
): Surroundings {
  return {
    wet: 0,
    ground(x: number, z: number, _from: number, out: GroundAt) {
      out.y = height(x, z);
      out.kind = 'road';
      return true;
    },
    contacts,
  };
}
const no: Controls = { gas: 0, brake: 0, steer: 0, hand: false };
const drive = (
  m: Motion,
  c: Partial<Controls>,
  seconds: number,
  env: Surroundings,
) => {
  for (let i = 0; i < seconds * 60; i += 1)
    m.step(1 / 60, { ...no, ...c }, env);
};
const at = (kind: (typeof KINDS)[number], env: Surroundings) => {
  const m = new Motion(SPECS[kind]);
  m.put({ x: 0, y: 0, z: 0, yaw: 0 }, env);
  return m;
};

describe('driving', () => {
  test.each(KINDS)(
    '%s: gas drives on along the nose, up to its top speed',
    (kind) => {
      const env = plain(),
        m = at(kind, env);
      drive(m, { gas: 1 }, 25, env);
      expect(m.x).toBeGreaterThan(50);
      expect(Math.abs(m.z)).toBeLessThan(0.5);
      expect(m.speed).toBeGreaterThan(SPECS[kind].top * 0.8);
      expect(m.speed).toBeLessThan(SPECS[kind].top * 1.05);
    },
  );
  test.each(KINDS)('%s: S brakes first and then goes back', (kind) => {
    const env = plain(),
      m = at(kind, env);
    drive(m, { gas: 1 }, 4, env);
    const v = m.speed,
      x = m.x;
    let t = 0;
    while (m.ahead > 0.1 && t < 10) {
      m.step(1 / 60, { ...no, brake: 1 }, env);
      t += 1 / 60;
    }
    expect(t).toBeLessThan(v / 4);
    expect(m.x).toBeGreaterThan(x);
    drive(m, { brake: 1 }, 2, env);
    expect(m.ahead).toBeLessThan(-0.5);
  });
  test.each(KINDS)('%s: A turns to the left, D to the right', (kind) => {
    for (const steer of [1, -1]) {
      const env = plain(),
        m = at(kind, env);
      drive(m, { gas: 0.5, steer }, 1.6, env);
      // The nose looks to +x; its left is −z.
      expect(Math.sign(-m.z)).toBe(steer);
      expect(Math.sign(m.yaw)).toBe(steer);
    }
  });
  test('a motorbike leans into the corner, a car out of it', () => {
    const env = plain(),
      bike = at('bike', env),
      car = at('sedan', env);
    for (const m of [bike, car]) {
      drive(m, { gas: 1 }, 2, env);
      drive(m, { gas: 0.6, steer: 1 }, 0.8, env);
    }
    expect(bike.lean).toBeLessThan(-0.1);
    expect(car.lean).toBeGreaterThan(0.01);
    expect(Math.abs(bike.lean)).toBeLessThan(0.45);
  });
  test('a motorbike goes softly from side to side and never snaps', () => {
    const env = plain(),
      m = at('bike', env);
    drive(m, { gas: 1 }, 2.5, env);
    let before = m.lean,
      fast = 0,
      jump = 0,
      speed = 0,
      most = 0;
    for (let i = 0; i < 360; i += 1) {
      m.step(
        1 / 60,
        { ...no, gas: 0.7, steer: Math.floor(i / 60) % 2 ? 1 : -1 },
        env,
      );
      const now = (m.lean - before) * 60;
      fast = Math.max(fast, Math.abs(now));
      jump = Math.max(jump, Math.abs(now - speed));
      most = Math.max(most, Math.abs(m.lean));
      speed = now;
      before = m.lean;
    }
    // At most 60 degrees in a second, and no jerk at the turn.
    expect(fast).toBeLessThan(1.05);
    expect(jump).toBeLessThan(0.35);
    expect(most).toBeLessThan(0.45);
    // It still leans enough to be seen.
    expect(most).toBeGreaterThan(0.2);
    drive(m, { gas: 0.4 }, 1.5, env);
    expect(Math.abs(m.lean)).toBeLessThan(0.03);
  });
  test('the handbrake makes the back slide', () => {
    const env = plain(),
      m = at('hatch', env);
    drive(m, { gas: 1 }, 3, env);
    let most = 0;
    for (let i = 0; i < 60; i += 1) {
      m.step(1 / 60, { ...no, steer: 1, hand: true }, env);
      most = Math.max(most, m.slide);
    }
    expect(most).toBeGreaterThan(0.3);
  });
  test('a small step is driven over, stairs and terraces are not', () => {
    for (const [high, passes] of [
      [0.12, true],
      [0.6, false],
    ] as const) {
      const env = plain((x) => (x > 6 ? high : 0)),
        m = at('sedan', env);
      drive(m, { gas: 0.6 }, 4, env);
      expect(m.x > 7).toBe(passes);
      if (passes) expect(m.y).toBeCloseTo(high, 1);
      else expect(m.y).toBeLessThan(0.1);
    }
  });
  test('it goes up a ramp and lies along it', () => {
    const env = plain((x) => Math.max(0, Math.min(3, (x - 4) * 0.15))),
      m = at('van', env);
    while (m.x < 12) m.step(1 / 60, { ...no, gas: 1 }, env);
    expect(m.y).toBeGreaterThan(0.9);
    expect(m.slope).toBeCloseTo(Math.atan(0.15), 1);
  });
  test('a wall stops it, and it never gets through at any speed', () => {
    for (const kind of KINDS) {
      const half = SPECS[kind].half[0];
      const wall: Contact = {
        nx: -1,
        nz: 0,
        depth: 0,
        px: 30,
        pz: 0,
        what: '',
      };
      const env = plain(
        () => 0,
        (m, out) => {
          wall.depth = m.x + half - 30;
          wall.pz = m.z;
          if (wall.depth <= 0) return 0;
          Object.assign(out[0]!, wall);
          return 1;
        },
      );
      const m = at(kind, env);
      drive(m, { gas: 1 }, 6, env);
      expect(m.x + half).toBeLessThan(30.25);
      expect(m.hits.length).toBeGreaterThan(0);
    }
  });
});

describe('getting out', () => {
  const world = (blocked: (x: number, z: number) => boolean) => ({
    floor: () => 0,
    free: (x: number, _y: number, z: number) => !blocked(x, z),
    open: () => true,
  });
  test('on the side of the door when it is free, on the other one when a wall is there', () => {
    const spec = SPECS.sedan,
      here = { x: 0, y: 0, z: 0, yaw: 0 };
    expect(
      Math.sign(
        exitPlace(
          spec,
          here,
          world(() => false),
        )!.z,
      ),
    ).toBe(Math.sign(spec.door[1]));
    const other = exitPlace(
      spec,
      here,
      world((_, z) => z > 0.6),
    )!;
    expect(other.z).toBeLessThan(0.6);
    expect(
      exitPlace(
        spec,
        here,
        world(() => true),
      ),
    ).toBeUndefined();
  });
  test('never a place on the far side of a wall', () => {
    const spec = SPECS.hatch;
    const found = exitPlace(
      spec,
      { x: 0, y: 0, z: 0, yaw: 0 },
      {
        floor: () => 0,
        free: () => true,
        open: (_from, to) => to.z < 0,
      },
    );
    expect(found!.z).toBeLessThan(0);
  });
  test('shut in on all sides, one stands where the vehicle came from', () => {
    const spec = SPECS.sedan,
      here = { x: 20, y: 0, z: 0, yaw: 0 };
    const past = [18, 10, 2].map((x) => ({ x, y: 0, z: 0, yaw: 0 }));
    const narrow = world((x) => x > 13);
    expect(exitPlace(spec, here, narrow)).toBeUndefined();
    const out = wayOut(spec, here, past, narrow)!;
    expect(out.x).toBeLessThan(13);
    expect(out.x).toBeGreaterThan(5);
    // Never into the vehicle itself.
    expect(
      pushOut({ x: here.x, z: here.z, yaw: 0, spec }, out.x, out.z, 0.3),
    ).toBeUndefined();
    expect(wayOut(spec, here, [], narrow)).toBeUndefined();
  });
  test('all places lie outside the vehicle', () => {
    for (const kind of KINDS)
      for (const [x, z] of exitPlaces(SPECS[kind]))
        expect(
          pushOut({ x: 0, z: 0, yaw: 0, spec: SPECS[kind] }, x, z, 0.1),
        ).toBeUndefined();
  });
});

describe('people', () => {
  const car = (over: Partial<Mover>): Mover => ({
    spec: SPECS.hatch,
    x: 0,
    y: 0,
    z: 0,
    yaw: 0,
    vx: 0,
    vz: 0,
    ...over,
  });
  const body = 0.22;
  const inside = (c: Mover, x: number, z: number) =>
    pushOut(c, x, z, body - 0.05) !== undefined;

  test('nobody is ever touched: they jump, whatever the speed', () => {
    for (const kind of KINDS)
      for (const v of [2, 5, 9, 14, SPECS[kind].top])
        for (const z of [-0.8, -0.3, 0, 0.2, 0.7]) {
          const crowd = new Crowd();
          const one: Walker = { id: 'a', at: [20, 0, z], stays: false };
          let shouts = 0;
          crowd.onShout = () => (shouts += 1);
          const c = car({ spec: SPECS[kind], vx: v });
          for (let t = 0; t < 40 / v; t += 1 / 60) {
            c.x += v / 60;
            crowd.update(1 / 60, [one], c, [c]);
            const a = crowd.of('a');
            expect(inside(c, 20 + (a?.x ?? 0), z + (a?.z ?? 0))).toBe(false);
          }
          if (Math.abs(z) < SPECS[kind].half[1])
            expect(shouts).toBeGreaterThan(0);
          c.vx = 0;
          for (let i = 0; i < 600; i += 1) crowd.update(1 / 60, [one], c, [c]);
          // Back on their way afterwards.
          expect(crowd.of('a')).toBeUndefined();
        }
  });
  test('who prays or sits stays, and the vehicle may only be so fast that it stops', () => {
    const crowd = new Crowd();
    const c = car({ vx: 12 });
    crowd.update(1 / 60, [{ id: 'p', at: [6, 0, 0], stays: true }], c, [c]);
    expect(crowd.of('p')).toBeUndefined();
    let x = 0,
      v = 14;
    for (let i = 0; i < 600; i += 1) {
      const cap = safeSpeed(car({ x, vx: v }), [
        { x: 20, y: 0, z: 0.3, r: 1.3 },
      ]);
      v = Math.min(v, Math.max(cap, v - 16 / 60));
      x += v / 60;
    }
    expect(x + SPECS.hatch.half[0]).toBeLessThan(20 - 1.3);
  });
});

test('driving has its own keys, one action each', () => {
  const keys = INPUT_MAP.drive;
  const of = (a: string) =>
    Object.entries(keys)
      .filter(([, v]) => v === a)
      .map(([k]) => k);
  expect(of('handbrake')).toEqual(['Space']);
  expect(of('horn')).toEqual(['KeyH']);
  expect(of('headlights')).toEqual(['KeyF']);
  expect(of('reset')).toEqual(['KeyR']);
  expect(of('interact')).toContain('KeyE');
  expect(of('toggleCamera')).toContain('KeyC');
});
