import { beforeAll, describe, expect, test } from 'vitest';
import campusJson from '../../data/campus.json';
import { loadCampus } from '../world/campus-loader';
import { interiorLayouts } from '../world/interiors';
import { staticColliders } from './campus-geometry';
import { curveAt, curveHeight, onCurve } from './curved-stair';
import { campusPhysicsInput, onStairs, toLocal, toWorld } from './interior';
import { createPhysicsWorld, initRapier } from './physics';
import type { Rapier } from './physics';
import { PlayerController } from './player-controller';
import { onFacade, onTerrace } from './terrace';

// The new ways of block F: the curved stair of the hall and the two terraces upstairs.
const { campus } = loadCampus(campusJson, { mode: 'site-plan' });
const F = interiorLayouts(campus).find((l) => l.buildingId === 'F')!;
const input = campusPhysicsInput(campus, [F], staticColliders);
let R: Rapier;
beforeAll(async () => {
  R = await initRapier();
});

type Spot = [number, number];
/** Walks a real player along local points; returns the feet after every step and at the end. */
function walk(
  from: Spot,
  y: number,
  way: readonly Spot[],
  rate: number,
  more: { sprint?: boolean; jump?: boolean; seconds?: number } = {},
) {
  const start = toWorld(F.frame, ...from);
  const world = createPhysicsWorld(R, input.colliders, {
    groundCenter: start,
    groundHalfSize: 400,
    groundHoles: input.groundHoles,
  });
  const player = new PlayerController(R, world, [start[0], y + 0.05, start[1]]);
  const dt = 1 / rate,
    path: [number, number, number][] = [];
  let next = 0;
  const { seconds = 30 } = more;
  for (let t = 0; t < seconds && next < way.length; t += dt) {
    const [x, py, z] = player.feet(),
      [u, v] = toLocal(F.frame, [x, z]),
      [gu, gv] = way[next]!;
    path.push([u, v, py]);
    if (Math.hypot(gu - u, gv - v) < 0.3) next += 1;
    const [tx, tz] = toWorld(F.frame, gu, gv);
    player.step(dt, {
      forward: 1,
      right: 0,
      sprint: Boolean(more.sprint),
      jump: Boolean(more.jump) && t > 0.3,
      yaw: Math.atan2(x - tx, z - tz),
    });
  }
  world.free();
  return { path, reached: next === way.length, end: path.at(-1)! };
}

const base = (id: string) => F.floors.find((f) => f.floorId === id)!.base;

describe('curved stair', () => {
  const line = () => {
    const c = F.curve!;
    const steps = Array.from({ length: 14 }, (_, i): Spot =>
      curveAt(c, (c.length * i) / 13, 0),
    );
    const [u, v] = curveAt(c, 0, 0),
      [u2, v2] = curveAt(c, 0.3, 0);
    const before: Spot = [u + (u - u2) * 5, v + (v - v2) * 5],
      after: Spot = [steps.at(-1)![0] - 1, steps.at(-1)![1]];
    return { before, after, way: [...steps, after] as Spot[] };
  };

  test('leads from the hall floor to the gallery', () => {
    const c = F.curve!;
    expect([c.y0, c.y1]).toEqual([base('G'), base('1')]);
    const [hole] = F.voids.filter((o) => o.floorId === '1');
    expect(c.rect.u0).toBeCloseTo(hole!.rect.u0, 2);
    expect(c.rect.u1).toBeLessThan(hole!.rect.u1 - 1);
    expect(c.rect.v1).toBeLessThan(hole!.rect.v1);
    // Easy to climb: no steeper than the other stairs of the game.
    expect((c.y1 - c.y0) / c.length).toBeLessThan(
      Math.tan((32 * Math.PI) / 180),
    );
    const [u, v] = curveAt(c, 2, 0.3);
    expect(onCurve(c, u, v, curveHeight(c, 2))).toBe(true);
    expect(onStairs(F, u, v, curveHeight(c, 2))).toBe(true);
    expect(onStairs(F, u, v, base('G') + 5)).toBe(false);
  });

  for (const rate of [20, 60])
    for (const sprint of [false, true])
      test(`up and down at ${rate} pictures a second${sprint ? ', running' : ''}`, () => {
        const { before, after, way } = line();
        const up = walk(before, base('G'), way, rate, { sprint });
        expect(up.reached).toBe(true);
        expect(up.end[2]).toBeCloseTo(base('1'), 1);
        const down = walk(
          after,
          base('1'),
          [...way].reverse().slice(1).concat([before]),
          rate,
          { sprint },
        );
        expect(down.reached).toBe(true);
        expect(down.end[2]).toBeCloseTo(base('G'), 1);
      });

  test('nobody gets over or through its rails, or under its low part', () => {
    const c = F.curve!,
      bad: string[] = [];
    for (const s of [0.6, 1.5, 2.5, 3.5, 4.5, 5.6])
      for (const side of [-1, 1])
        for (const jump of [false, true]) {
          const { path } = walk(
            curveAt(c, s, 0),
            curveHeight(c, s) + 0.1,
            [curveAt(c, s, side * 2.1)],
            20,
            { jump, seconds: 1.5 },
          );
          for (const [u, v, y] of path)
            if (y < curveHeight(c, 0) - 0.1) bad.push(`fell at ${s} ${side}`);
            else if (
              s > 1 &&
              !onCurve(
                { ...c, spec: { ...c.spec, width: 1.7 } },
                u,
                v,
                curveHeight(c, s),
              ) &&
              y < curveHeight(c, s) - 0.6
            )
              bad.push(`left at ${s} ${side} ${jump}`);
        }
    for (const s of [1.5, 2.5, 3.5]) {
      const { end } = walk(
        curveAt(c, s, -1.6),
        base('G'),
        [curveAt(c, s, 0)],
        20,
        { seconds: 2 },
      );
      const [u, v] = curveAt(c, s, -0.5);
      if (Math.hypot(end[0] - u, end[1] - v) < 0.2) bad.push(`under at ${s}`);
    }
    expect([...new Set(bad)]).toEqual([]);
  });
});

