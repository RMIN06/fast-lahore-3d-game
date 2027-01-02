import { beforeAll, describe, expect, test } from 'vitest';
import campusJson from '../../data/campus.json';
import { planFloor, railsOf } from '../realism/rooms-plan';
import { loadCampus } from '../world/campus-loader';
import { campusPhysics, interiorLayouts } from '../world/interiors';
import { cornersOf, inRect, outlineOf, toLocal, toWorld } from './interior';
import { createPhysicsWorld, initRapier } from './physics';
import type { Rapier } from './physics';
import { FixedStepper, PlayerController } from './player-controller';

const campus = loadCampus(campusJson, { mode: 'site-plan' }).campus;
const D = interiorLayouts(campus).find((l) => l.buildingId === 'D')!;
/** The stair of the first floor has a square one of its own. */
const eights = D.voids.filter((o) => o.rect.corner);
const baseOf = (id: string) => D.floors.find((f) => f.floorId === id)!.base;

describe('the eight-sided openings of Block D', () => {
  test('eight sides, a gallery all round, one above the other on both floors', () => {
    expect(eights.map((o) => o.floorId)).toEqual(['1', '2', '2']);
    expect(eights[0]!.rect).toEqual(eights[2]!.rect);
    for (const { rect: r } of eights) {
      expect(outlineOf(r)).toHaveLength(8);
      for (const side of ['v0', 'v1'] as const)
        expect(Math.abs(r[side] - D.interior[side])).toBeGreaterThan(1);
      // The slanting sides are as long as the shorter straight ones.
      const straight = Math.min(r.u1 - r.u0, r.v1 - r.v0) - 2 * r.corner!;
      expect(r.corner! * Math.SQRT2).toBeCloseTo(straight, 1);
    }
  });

  test('a rail on every side, floor in every corner and none in the middle', () => {
    for (const { floorId, rect: r } of eights) {
      const line = outlineOf(r),
        floor = D.floors.find((f) => f.floorId === floorId)!,
        rails = railsOf(D, floor);
      line.forEach((a, i) => {
        const b = line[(i + 1) % 8]!;
        expect(
          rails.some(
            (w) =>
              Math.hypot(w.a[0] - a[0], w.a[1] - a[1]) < 0.01 &&
              Math.hypot(w.b[0] - b[0], w.b[1] - b[1]) < 0.01,
          ),
        ).toBe(true);
      });
      const slabs = D.slabs.filter((s) => s.top === floor.base),
        solid = (u: number, v: number) =>
          slabs.some((s) => inRect(s.rect, u, v, 0.001));
      for (const [p, q, s] of cornersOf(r))
        // A quarter of a metre before the rail one still stands on floor.
        for (const t of [0.1, 0.5, 0.9]) {
          const u = q![0] + (s![0] - q![0]) * t,
            v = q![1] + (s![1] - q![1]) * t,
            d = Math.hypot(p![0] - u, p![1] - v);
          expect(
            solid(
              u + ((p![0] - u) / d) * Math.min(0.25, d),
              v + ((p![1] - v) / d) * Math.min(0.25, d),
            ),
          ).toBe(true);
        }
      expect(solid((r.u0 + r.u1) / 2, (r.v0 + r.v1) / 2)).toBe(false);
      const hall = planFloor(D, floor).find((c) => c.kind === 'hall')!;
      expect(hall.floorHoles.some((h) => h.corner === r.corner)).toBe(true);
    }
  });
});

describe('at the rail', () => {
  let R: Rapier;
  beforeAll(async () => {
    R = await initRapier();
  });

  test('nobody gets through or over it, running or jumping, at 20 and 60 pictures a second', () => {
    const physics = campusPhysics(campus);
    const bad: string[] = [];
    for (const { floorId, rect: r } of eights) {
      const y = baseOf(floorId),
        line = outlineOf(r),
        cu = (r.u0 + r.u1) / 2,
        cv = (r.v0 + r.v1) / 2;
      line.forEach((a, i) => {
        const b = line[(i + 1) % 8]!,
          m = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2] as const,
          L = Math.hypot(b[0] - a[0], b[1] - a[1]),
          n = [(b[1] - a[1]) / L, -(b[0] - a[0]) / L] as const;
        for (const frames of [20, 60])
          for (const jump of [false, true]) {
            const [x, z] = toWorld(
                D.frame,
                m[0] + n[0] * 0.8,
                m[1] + n[1] * 0.8,
              ),
              [tx, tz] = toWorld(D.frame, cu, cv);
            const world = createPhysicsWorld(R, physics.colliders, {
              groundCenter: [0, 60],
              groundHalfSize: 250,
              groundHoles: physics.groundHoles,
            });
            const player = new PlayerController(R, world, [x, y + 0.05, z]),
              stepper = new FixedStepper();
            for (let t = 0; t < 1.6; t += 1 / frames)
              for (let k = stepper.advance(1 / frames); k > 0; k -= 1)
                player.step(1 / 60, {
                  forward: 1,
                  right: 0,
                  sprint: true,
                  jump: jump && t > 0.1,
                  yaw: Math.atan2(x - tx, z - tz),
                });
            const [fx, fy, fz] = player.feet(),
              [u, v] = toLocal(D.frame, [fx, fz]),
              past = (u - m[0]) * n[0] + (v - m[1]) * n[1];
            if (fy < y - 0.05 || past < 0)
              bad.push(`${floorId} side ${i} ${frames} ${jump} ${past} ${fy}`);
            world.free();
          }
      });
    }
    expect(bad).toEqual([]);
  }, 120_000);
});
