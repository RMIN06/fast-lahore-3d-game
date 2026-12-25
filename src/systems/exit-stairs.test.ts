import { beforeAll, describe, expect, test } from 'vitest';
import campusJson from '../../data/campus.json';
import { exitRoutes } from '../dev/passage-route';
import { picturesOn, planFloor, railsOf } from '../realism/rooms-plan';
import { shownFloors } from '../realism/rooms-view';
import { loadCampus } from '../world/campus-loader';
import { campusPhysics, interiorLayouts } from '../world/interiors';
import { campusFurniture } from './fixtures';
import { inRect, toLocal, toWorld } from './interior';
import { createPhysicsWorld, initRapier } from './physics';
import type { Rapier } from './physics';
import { FixedStepper, PlayerController } from './player-controller';

const campus = loadCampus(campusJson, { mode: 'site-plan' }).campus;
const layouts = interiorLayouts(campus);
const D = layouts.find((l) => l.buildingId === 'D')!,
  exit = D.exit!,
  r = exit.rect;
const floor = (id: string) => D.floors.find((f) => f.floorId === id)!;

describe('the second staircase of Block D', () => {
  test('climbs from the lower corridor to the floor of the Highway door, not too steep', () => {
    expect([exit.fromFloor, exit.toFloor]).toEqual(['B1', 'G']);
    expect(exit.y0).toBeCloseTo(floor('B1').base);
    expect(exit.y1).toBeCloseTo(floor('G').base);
    const steep = Math.atan2(exit.y1 - exit.y0, r.u1 - r.u0);
    expect((steep * 180) / Math.PI).toBeLessThan(35);
    // The stairs of the hall stay the first of every floor.
    expect(D.ramps.find((x) => x.fromFloor === 'B1')).not.toBe(exit);
    const door = D.doors.find((d) => d.id === 'highway')!.vestibule;
    expect(door.v0).toBeLessThan((r.v0 + r.v1) / 2);
    expect(door.v1).toBeGreaterThan((r.v0 + r.v1) / 2);
  });

  test('no door lies on the steps, and a way of at least 1.5 m leads past the opening', () => {
    for (const id of ['B1', 'G'])
      for (const room of floor(id).rooms) {
        const { u, v } = room.door;
        expect(inRect(r, u, v, 0.1), room.spaceId).toBe(false);
      }
    const way = floor('G').ways![0]!;
    expect(way.v0).toBeCloseTo(r.v0, 1);
    expect(way.v1 - r.v1).toBeGreaterThan(1.5);
  });

  test('the opening has rails, except where people come up', () => {
    const rails = railsOf(D, floor('G')).filter((w) => w.a[0] > 20);
    expect(rails.length).toBe(2);
    expect(rails.some((w) => w.a[0] === r.u1 && w.b[0] === r.u1)).toBe(false);
  });

  test('floor and ceiling are open above each other, and nothing hangs or stands on the steps', () => {
    const below = planFloor(D, floor('B1')).filter((c) => c.ceilingHoles[0]),
      above = planFloor(D, floor('G')).filter((c) => c.floorHoles[0]);
    const lower = below.find((c) => c.kind === 'corridor')!,
      upper = above.find((c) => c.kind === 'corridor')!;
    expect(lower.ceilingHoles).toEqual(upper.floorHoles);
    for (const side of ['v0', 'v1'] as const)
      for (const p of picturesOn('D', 'B1', lower, side))
        expect(p.b).toBeLessThan(r.u0);
    for (const item of campusFurniture(campus, layouts)) {
      if (item.buildingId !== 'D' || !['B1', 'G'].includes(item.floorId ?? ''))
        continue;
      const [u, v] = toLocal(D.frame, [item.position[0], item.position[2]]);
      expect(inRect(r, u, v), `${item.model} ${u} ${v}`).toBe(false);
    }
  });

  test('both floors show from the stairs, from the office beside them and from the road', () => {
    const at = (u: number, v: number, y: number, inside = true) => {
      const [x, z] = toWorld(D.frame, u, v);
      return [...shownFloors(D, { x, y, z }, inside).keys()];
    };
    const mid = (r.v0 + r.v1) / 2;
    expect(at(r.u0 - 2, mid, exit.y0 + 1.6)).toContain('G');
    expect(at(r.u1 + 0.6, mid, exit.y1 + 1.6)).toContain('B1');
    expect(at(28.3, -5, exit.y1 + 1.6)).toContain('B1');
    expect(at(D.interior.u1 + 4, mid, 1.6, false)).toContain('B1');
    expect(at(-4.6, -30, 1.6, false)).not.toContain('B1');
  });
});

describe('walking the second staircase', () => {
  let R: Rapier;
  beforeAll(async () => {
    R = await initRapier();
  });
  const physics = campusPhysics(campus);

  function walk(
    points: [number, number, number][],
    frames: number,
    sprint: boolean,
  ) {
    const world = createPhysicsWorld(R, physics.colliders, {
      groundCenter: [0, 60],
      groundHalfSize: 250,
      groundHoles: physics.groundHoles,
    });
    const [x0, y0, z0] = points[0]!;
    const player = new PlayerController(R, world, [x0, y0 + 0.05, z0]),
      stepper = new FixedStepper();
    let next = 1,
      time = 0,
      lowest = Infinity;
    while (next < points.length && time < 40) {
      const [x, y, z] = player.feet(),
        [tx, , tz] = points[next]!;
      lowest = Math.min(lowest, y);
      if (Math.hypot(tx - x, tz - z) < 0.35) {
        next += 1;
        continue;
      }
      const yaw = Math.atan2(x - tx, z - tz);
      time += 1 / frames;
      for (let n = stepper.advance(1 / frames); n > 0; n -= 1)
        player.step(1 / 60, { forward: 1, right: 0, sprint, jump: false, yaw });
    }
    const feet = player.feet();
    world.free();
    return { feet, lowest, reached: next, all: points.length };
  }

  for (const frames of [20, 60])
    test(
      `up and down at ${frames} pictures a second, in the middle and along the walls`,
      { timeout: 120_000 },
      () => {
        for (const aside of [0, 0.75, -0.75])
          for (const sprint of [false, true])
            for (const { id, points } of exitRoutes(layouts, aside))
              for (const way of [points, [...points].reverse()]) {
                const w = walk(way, frames, sprint),
                  what = `${id} ${aside} ${sprint} ${way === points}`;
                expect(w.reached, what).toBe(w.all);
                expect(w.feet[1], what).toBeCloseTo(way.at(-1)![1], 0);
                expect(w.lowest, what).toBeGreaterThan(exit.y0 - 0.05);
              }
      },
    );

  test('nobody falls over the rails into the opening', () => {
    const mid = (r.v0 + r.v1) / 2;
    const on = (u: number, v: number): [number, number, number] => {
      const [x, z] = toWorld(D.frame, u, v);
      return [x, exit.y1, z];
    };
    for (const [from, to] of [
      [on(r.u0 - 3, mid), on(r.u0 + 1.5, mid)],
      [on(r.u0 + 1.5, r.v1 + 1), on(r.u0 + 1.5, mid)],
    ] as const)
      expect(walk([from, to], 20, true).lowest).toBeGreaterThan(exit.y1 - 0.05);
  });
});