describe('terraces', () => {
  test('lie at the height of their floors, one above the other', () => {
    expect(F.terraces.map((t) => [t.floorId, t.base])).toEqual([
      ['1', base('1')],
      ['2', base('2')],
    ]);
    const [a, b] = F.terraces;
    expect(b!.base - a!.base).toBeCloseTo(a!.spec.storey);
  });

  const local = (i: number, x: number, y: number): Spot => {
    const t = F.terraces[i]!;
    return toLocal(F.frame, onFacade(t, x, y));
  };
  for (const i of [0, 1])
    for (const rate of [20, 60])
      test(`out of the hall, along the rail and back in: floor ${i + 1}, ${rate} pictures a second`, () => {
        const t = F.terraces[i]!,
          { door, back } = t.spec;
        const inside = local(i, door, back + 3.4);
        const way = [
          local(i, door, back - 0.5),
          local(i, door, -1.1),
          local(i, t.balcony[0] + 0.7, -1.1),
          local(i, t.balcony[1] - 0.7, -1.1),
          local(i, door, -1.1),
          local(i, door, back - 0.5),
          inside,
        ];
        const { path, reached } = walk(inside, t.base, way, rate, {
          seconds: 45,
        });
        expect(reached).toBe(true);
        for (const [, , y] of path) {
          expect(y).toBeGreaterThan(t.base - 0.1);
          expect(y).toBeLessThan(t.base + 0.3);
        }
        expect(
          path.some(([u, v, y]) => {
            const [x, z] = toWorld(F.frame, u, v);
            return onTerrace(t, x, y + 0.1, z);
          }),
        ).toBe(true);
      });

  test('nobody walks, runs or jumps over the rail', () => {
    const fallen: string[] = [];
    F.terraces.forEach((t, i) => {
      const { recess, out } = t.spec;
      for (const [x, y, tx, ty] of [
        [t.balcony[0] + 0.8, -1, t.balcony[0] - 3, -1],
        [t.balcony[1] - 0.8, -1, t.balcony[1] + 3, -1],
        ...[0.1, 0.5, 0.9].map((k) => {
          const at = recess[0] + (recess[1] - recess[0]) * k;
          return [at, -out + 1, at, -out - 3];
        }),
      ] as [number, number, number, number][])
        for (const jump of [false, true]) {
          const { path } = walk(
            local(i, x, y),
            t.base,
            [local(i, tx, ty)],
            20,
            { sprint: true, jump, seconds: 2.5 },
          );
          if (Math.min(...path.map((p) => p[2])) < t.base - 0.1)
            fallen.push(
              `${t.floorId} at ${x.toFixed(1)}${jump ? ' jumping' : ''}`,
            );
        }
    });
    expect(fallen).toEqual([]);
  });
});
