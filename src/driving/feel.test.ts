import { describe, expect, test } from 'vitest';
import { Matrix4, Vector4 } from 'three';
import { bendOf, beepEvery, HEARS, wayBack } from './backing';
import { bentOf, brokenLamps, Condition } from './damage';
import { pickStreet } from './dash';
import { Motion, tyre } from './motion';
import type { Controls, SurfaceKind, Surroundings } from './motion';
import { tyreSound } from './sound';
import { SPECS } from './specs';
import { Sway } from './sway';

// How it feels to drive: tyres that let go softly, weight, bumps, the eyes.

const CARS = ['hatch', 'sedan', 'van', 'suv'] as const;
const no: Controls = { gas: 0, brake: 0, steer: 0, hand: false };
function flat(
  kind: SurfaceKind = 'road',
  height: (x: number, z: number) => number = () => 0,
): Surroundings {
  return {
    wet: 0,
    ground(x, z, _from, out) {
      out.y = height(x, z);
      out.kind = kind;
      return true;
    },
    contacts: () => 0,
  };
}
function rolling(kind: keyof typeof SPECS, v: number, env = flat()) {
  const m = new Motion(SPECS[kind]);
  m.put({ x: 0, y: 0, z: 0, yaw: 0 }, env);
  m.vx = m.ahead = v;
  return m;
}
const drive = (
  m: Motion,
  c: Partial<Controls>,
  seconds: number,
  env = flat(),
  each: () => void = () => undefined,
) => {
  for (let i = 0; i < Math.round(seconds * 60); i += 1) {
    m.step(1 / 60, { ...no, ...c }, env);
    each();
  }
};

describe('tyres', () => {
  test('hold best at a small slip and never let go at once', () => {
    expect(tyre(1)).toBeCloseTo(1);
    expect(tyre(-1)).toBeCloseTo(-1);
    let last = 0;
    for (let x = 0; x < 6; x += 0.05) {
      const now = tyre(x);
      expect(Math.abs(now - last)).toBeLessThan(0.11);
      last = now;
    }
    expect(last).toBeGreaterThan(0.75);
  });

  test.each(CARS)(
    '%s: a key held at speed takes the curve and does not spin it round',
    (kind) => {
      for (const v of [8, 13, SPECS[kind].top]) {
        const m = rolling(kind, v);
        let worst = 0;
        drive(m, { gas: 1, steer: 1 }, 2.5, flat(), () => {
          worst = Math.max(worst, Math.abs(Math.atan2(m.side, m.ahead)));
        });
        expect(m.yaw).toBeGreaterThan(0.4);
        expect(worst).toBeLessThan(0.3);
        // And it goes straight on when the key is let go.
        drive(m, { gas: 1 }, 1, flat());
        expect(Math.abs(m.spin)).toBeLessThan(0.05);
        expect(Math.abs(m.side)).toBeLessThan(0.2);
      }
    },
  );

  test.each(CARS)('%s: the handbrake turns it round', (kind) => {
    const m = rolling(kind, 13);
    drive(m, { steer: 1 }, 0.3);
    drive(m, { steer: 1, hand: true }, 1.1);
    drive(m, {}, 1.2);
    expect(m.yaw).toBeGreaterThan(1.3);
    // Without the handbrake the same key turns it far less.
    const calm = rolling(kind, 13);
    drive(calm, { steer: 1 }, 1.4);
    expect(calm.yaw).toBeLessThan(m.yaw * 0.75);
  });

  test('a full brake holds the wheels in the end: it steers less, a short one does not', () => {
    const long = rolling('sedan', 18);
    drive(long, { brake: 1 }, 0.9);
    expect(long.locked).toBeGreaterThan(0.8);
    expect(tyreSound(long).roar).toBeGreaterThan(0.6);
    const short = rolling('sedan', 18);
    drive(short, { brake: 1 }, 0.15);
    expect(short.locked).toBeLessThan(0.15);
    drive(short, {}, 0.3);
    expect(short.locked).toBe(0);
  });

  test('on a lawn it slides on where a road holds it', () => {
    const road = rolling('sedan', 12),
      lawn = rolling('sedan', 12, flat('grass'));
    drive(road, { steer: 1, gas: 0.5 }, 1.5);
    drive(lawn, { steer: 1, gas: 0.5 }, 1.5, flat('grass'));
    expect(lawn.yaw).toBeLessThan(road.yaw * 0.8);
  });

  test('nothing blows up: any keys, any time step, never faster than before', () => {
    let seed = 7;
    const r = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    for (const kind of [...CARS, 'bike'] as const)
      for (const dt of [1 / 144, 1 / 60, 1 / 30]) {
        const m = rolling(kind, 10);
        for (let i = 0; i < 1200; i += 1) {
          if (i % 20 === 0) {
            keys.gas = r() > 0.4 ? 1 : 0;
            keys.brake = r() > 0.7 ? 1 : 0;
            keys.steer = Math.round(r() * 2 - 1);
            keys.hand = r() > 0.75;
          }
          m.step(dt, keys, flat());
          expect(m.speed).toBeLessThan(SPECS[kind].top * 1.06);
          expect(Math.abs(m.spin)).toBeLessThan(3.3);
          expect(Math.abs(m.nod)).toBeLessThan(0.2);
        }
      }
  });
  const keys: Controls = { ...no };

  test('a bent car pulls to one side, and only a little', () => {
    const m = rolling('sedan', 14);
    m.bent = 0.006;
    drive(m, { gas: 0.6 }, 2);
    expect(m.z).toBeLessThan(-0.1);
    expect(m.z).toBeGreaterThan(-3);
  });
});

