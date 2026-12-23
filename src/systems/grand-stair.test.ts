import { beforeAll, describe, expect, test } from 'vitest';
import { loadedCampus } from '../world/campus';
import { campusPhysics, interiorLayouts } from '../world/interiors';
import { grandStairOf } from '../world/interiors';
import { grandStair, grandStairSlopes, onGrandStair } from './grand-stair';
import type { GrandStair } from './grand-stair';
import { inRect, toLocal, toWorld } from './interior';
import type { InteriorLayout } from './interior';
import { createPhysicsWorld, initRapier } from './physics';
import type { Rapier } from './physics';
import { PlayerController } from './player-controller';

const { campus } = loadedCampus;
const layouts = interiorLayouts(campus);
const A = layouts.find((l) => l.buildingId === 'A') as InteriorLayout & {
  grand: GrandStair;
};
const g = A.grand,
  base = A.floors[0]!.base,
  mid = g.flights[0].from[0];
/** `d` metres from the landing wall, `w` from the middle line, as [u, v]. */
const at = (d: number, w: number): [number, number] => [
  mid + w,
  A.interior[g.side] + g.inward * d,
];

describe('stair and gallery of the two-storey hall', () => {
  test('only the block signed B (id A) has one, and it is marked as an estimate', () => {
    expect(layouts.filter((l) => l.grand).map((l) => l.buildingId)).toEqual([
      'A',
    ]);
    // The first floor is level with the gallery and opens onto it.
    expect(A.floors.map((f) => f.floorId)).toEqual(['G', '1']);
    expect(A.floors[1]!.base).toBeCloseTo(g.top, 6);
    expect(A.ramps).toEqual([]);
  });

  test('steps are ones people can climb', () => {
    for (const f of g.flights) {
      const run = Math.hypot(f.to[0] - f.from[0], f.to[1] - f.from[1]);
      const rise = (f.y1 - f.y0) / f.risers;
      expect(rise).toBeGreaterThan(0.14);
      expect(rise).toBeLessThan(0.18);
      expect(run / f.risers).toBeGreaterThan(0.27);
      expect(f.width).toBeGreaterThanOrEqual(1.5);
    }
    expect(g.flights[0].y0).toBeCloseTo(base, 6);
    expect(g.flights[0].y1).toBeCloseTo(g.landing.top, 6);
    for (const f of g.flights.slice(1)) {
      expect(f.y0).toBeCloseTo(g.landing.top, 6);
      expect(f.y1).toBeCloseTo(g.top, 6);
    }
  });

  test('head height: under the gallery on the stair and under the landing', () => {
    const f = g.flights[0],
      slope = (f.y1 - f.y0) / Math.abs(f.to[1] - f.from[1]);
    const back = g.openings[1][g.inward > 0 ? 'v1' : 'v0'];
    const step = f.y0 + Math.abs(back - f.from[1]) * slope;
    expect(g.top - g.thickness - step).toBeGreaterThan(2);
    expect(g.landing.top - g.thickness - base).toBeGreaterThan(2);
    // The way through behind the walled part of the stair is wide enough for two.
    expect(Math.abs(g.closedTo - A.interior[g.side])).toBeGreaterThan(1.6);
  });

  test('rails close every open edge except where steps arrive', () => {
    const near = (p: readonly number[], q: readonly number[]) =>
      Math.hypot(p[0]! - q[0]!, p[1]! - q[1]!) < 0.2;
    // The rail round the big opening is a closed ring.
    const ring = g.rails.slice(0, 8);
    ring.forEach((r, i) =>
      expect(near(r.to, ring[(i + 1) % 8]!.from)).toBe(true),
    );
    // The well: one rail on each long side beside the arrival, one across.
    const well = g.openings[1];
    const level = g.rails
      .slice(8)
      .filter((r) => r.y0 === g.top && r.y1 === g.top);
    expect(level).toHaveLength(3);
    const open = 2 * (well.v1 - well.v0) + (well.u1 - well.u0);
    const railed = level.reduce(
      (t, r) => t + Math.hypot(r.to[0] - r.from[0], r.to[1] - r.from[1]),
      0,
    );
    const arrivals = g.flights[1].width + g.flights[2].width;
    expect(open - railed).toBeLessThan(arrivals + 0.2);
  });

  test('settings that cannot work are refused', () => {
    const spec = grandStairOf('A')!;
    const make = (change: object) => () =>
      grandStair({ ...spec, ...change }, A.hall, base);
    expect(make({})).not.toThrow();
    expect(make({ sideRun: 4 })).toThrow(/do not fit/);
    expect(make({ bridge: [2.4, 3.8] })).toThrow(/headroom/);
  });

  test('knows who is on the steps', () => {
    const [u, v] = at(1, 0);
    expect(onGrandStair(g, u, v, g.landing.top)).toBe(true);
    expect(onGrandStair(g, u, v, base)).toBe(false); // walks below the landing
    const [x, z] = at(9, 0);
    expect(onGrandStair(g, x, z, g.top)).toBe(false);
  });

  test('sloping colliders rise along their flight', () => {
    for (const s of grandStairSlopes(g)) expect(s.y1).toBeGreaterThan(s.y0);
  });
});

