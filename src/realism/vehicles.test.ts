import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { describe, expect, test } from 'vitest';
import type { Manifest, Solid, VehicleKind, VehicleSpot } from './manifest';
import { splitByDistance, thinSeams, viewFirst } from './vehicles';

const south = JSON.parse(
  readFileSync('public/world/south.json', 'utf8'),
) as Manifest;
const campus = JSON.parse(readFileSync('data/campus.json', 'utf8')) as {
  boundary: { polygon: [number, number][] };
  gates: { id: string; position: [number, number] }[];
  buildings: {
    id: string;
    footprint?: [number, number][];
    polygon?: [number, number][];
  }[];
};
const cars = south.vehicles!.filter((v) => v.kind !== 'bike');
const SIZE: Record<VehicleKind, [number, number]> = {
  hatch: [3.62, 1.62],
  sedan: [4.56, 1.74],
  van: [3.4, 1.48],
  suv: [4.36, 1.82],
  bike: [1.9, 0.75],
};

type P = [number, number];
const corners = (x: number, z: number, w: number, d: number, r: number): P[] =>
  (
    [
      [1, 1],
      [1, -1],
      [-1, -1],
      [-1, 1],
    ] as P[]
  ).map(([a, b]) => {
    const u = (a * w) / 2,
      v = (b * d) / 2;
    return [
      x + u * Math.cos(r) + v * Math.sin(r),
      z - u * Math.sin(r) + v * Math.cos(r),
    ];
  });
const box = (v: VehicleSpot) => corners(v.x, v.z, ...SIZE[v.kind], v.r);
const inside = ([x, z]: P, poly: P[]) => {
  let hit = false;
  poly.forEach((a, i) => {
    const b = poly[(i + 1) % poly.length]!;
    if (
      a[1] > z !== b[1] > z &&
      x < ((b[0] - a[0]) * (z - a[1])) / (b[1] - a[1]) + a[0]
    )
      hit = !hit;
  });
  return hit;
};
/** Separating axis test for two convex quads. */
const overlap = (p: P[], q: P[]) => {
  for (const poly of [p, q])
    for (let i = 0; i < 4; i++) {
      const a = poly[i]!,
        b = poly[(i + 1) % 4]!,
        n: P = [b[1] - a[1], a[0] - b[0]];
      const span = (s: P[]) => s.map((c) => c[0] * n[0] + c[1] * n[1]);
      const u = span(p),
        v = span(q);
      if (Math.max(...u) < Math.min(...v) || Math.max(...v) < Math.min(...u))
        return false;
    }
  return true;
};

describe('near and far lists', () => {
  test('every instance is in exactly one list', () => {
    const at = new Float32Array([0, 0, 10, 0, 40, 0, 0, 33, 0, 35]);
    const near = new Uint16Array(5),
      far = new Uint16Array(5);
    const n = splitByDistance(at, 0, 0, 34, near, far);
    expect([...near.slice(0, n)]).toEqual([0, 1, 3]);
    expect([...far.slice(0, 5 - n)]).toEqual([2, 4]);
  });
});

describe('parked vehicles', () => {
  test('a full car park: about 118 cars and 200 bikes, 27 of them at Gate-3', () => {
    expect(cars.length).toBeGreaterThan(105);
    expect(cars.length).toBeLessThan(130);
    expect(south.vehicles!.length - cars.length).toBeGreaterThan(160);
    const [x, z] = campus.gates.find((g) => g.id === 'G3')!.position;
    expect(
      south.vehicles!.filter(
        (v) => v.kind === 'bike' && Math.hypot(v.x - x, v.z - z) < 25,
      ),
    ).toHaveLength(27);
    expect(south.vehicles!.length - cars.length).toBeLessThan(210);
  });
  test('cars do not touch each other', () => {
    const hits: string[] = [];
    cars.forEach((a, i) =>
      cars
        .slice(i + 1)
        .forEach(
          (b) =>
            overlap(box(a), box(b)) &&
            hits.push(`${a.x},${a.z} / ${b.x},${b.z}`),
        ),
    );
    expect(hits).toEqual([]);
  });
  test('everything stands inside the wall and outside the blocks', () => {
    const blocks = campus.buildings.map(
      (b) => (b.footprint ?? b.polygon ?? []) as P[],
    );
    for (const v of south.vehicles!)
      for (const c of box(v)) {
        expect(
          inside(c, campus.boundary.polygon),
          `${v.kind} at ${v.x},${v.z}`,
        ).toBe(true);
        expect(
          blocks.some((b) => inside(c, b)),
          `${v.kind} at ${v.x},${v.z}`,
        ).toBe(false);
      }
  });
  test('cars stand clear of fences, posts and trunks', () => {
    const others = south.solids.filter(
      (s: Solid) =>
        !cars.some(
          (v) => Math.abs(v.x - s.x) < 0.02 && Math.abs(v.z - s.z) < 0.02,
        ),
    );
    const hits = cars.flatMap((v) => [
      ...others
        .filter((s) => overlap(box(v), corners(s.x, s.z, s.w, s.d, s.r)))
        .map((s) => `${v.x},${v.z} / solid ${s.x},${s.z}`),
      ...south.plants
        .filter(
          (p) =>
            p.kind !== 'hedge' &&
            overlap(box(v), corners(p.x, p.z, 0.5, 0.5, 0)),
        )
        .map((p) => `${v.x},${v.z} / ${p.kind} ${p.x},${p.z}`),
    ]);
    expect(hits).toEqual([]);
  });
});

test('those in view come first and keep their order, nobody is lost', () => {
  // Looking along +x with a quarter circle to each side.
  const spots = new Float32Array([-20, 0, 30, 5, 10, 0, 0, -40, 50, -8, 2, 0]),
    ids = Uint16Array.from([5, 2, 0, 1, 3, 4]);
  const n = viewFirst(
    ids,
    6,
    spots,
    0,
    0,
    1,
    0,
    Math.PI / 4,
    new Uint16Array(6),
  );
  expect(n).toBe(4);
  expect([...ids]).toEqual([5, 2, 1, 4, 0, 3]);
});

test('a gap between two panels becomes a fine line in the colour of the car', () => {
  // A strip 1 m long and 11 mm wide, and a black part that is no gap.
  const strip = [0, 0, 0, 0.011, 0, 0, 0, 1, 0, 0.011, 1, 0];
  const g = new THREE.BufferGeometry();
  const set = (n: string, a: number[]) =>
    g.setAttribute(n, new THREE.Float32BufferAttribute(a, 3));
  const four = (a: number[]) => [...a, ...a, ...a, ...a];
  set('position', [...strip, ...strip]);
  set('color', [
    ...four([0.012, 0.012, 0.012]),
    ...four([0.016, 0.016, 0.018]),
  ]);
  set('aLook', [...four([0.8, 0, 0]), ...four([0.5, 0, 0])]);
  g.setIndex([0, 1, 2, 1, 3, 2, 4, 5, 6, 5, 7, 6]);
  thinSeams(g);
  const p = g.getAttribute('position'),
    look = g.getAttribute('aLook');
  for (const [a, b] of [
    [0, 1],
    [2, 3],
  ] as const) {
    expect(p.getX(b) - p.getX(a)).toBeCloseTo(0.006, 5);
    expect((p.getX(b) + p.getX(a)) / 2).toBeCloseTo(0.0055, 5);
    expect(look.getZ(a)).toBeGreaterThan(0.5);
  }
  expect(p.getY(2)).toBe(1);
  expect(p.getX(5)).toBeCloseTo(0.011, 5);
  expect(look.getZ(5)).toBe(0);
});