describe('weight and bumps', () => {
  test('it dives when it brakes, and swings back when it stands', () => {
    const m = rolling('suv', 12);
    drive(m, { brake: 1 }, 0.5);
    expect(m.nod).toBeLessThan(-0.04);
    drive(m, { hand: true }, 1.2);
    let up = -1;
    drive(m, { hand: true }, 1.5, flat(), () => (up = Math.max(up, m.nod)));
    expect(Math.abs(m.nod)).toBeLessThan(0.02);
  });

  test('a kerb is felt twice, once for each axle, and by one side alone', () => {
    const env = flat('road', (x) => (x > 4 ? 0.1 : 0));
    const m = rolling('sedan', 8, env);
    let knocks = 0;
    drive(m, { gas: 0.4 }, 1, env, () => {
      if (m.jolt > 0.4) knocks += 1;
      m.jolt = 0;
    });
    expect(knocks).toBe(2);
    expect(m.y).toBeCloseTo(0.1, 1);
    const half = flat('road', (_, z) => (z > 0.3 ? 0.1 : 0));
    const one = rolling('sedan', 8, half);
    drive(one, { gas: 0.4 }, 1, half);
    expect(one.bank).toBeLessThan(-0.03);
    for (const d of one.drop) expect(Math.abs(d)).toBeLessThan(0.08);
  });

  test('it stands still on its springs', () => {
    const m = rolling('sedan', 0, flat('grass'));
    drive(m, {}, 2, flat('grass'));
    expect(m.heave).toBeCloseTo(0, 5);
    expect(m.lean).toBeCloseTo(0, 5);
    expect(m.jolt).toBe(0);
  });
});

describe('the eyes', () => {
  const m = { yaw: 0, spin: 0, ahead: 12, heave: 0, reversing: false };
  test('look into the curve a moment after it begins, and forward again', () => {
    const s = new Sway();
    s.begin(m);
    const turn = { ...m, spin: 0.6 };
    let first = 0;
    for (let i = 0; i < 90; i += 1) {
      turn.yaw += 0.6 / 60;
      s.step(turn, 1 / 60);
      if (i === 6) first = s.into;
    }
    expect(first).toBeLessThan(0.02);
    expect(s.into).toBeGreaterThan(0.07);
    turn.spin = 0;
    for (let i = 0; i < 180; i += 1) s.step(turn, 1 / 60);
    expect(Math.abs(s.into)).toBeLessThan(0.01);
  });
  test('look back only when it really goes backwards', () => {
    const s = new Sway();
    s.begin(m);
    const back = { ...m, ahead: -1.5, reversing: true };
    for (let i = 0; i < 18; i += 1) s.step(back, 1 / 60);
    expect(s.back).toBeLessThan(0.01);
    for (let i = 0; i < 90; i += 1) s.step(back, 1 / 60);
    expect(s.back).toBeGreaterThan(0.95);
    for (let i = 0; i < 60; i += 1) s.step(m, 1 / 60);
    expect(s.back).toBeLessThan(0.02);
  });
  test('a bump is over soon, and is none for who wants no shaking', () => {
    const s = new Sway();
    s.begin(m);
    s.kick(1);
    let most = 0;
    for (let i = 0; i < 90; i += 1) {
      s.step(m, 1 / 60);
      most = Math.max(most, s.bob);
    }
    expect(most).toBeGreaterThan(0.01);
    expect(Math.abs(s.bob)).toBeLessThan(0.002);
    s.kick(1);
    s.step(m, 1 / 60, true);
    expect(s.bob).toBe(0);
  });
});