const DT = 1 / 60;
let R: Rapier;
let physics: ReturnType<typeof campusPhysics>;
beforeAll(async () => {
  R = await initRapier();
  physics = campusPhysics(campus);
});

/** Walks through local waypoints with the real controller; returns the feet at each. */
function walk(
  start: readonly [number, number],
  y: number,
  path: readonly (readonly [number, number])[],
  sprint = false,
): { reached: number; feet: [number, number, number][]; end: string } {
  const [sx, sz] = toWorld(A.frame, start[0], start[1]);
  const world = createPhysicsWorld(R, physics.colliders, {
    groundCenter: [sx, sz],
    groundHalfSize: 400,
    groundHoles: physics.groundHoles,
  });
  const player = new PlayerController(R, world, [sx, y, sz]);
  const feet: [number, number, number][] = [];
  let i = 0;
  for (let t = 0; t < 15 * path.length && i < path.length; t += DT) {
    const [x, , z] = player.feet();
    const [u, v] = toLocal(A.frame, [x, z]);
    const p = path[i]!;
    if (Math.hypot(p[0] - u, p[1] - v) < 0.35) {
      feet.push(player.feet() as [number, number, number]);
      i += 1;
      continue;
    }
    const [px, pz] = toWorld(A.frame, p[0], p[1]);
    player.step(DT, {
      forward: 1,
      right: 0,
      sprint,
      jump: false,
      yaw: Math.atan2(-(px - x), -(pz - z)),
    });
  }
  const [x, h, z] = player.feet();
  const [u, v] = toLocal(A.frame, [x, z]);
  world.free();
  return {
    reached: i,
    feet,
    end: `stopped ${i}/${path.length} at u ${u.toFixed(2)}, v ${v.toFixed(2)}, y ${h.toFixed(2)}`,
  };
}
const outside = (id: string, far: number): [number, number] => {
  const d = A.doors.find((x) => x.id === id)!;
  const [u, v] = toLocal(A.frame, d.position);
  const hall = (A.interior.v0 + A.interior.v1) / 2;
  return [u, v + Math.sign(v - hall) * far];
};

