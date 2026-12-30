import { describe, expect, test } from 'vitest';
import cafe from '../../../public/world/cafe.json';
import south from '../../../public/world/south.json';
import southDetails from '../../../data/details/south.json';
import { groundFaces } from '../../../scripts/read-ground';
import { pointInPolygon } from '../../systems/campus-geometry';
import { drawnGroundAt } from '../../world/footing';
import type { Venue } from '../venue';
import type { Vec3 } from '../types';
import { BALLS, Flight, STEP, Ticker, meetHeight, solveLaunch } from './flight';
import {
  badmintonCourt,
  basketballCourt,
  cricketCourt,
  futsalCourt,
  FUTSAL_GOAL,
  BADMINTON_NET,
  hoopSpots,
  toEdge,
  within,
} from './courts';
import type { Court } from './courts';

const run = (f: Flight, seconds: number) => {
  for (let i = 0; i < Math.round(seconds / STEP); i += 1) f.step();
  return f;
};

describe('ball flight', () => {
  test('a falling shuttle reaches its terminal speed, a cricket ball does not', () => {
    const s = run(new Flight(BALLS.shuttle).place(0, 60, 0), 3);
    expect(-s.vy).toBeGreaterThan(6.6);
    expect(-s.vy).toBeLessThan(6.9);
    const c = run(new Flight(BALLS.cricket).place(0, 60, 0), 3);
    expect(-c.vy).toBeGreaterThan(20);
  });
  test('a smashed shuttle loses most of its speed in the first metres', () => {
    const s = new Flight(BALLS.shuttle).place(0, 50, 0).launch(50, 0, 0);
    while (s.x < 6) s.step();
    expect(s.vx).toBeLessThan(16);
  });
  test('drops bounce as high as the real balls do', () => {
    const height = (spec: (typeof BALLS)[keyof typeof BALLS], from: number) => {
      const f = new Flight(spec).place(0, from + spec.radius, 0);
      while (f.vy <= 0) f.step();
      let top = 0;
      while (f.vy > 0) {
        f.step();
        top = Math.max(top, f.y - spec.radius);
      }
      return top;
    };
    // Rule books: basketball 1.8 m → about 1.0–1.2 m, table tennis 0.305 → 0.23–0.26, futsal 2 m → 0.5–0.65.
    expect(height(BALLS.basketball, 1.8)).toBeGreaterThan(0.95);
    expect(height(BALLS.basketball, 1.8)).toBeLessThan(1.2);
    expect(height(BALLS.tabletennis, 0.305)).toBeGreaterThan(0.21);
    expect(height(BALLS.tabletennis, 0.305)).toBeLessThan(0.26);
    expect(height(BALLS.futsal, 2)).toBeGreaterThan(0.45);
    expect(height(BALLS.futsal, 2)).toBeLessThan(0.65);
  });
  test('topspin dips and kicks forward, backspin floats', () => {
    // Flying along +x: topspin turns about −z.
    const top = new Flight(BALLS.tabletennis)
      .place(0, 1, 0)
      .launch(8, 1, 0, 0, 0, -250);
    const back = new Flight(BALLS.tabletennis)
      .place(0, 1, 0)
      .launch(8, 1, 0, 0, 0, 250);
    run(top, 0.25);
    run(back, 0.25);
    expect(top.y).toBeLessThan(back.y - 0.1);
    const a = new Flight(BALLS.tabletennis)
      .place(0, 0.02, 0)
      .launch(4, -2, 0, 0, 0, -400);
    a.collide(0, 1, 0, 0.9, 0.25);
    expect(a.vx).toBeGreaterThan(4);
  });
  test('rolls to a stop and never sinks into the ground', () => {
    const f = new Flight(BALLS.futsal);
    f.floor = 0.088;
    f.place(0, 1, 0).launch(6, 2, 1);
    for (let i = 0; i < 240 * 12; i += 1) {
      f.step();
      expect(f.y).toBeGreaterThanOrEqual(0.088 + BALLS.futsal.radius - 1e-9);
    }
    expect(f.rolling).toBe(true);
    expect(f.speed).toBe(0);
  });
  test('launches land on the target for every ball, spin included', () => {
    const v: Vec3 = [0, 0, 0];
    for (const [spec, target, time, spin] of [
      [BALLS.shuttle, [9, 0.5, 2], 1.4, [0, 0, 0]],
      [BALLS.shuttle, [11, 0, -2], 2, [0, 0, 0]],
      [BALLS.tabletennis, [2.4, 0.78, 0.4], 0.42, [0, 0, -200]],
      [BALLS.basketball, [4.8, 3.05, 0], 1.05, [0, 0, 12]],
      [BALLS.cricket, [40, 0, 20], 3, [0, 0, 0]],
    ] as const) {
      const f = new Flight(spec).place(0, 1.6, 0);
      solveLaunch(
        f,
        target as unknown as Vec3,
        time,
        v,
        spin as unknown as Vec3,
      );
      f.launch(v[0], v[1], v[2], spin[0], spin[1], spin[2]);
      f.floor = -100;
      run(f, time);
      expect(
        Math.hypot(f.x - target[0], f.y - target[1], f.z - target[2]),
      ).toBeLessThan(0.06);
    }
  });
  test('the same second of play is the same at 20, 60 and 144 frames', () => {
    const ends = [20, 60, 144].map((fps) => {
      const f = new Flight(BALLS.basketball)
        .place(0, 2, 0)
        .launch(5, 4, 1, 0, 3, 9);
      const t = new Ticker();
      let steps = 0;
      for (let i = 0; i < fps * 2; i += 1)
        for (let n = t.due(1 / fps); n > 0; n -= 1) {
          if (steps < 470) f.step();
          steps += 1;
        }
      expect(Math.abs(steps - 480)).toBeLessThan(3);
      return [f.x, f.y, f.z];
    });
    expect(ends[1]).toEqual(ends[0]);
    expect(ends[2]).toEqual(ends[0]);
  });
  test('looks ahead to where a high ball comes down', () => {
    const f = new Flight(BALLS.cricket).place(0, 1, 0).launch(12, 14, 3);
    const m = meetHeight(f, 1.5, { time: 0, x: 0, y: 0, z: 0 })!;
    run(f, m.time);
    expect(f.x).toBeCloseTo(m.x, 0);
    expect(f.y).toBeCloseTo(1.5, 0);
  });
});

