import { readFileSync } from 'node:fs';
import { importNavMesh, init, type NavMeshQuery } from 'recast-navigation';
import { beforeAll, describe, expect, test } from 'vitest';
import { groundFaces, type GroundFace } from '../../scripts/read-ground';
import courtyard from '../../data/details/courtyard.json';
import { insideInterior } from '../systems/interior';
import type { Vec3 } from '../systems/npc';
import type { Vec2 } from '../types/campus';
import { loadedCampus } from './campus';
import { drawnGroundAt, Footing, footingAt, REACH, soleAt } from './footing';
import { interiorLayouts, outdoorGroundAt } from './interiors';
import { createNpcSim, wayBetween } from './npc-world';

// People on their way over the steps of the CBD garden, on the real walking map,
// against the ground of the finished model (points as in low-garden.test.ts).

const { origin, axis } = courtyard.frame;
const n = Math.hypot(axis[0]!, axis[1]!),
  ux = axis[0]! / n,
  uz = axis[1]! / n;
const at = ([a, b]: Vec2): Vec3 => [
  origin[0]! + ux * a - uz * b,
  0,
  origin[1]! + uz * a + ux * b,
];
const WAYS: Record<string, [Vec2, Vec2]> = {
  'the Highway steps': [
    [46, 1.6],
    [30, 1.6],
  ],
  'the steps of Block C': [
    [-20, 1.6],
    [-30, 0],
  ],
  'the steps of the block signed B': [
    [1.6, -7],
    [0, -18],
  ],
  'the steps of Block D': [
    [-1.7, 7],
    [-1.88, 17],
  ],
  'the steps at the prayer place': [
    [26.9, -23],
    [16.5, -17],
  ],
  'the ramp': [
    [34.9, 6],
    [34.9, 18.5],
  ],
};

let query: NavMeshQuery;
/** Faces of the model by squares of two metres. */
const near = new Map<string, GroundFace[]>();
const cell = (x: number, z: number) =>
  `${Math.floor(x / 2)}:${Math.floor(z / 2)}`;
beforeAll(async () => {
  await init();
  const { navMesh } = importNavMesh(
    new Uint8Array(readFileSync('public/navmesh/campus.bin')),
  );
  query = createNpcSim(navMesh, loadedCampus.campus).query;
  const faces = (
    await Promise.all(
      ['north', 'courtyard', 'block-A', 'block-B', 'block-C', 'block-D'].map(
        (part) =>
          groundFaces(
            new URL(`../../public/world/${part}.glb`, import.meta.url),
            -0.6,
            0.6,
          ),
      ),
    )
  ).flat();
  for (const face of faces) {
    const [xs, zs] = [0, 1].map((k) => face.points.map((p) => p[k]!));
    for (let x = Math.min(...xs!) - 2; x < Math.max(...xs!) + 2; x += 2)
      for (let z = Math.min(...zs!) - 2; z < Math.max(...zs!) + 2; z += 2) {
        const list = near.get(cell(x, z));
        if (list) list.push(face);
        else near.set(cell(x, z), [face]);
      }
  }
  // Six parts of the campus: slow while the computer is busy.
}, 60_000);

/** Highest face of the model there. */
function modelAt(x: number, z: number): number {
  let top = -9;
  for (const { points, heights } of near.get(cell(x, z)) ?? []) {
    const s = points.map((p, i) => {
      const q = points[(i + 1) % 3]!;
      return (q[0] - p[0]) * (z - p[1]) - (q[1] - p[1]) * (x - p[0]);
    });
    if (!s.every((v) => v >= 0) && !s.every((v) => v <= 0)) continue;
    // Side i lies opposite of corner i + 2.
    const whole = s[0]! + s[1]! + s[2]!;
    if (!whole) continue;
    const y =
      (heights[2] * s[0]! + heights[0] * s[1]! + heights[1] * s[2]!) / whole;
    top = Math.max(top, y);
  }
  return top;
}

/** Every few centimetres of a way over the walking map, with the way they face. */
function* steps(way: readonly Vec3[], pace: number) {
  for (let i = 1; i < way.length; i += 1) {
    const [a, b] = [way[i - 1]!, way[i]!];
    const long = Math.hypot(b[0] - a[0], b[2] - a[2]);
    if (long < 1e-3) continue;
    const yaw = Math.atan2(-(b[0] - a[0]), -(b[2] - a[2]));
    for (let d = 0; d < long; d += pace) {
      const k = d / long;
      const p = { x: a[0] + (b[0] - a[0]) * k, z: a[2] + (b[2] - a[2]) * k };
      const { point } = query.findClosestPoint(
        { ...p, y: a[1] + (b[1] - a[1]) * k },
        { halfExtents: { x: 0.2, y: 0.8, z: 0.2 } },
      );
      yield { p: [p.x, point.y, p.z] as Vec3, yaw };
    }
  }
}
const layouts = interiorLayouts(loadedCampus.campus);
const indoors = (p: Vec3) =>
  layouts.some((l) => insideInterior(l, [p[0], p[2]]));