describe(
  'walking in the hall with the real player',
  { timeout: 60_000 },
  () => {
    const strip = 4.4, // middle of the side galleries
      depth = Math.abs(A.interior.v1 - A.interior.v0);
    for (const s of [-1, 1])
      for (const sprint of [false, true])
        test(`from Gate-5 up the stair, round the gallery and down again (${s < 0 ? 'left' : 'right'}, ${sprint ? 'running' : 'walking'})`, () => {
          const up = [at(7, 0), at(0.9, 0)],
            gallery = [
              at(0.9, s * strip),
              at(4.6, s * strip),
              at(4.6, 0), // over the stair, below the clock side
              at(4.6, s * strip),
              at(depth - 0.7, s * strip),
              at(depth - 0.7, -s * strip),
              at(0.9, -s * strip),
            ],
            down = [at(0.9, 0), at(7, 0)];
          const path = [outside('gate-side', -1.2), ...up, ...gallery, ...down];
          const r = walk(outside('gate-side', 1.5), 0.6, path, sprint);
          expect(r.end).toMatch(new RegExp(`^stopped ${path.length}/`));
          const y = r.feet.map((f) => f[1]);
          expect(y[1]).toBeCloseTo(base, 1);
          expect(y[2]).toBeCloseTo(g.landing.top, 1);
          for (const h of y.slice(3, 10)) expect(h).toBeCloseTo(g.top, 1);
          expect(y[10]).toBeCloseTo(g.landing.top, 1);
          expect(y[11]).toBeCloseTo(base, 1);
        });

    for (const s of [-1, 1])
      test(`from door to door past the stair, both ways (${s < 0 ? 'left' : 'right'})`, () => {
        const beside = [at(7.4, s * 2.3), at(1, s * 2.3)];
        const there = [
          outside('gate-side', -1.2),
          ...beside,
          at(0.9, 0),
          outside('main', 0.6),
        ];
        const a = walk(outside('gate-side', 1.5), 0.6, there);
        expect(a.end).toMatch(/^stopped 5\/5/);
        for (const f of a.feet.slice(1, 4)) expect(f[1]).toBeCloseTo(base, 1);
        const back = [
          outside('main', -1),
          at(0.9, 0),
          ...[...beside].reverse(),
          outside('gate-side', 0.6),
        ];
        const b = walk(outside('main', 1.5), 0.6, back);
        expect(b.end).toMatch(/^stopped 5\/5/);
      });

    test('nobody falls or jumps over the rails, or leaves through the closed ends', () => {
      const bad: string[] = [];
      const spots: [[number, number], number][] = [
        ...[
          at(depth - 0.7, 0),
          at(4.6, 0),
          at(8, -strip),
          at(8, strip),
          at(2.8, -strip),
          at(2.8, strip),
          at(5.6, 3.6),
        ].map((p): [[number, number], number] => [p, g.top]),
        // Halfway up both side flights.
        [at(0.9, -2.5), (g.landing.top + g.top) / 2],
        [at(0.9, 2.5), (g.landing.top + g.top) / 2],
      ];
      /** Down the side flights is allowed: along the wall, and never below the landing. */
      const { rect, top } = g.landing;
      for (const [p, y] of spots)
        for (let k = 0; k < 8; k += 1) {
          const [x, z] = toWorld(A.frame, p[0], p[1]);
          const world = createPhysicsWorld(R, physics.colliders, {
            groundCenter: [x, z],
            groundHalfSize: 400,
            groundHoles: physics.groundHoles,
          });
          const player = new PlayerController(R, world, [x, y + 0.05, z]);
          for (let t = 0; t < 1.6; t += DT) {
            player.step(DT, {
              forward: 1,
              right: 0,
              sprint: true,
              jump: t > 0.2,
              yaw: (k * Math.PI) / 4,
            });
          }
          const [fx, fy, fz] = player.feet();
          const [u, v] = toLocal(A.frame, [fx, fz]);
          const onFlight = v > rect.v0 && v < rect.v1 && fy > top - 0.1;
          const down = Math.abs(u - mid) < g.flights[0].width / 2; // the straight flight
          if (
            (fy < g.top - 0.15 && !onFlight && !(down && y < g.top)) ||
            // Out of the hall only by the upstairs corridor.
            !(
              inRect(A.hall, u, v) ||
              (inRect(A.interior, u, v) && Math.abs(fy - g.top) < 0.4)
            )
          )
            bad.push(
              `${p.map((n) => n.toFixed(1))} heading ${k}: ${u.toFixed(2)}, ${v.toFixed(2)}, y ${fy.toFixed(2)}`,
            );
          world.free();
        }
      expect(bad).toEqual([]);
    });
  },
);