describe('going backwards', () => {
  test.each(CARS)('%s: the lines lie where it really goes', (kind) => {
    const { rear } = SPECS[kind];
    for (const steer of [0, 1, -1]) {
      const m = new Motion(SPECS[kind]);
      const env = flat();
      m.put({ x: 0, y: 0, z: 0, yaw: 0 }, env);
      const back = { ...no, brake: 0.3, steer };
      drive(m, back, 1, env);
      const [x0, z0, yaw] = [m.x, m.z, m.yaw];
      const bend = bendOf(SPECS[kind], m.steer);
      let way = 0;
      while (way < 2.5) {
        const x = m.worldX(rear, 0),
          z = m.worldZ(rear, 0);
        m.step(1 / 60, back, env);
        way += Math.hypot(m.worldX(rear, 0) - x, m.worldZ(rear, 0) - z);
      }
      // Where the back axle is now, in the frame it had.
      const dx = m.worldX(rear, 0) - x0,
        dz = m.worldZ(rear, 0) - z0;
      const [x, z] = wayBack(SPECS[kind], bend, way, 0);
      expect(
        Math.abs(dx * Math.cos(yaw) - dz * Math.sin(yaw) - x),
      ).toBeLessThan(0.15);
      expect(
        Math.abs(dx * Math.sin(yaw) + dz * Math.cos(yaw) - z),
      ).toBeLessThan(0.2);
    }
  });
  test('it beeps faster the nearer it gets, and not in the open', () => {
    expect(beepEvery(HEARS)).toBeUndefined();
    expect(beepEvery(2)!).toBeGreaterThan(beepEvery(1)!);
    expect(beepEvery(0.1)!).toBeLessThan(0.15);
  });
});

describe('damage one believes', () => {
  test('a lamp breaks only where it was hit', () => {
    const lamps = (x: number, z: number) => {
      const c = new Condition('a', SPECS.sedan);
      c.hit(9, 1, x, z);
      return brokenLamps(c);
    };
    const [hx, hz] = SPECS.sedan.half;
    expect(lamps(-hx, 0.5)).toBe('none');
    expect(lamps(0, hz)).toBe('none');
    expect(lamps(hx, 0)).toBe('none');
    expect(lamps(hx, hz * 0.7)).toBe('right');
    expect(lamps(hx, -hz * 0.7)).toBe('left');
  });
  test('only a battered front pulls to a side', () => {
    const c = new Condition('a', SPECS.sedan);
    c.hit(6, 1, 2.2, 0.7);
    expect(bentOf(c)).toBe(0);
    c.hit(13, 1, 2.2, 0.7);
    expect(bentOf(c)).toBeLessThan(0);
    expect(bentOf(c)).toBeGreaterThan(-0.01);
  });
});

test('the two strongest lamps of the street shine into the car', () => {
  const out = [new Vector4(), new Vector4()] as [Vector4, Vector4];
  const lamps = [
    new Vector4(10, 4, 0, 1),
    new Vector4(3, 4, 2, 1),
    new Vector4(5, 4, 0, 1),
    new Vector4(1, 0.2, 0, 9),
    new Vector4(0, 0, 0, 0),
  ];
  pickStreet(lamps, new Matrix4(), out);
  expect(out[0].x).toBe(3);
  expect(out[1].x).toBe(5);
  pickStreet([], new Matrix4(), out);
  expect(out[0].w + out[1].w).toBe(0);
});