describe.each(Object.entries(WAYS))('over %s', (name, ends) => {
  test.each([
    ['there', ends],
    ['back', [ends[1], ends[0]] as [Vec2, Vec2]],
  ])('nobody floats or sinks on the way %s', (_, [from, to]) => {
    const lift = (p: Vec3): Vec3 => [p[0], outdoorGroundAt(p[0], p[2]), p[2]];
    const way = wayBetween(query, lift(at(from)), lift(at(to)))!;
    expect(way, name).toBeDefined();
    const feet = new Footing();
    let before: number | undefined,
      outside = indoors(way[0]!) ? 0 : 1,
      seen = 0;
    const heights: number[] = [],
      wrong: string[] = [];
    // 1.4 m/s at 60 pictures a second.
    for (const { p, yaw } of steps(way, 1.4 / 60)) {
      const y = p[1] + feet.update(p, yaw, true, 1 / 60);
      if (indoors(p)) {
        outside = 0;
        continue;
      }
      // At a door they come from the floor of the walking map.
      outside += 1 / 60;
      if (outside < 0.35) continue;
      // Under a foot on an edge lie two heights: between them is right.
      // The marble juts out 3.5 cm over every step.
      const under = Array.from({ length: 13 }, (_, i) => i / 6 - 1).map((k) =>
        modelAt(
          p[0] - Math.sin(yaw) * (REACH + 0.04) * k,
          p[2] - Math.cos(yaw) * (REACH + 0.04) * k,
        ),
      );
      const where = `${name} at ${p.map((v) => v.toFixed(2)).join(', ')}`;
      const over = y - Math.max(...under),
        below = Math.min(...under) - y,
        jump = Math.abs(y - (before ?? y));
      if (over > 0.05) wrong.push(`${over.toFixed(3)} m above, ${where}`);
      if (below > 0.03) wrong.push(`${below.toFixed(3)} m below, ${where}`);
      if (jump > 0.05) wrong.push(`${jump.toFixed(3)} m jump, ${where}`);
      before = y;
      heights.push(y);
      seen += 1;
    }
    expect(wrong).toEqual([]);
    expect(seen).toBeGreaterThan(200);
    expect(Math.max(...heights) - Math.min(...heights)).toBeGreaterThan(0.35);
  });
});

test('indoors nothing changes', () => {
  for (const l of layouts)
    for (const { u0, u1, v0, v1 } of [l.interior]) {
      const { origin: o, u, v } = l.frame;
      const [a, b] = [(u0 + u1) / 2, (v0 + v1) / 2];
      const p: Vec3 = [
        o[0] + u[0] * a + v[0] * b,
        l.ground + 0.1,
        o[1] + u[1] * a + v[1] * b,
      ];
      expect(footingAt(p, 0)).toBeUndefined();
      expect(new Footing().update(p, 0, true, 1 / 60)).toBe(0);
    }
});

test('another level is left alone, and a seat keeps its height', () => {
  const [x, , z] = at([20, 1.6]);
  expect(footingAt([x, 3, z], 0)).toBeUndefined();
  const ground = drawnGroundAt(x, z);
  const feet = new Footing();
  expect(feet.update([x, ground + 0.1, z], 0, false, 1 / 60)).toBeCloseTo(0);
  // Standing up they come down to the ground within a third of a second.
  let y = 0;
  for (let i = 0; i < 20; i += 1)
    y = feet.update([x, ground + 0.1, z], 0, true, 1 / 60);
  expect(y).toBeCloseTo(-0.1);
});

test('a crowd costs next to nothing', () => {
  const people = Array.from({ length: 60 }, () => new Footing());
  const start = performance.now();
  for (let frame = 0; frame < 200; frame += 1)
    people.forEach((p, i) => {
      const [x, , z] = at([-20 + i + frame * 0.02, 1.6]);
      p.update([x, -0.35, z], 0, true, 1 / 60);
    });
  const each = (performance.now() - start) / 200;
  console.log(`60 people: ${each.toFixed(3)} ms a frame`);
  expect(each).toBeLessThan(2);
});

test('every foot finds its own step on the stairs inside', () => {
  let seen = 0;
  for (const { frame, ramps } of interiorLayouts(loadedCampus.campus))
    for (const { rect, y0, y1 } of ramps) {
      seen += 1;
      const v = (rect.v0 + rect.v1) / 2;
      const levels = new Set<number>();
      for (let k = 1; k < 200; k += 1) {
        const u = rect.u0 + ((rect.u1 - rect.u0) * k) / 200,
          ramp = y0 + ((y1 - y0) * k) / 200;
        const y = soleAt(
          frame.origin[0] + u * frame.u[0] + v * frame.v[0],
          frame.origin[1] + u * frame.u[1] + v * frame.v[1],
          ramp,
        );
        // The walking ramp goes through the middle of the steps.
        expect(Math.abs(y! - ramp)).toBeLessThan(0.1);
        levels.add(Math.round(y! * 1000));
      }
      expect(levels.size).toBeGreaterThan(10);
    }
  expect(seen).toBeGreaterThan(0);
});

test('outdoors a foot stands on what is drawn, and never on another level', () => {
  const [x, , z] = at([40, 1.6]);
  const ground = drawnGroundAt(x, z);
  expect(soleAt(x, z, ground + 0.1)).toBeCloseTo(ground, 2);
  expect(soleAt(x, z, ground + 3)).toBeUndefined();
});