describe('courts stand where the campus draws them', () => {
  const venue: Venue = {
    id: 't',
    label: 't',
    y: 0,
    center: [0, 0],
    u: [1, 0],
    v: [0, 1],
    length: 1,
    width: 1,
  };
  const point = (c: Court, a: number, b: number) => [
    c.center[0] + c.u[0] * a + c.v[0] * b,
    c.center[1] + c.u[1] * a + c.v[1] * b,
  ];
  const solids: { x: number; z: number; h: number }[] = [
    ...south.solids,
    ...cafe.solids,
  ];
  /** A solid the world was exported with: this height, within 6 cm of a point. */
  const drawn = (p: number[], h: number) =>
    solids.some(
      (s) =>
        Math.abs(s.h - h) < 0.01 && Math.hypot(s.x - p[0]!, s.z - p[1]!) < 0.06,
    );
  type P2 = [number, number];
  /** The slab people walk on has an end line through this point. */
  const drawnFloor = (p: P2) =>
    south.walk.some(({ polygon }) =>
      polygon.some((a, i) => {
        const b = polygon[(i + 1) % polygon.length]!;
        return (
          Math.hypot((a[0]! + b[0]!) / 2 - p[0], (a[1]! + b[1]!) / 2 - p[1]) <
          0.1
        );
      }),
    );
  test('stumps', () => {
    const c = cricketCourt(venue);
    // Stumps at one end; at the other a concrete block is the wicket.
    const ends = [1, -1].map((s) => point(c, (s * c.length) / 2, 0));
    expect(ends.filter((p) => drawn(p, 0.9))).toHaveLength(1);
    const block = southDetails.cricket.block.size[2]!;
    expect(ends.filter((p) => drawn(p, block))).toHaveLength(1);
    // Every direction has a boundary, none silly.
    for (let a = 0; a < 6.3; a += 0.4) {
      const d = toEdge(c, c.length / 2, 0, Math.cos(a), Math.sin(a));
      expect(d).toBeGreaterThan(4);
      expect(d).toBeLessThan(70);
    }
    // The striker (+u) has the fence close behind and the long side in front.
    expect(toEdge(c, c.length / 2, 0, 1, 0)).toBeLessThan(8);
    expect(toEdge(c, c.length / 2, 0, -1, 0)).toBeGreaterThan(55);
    expect(within(c, ...(point(c, c.length / 2 + 2.1, 0) as P2))).toBe(true);
  });
  test('nobody sinks into the ground between the wickets and round them', async () => {
    const c = cricketCourt(venue);
    const faces = await groundFaces(
      new URL('../../../public/world/south.glb', import.meta.url),
      -0.5,
      0.4,
    );
    for (
      let along = -c.length / 2 - 1.2;
      along < c.length / 2 + 0.9;
      along += 0.2
    )
      for (const side of [-1, 0, 1]) {
        const [x, z] = point(c, along, side) as P2;
        const top = Math.max(
          ...faces
            // A loose brick lies there: feet go through it, it is no ground.
            .filter(
              (f) =>
                f.material !== 'terracotta' && pointInPolygon([x, z], f.points),
            )
            .map((f) => f.y),
        );
        expect(Math.abs(drawnGroundAt(x, z) - top)).toBeLessThan(0.03);
      }
  });
  test('the pitch lies where the satellite picture shows it', () => {
    const c = cricketCourt(venue);
    const { pitch } = southDetails.cricket;
    // The ends of the slab, measured from the middle between the wickets.
    const end = (s: number) =>
      point(c, (s * pitch.length) / 2 + pitch.shift, 0) as P2;
    for (const [s, x, z] of [
      [1, -7.5, 239.1],
      [-1, 2.0, 228.5],
    ] as const) {
      const p = end(s);
      expect(Math.hypot(p[0] - x, p[1] - z)).toBeLessThan(0.1);
      expect(drawnFloor(p)).toBe(true);
    }
  });
  test('futsal goals', () => {
    const c = futsalCourt(venue);
    for (const s of [-1, 1])
      expect(
        drawn(
          point(c, s * (c.length / 2 + FUTSAL_GOAL.depth), 0),
          // A match draws them a little higher than the campus has them.
          southDetails.futsal.goal.h,
        ),
      ).toBe(true);
  });
  test('basketball posts', () => {
    const c = basketballCourt(venue);
    for (const s of [-1, 1])
      expect(drawn(point(c, s * hoopSpots(c).post, 0), 3)).toBe(true);
  });
  test('badminton posts', () => {
    const c = badmintonCourt(venue);
    for (const s of [-1, 1])
      expect(drawn(point(c, 0, s * BADMINTON_NET.half), 1.6)).toBe(true);
  });
});
