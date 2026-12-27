import { expect, test } from 'vitest';
import type { DriveEffects } from './effects';
import { driveEvents } from './events';
import type { Crash } from './events';
import type { Fleet, Vehicle } from './fleet';
import { Knocks } from './knocks';
import { Motion } from './motion';
import type { Contact, Controls, Surroundings } from './motion';
import { SPECS } from './specs';

// A hit is told once, to those who listen, and with the names that stay.

const GAS: Controls = { gas: 1, brake: 0, steer: 0, hand: false },
  FREE: Controls = { gas: 0, brake: 0, steer: 0, hand: false };
/** Flat ground and a wall across the way at x = 12. */
const wall = (what: string, kind?: Contact['kind']): Surroundings => ({
  wet: 0,
  ground: (_x, _z, _from, out) => {
    out.y = 0;
    out.kind = 'road';
    return true;
  },
  contacts: (v, out) => {
    const nose = v.x + v.spec.half[0];
    if (nose < 12) return 0;
    const o = out[0]!;
    Object.assign(o, { nx: -1, nz: 0, depth: nose - 12, px: 12, pz: v.z });
    o.what = what;
    o.kind = kind;
    return 1;
  },
});
function setup() {
  const motion = new Motion(SPECS.sedan);
  const v = { id: 'real:0', home: 'yard:12', spec: SPECS.sedan, motion };
  const other = {
    id: 'real:1',
    home: 'yard:7',
    motion: new Motion(SPECS.suv),
    spec: SPECS.suv,
    alarm: 0,
  };
  const fleet = { real: [v, other], parked: [] } as unknown as Fleet;
  const effects = { crash: () => undefined } as unknown as DriveEffects;
  const knocks = new Knocks(fleet, effects, new Map(), () => undefined);
  const drive = (env: Surroundings, seconds: number) => {
    // Off the gas after the hit: it bounces, and would come back for a second one.
    let hit = false;
    for (let i = 0; i < seconds * 60; i += 1) {
      motion.step(1 / 60, hit ? FREE : GAS, env);
      hit ||= motion.hits.length > 0;
      knocks.driven(v as unknown as Vehicle, 1 / 60, 1);
    }
  };
  return { motion, drive };
}

test('one hit is one crash, with the place it came from', () => {
  const { drive, motion } = setup();
  const told: Crash[] = [];
  const off = driveEvents.onCrash((c) => told.push({ ...c }));
  drive(wall(''), 6);
  expect(told).toHaveLength(1);
  expect(told[0]).toMatchObject({
    vehicle: 'yard:12',
    driven: true,
    what: 'wall',
    other: undefined,
    nx: -1,
    nz: 0,
    x: 12,
  });
  expect(told[0]!.speed).toBeGreaterThan(3);
  // Back and into it again: a second one, this time another vehicle.
  motion.put({ x: 0, y: 0, z: 0, yaw: 0 });
  drive(wall('real:1'), 6);
  expect(told).toHaveLength(2);
  expect(told[1]).toMatchObject({ what: 'vehicle', other: 'yard:7' });
  motion.put({ x: 0, y: 0, z: 0, yaw: 0 });
  drive(wall('', 'thing'), 6);
  expect(told[2]).toMatchObject({ what: 'thing', other: undefined });
  // Who has stopped listening hears nothing.
  off();
  motion.put({ x: 0, y: 0, z: 0, yaw: 0 });
  drive(wall(''), 6);
  expect(told).toHaveLength(3);
});

test('a blast is heard until one stops listening', () => {
  let n = 0;
  const off = driveEvents.onBlast(() => (n += 1));
  const blast = { x: 0, y: 0, z: 0, radius: 8, vehicle: 'yard:1' };
  driveEvents.blast(blast);
  off();
  driveEvents.blast(blast);
  expect(n).toBe(1);
});
