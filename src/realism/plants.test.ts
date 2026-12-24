import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { pointInPolygon } from '../systems/campus-geometry';
import { PLANT_KINDS, type Manifest } from './manifest';
import { Mesher } from './plants-build';
import { grassRadius, lawnSquare } from './plants-grass';
import { SPECIES } from './plants-kinds';
import {
  FAR,
  fullness,
  GONE,
  inWedge,
  lodOf,
  MID,
  NEAR,
  packShelves,
  reach,
  seeded,
  wedge,
} from './plants-lod';

describe('level of detail', () => {
  it('goes near, middle, far, gone with distance', () => {
    expect([5, 40, 200, 900].map((d) => lodOf(d, GONE, 25, 60, 300))).toEqual([
      NEAR,
      MID,
      FAR,
      GONE,
    ]);
  });
  it('skips the middle level when a plant has none', () => {
    expect(lodOf(26, GONE, 20, 0, 100)).toBe(FAR);
  });
  it('does not flicker on a border', () => {
    expect(lodOf(26, NEAR, 25, 60, 300)).toBe(NEAR);
    expect(lodOf(24, MID, 25, 60, 300)).toBe(MID);
    expect(lodOf(28, NEAR, 25, 60, 300)).toBe(MID);
    expect(lodOf(22, MID, 25, 60, 300)).toBe(NEAR);
  });
  it('grows with detail', () => {
    expect(reach(1)).toBeGreaterThan(reach(0.55));
    expect(fullness(1)).toBe(1);
    expect(fullness(0.35)).toBeGreaterThan(0.5);
  });
});

describe('view wedge', () => {
  it('keeps what is in front or around the eye and drops what is behind', () => {
    const half = wedge(55, 16 / 9, 0);
    expect(inWedge(0, 30, 1, 0, 1, half)).toBe(true);
    expect(inWedge(0, -30, 1, 0, 1, half)).toBe(false);
    expect(inWedge(0, -3, 5, 0, 1, half)).toBe(true);
  });
  it('keeps a wide tree whose trunk is just outside', () => {
    const half = 0.5,
      x = Math.sin(0.62) * 20,
      z = Math.cos(0.62) * 20;
    expect(inWedge(x, z, 0.2, 0, 1, half)).toBe(false);
    expect(inWedge(x, z, 5, 0, 1, half)).toBe(true);
  });
  it('sees everything when looking straight down', () => {
    expect(wedge(55, 1.7, -0.9)).toBe(Math.PI);
  });
});

describe('atlas packing', () => {
  it('never overlaps and never leaves the width', () => {
    const rnd = seeded(5),
      boxes = Array.from({ length: 40 }, () => ({
        w: 60 + Math.floor(rnd() * 900),
        h: 20 + Math.floor(rnd() * 200),
      }));
    const { places, height } = packShelves(boxes, 2048);
    places.forEach((p, i) => {
      expect(p.x + p.w).toBeLessThanOrEqual(2048);
      expect(p.y + p.h).toBeLessThanOrEqual(height);
      for (const q of places.slice(i + 1))
        expect(
          p.x + p.w <= q.x ||
            q.x + q.w <= p.x ||
            p.y + p.h <= q.y ||
            q.y + q.h <= p.y,
        ).toBe(true);
    });
  });
});

describe('species', () => {
  const build = (kind: (typeof PLANT_KINDS)[number], lod: number) => {
    const m = new Mesher(3);
    SPECIES[kind].build(m, lod, 0);
    return m.build();
  };
  const tris = (g: ReturnType<typeof build>) => g.index!.count / 3;

  it.each(PLANT_KINDS)('%s stands on the ground with clean numbers', (kind) => {
    const g = build(kind, 0),
      b = g.boundingBox!;
    expect(b.min.y).toBeLessThan(0.3);
    expect(b.min.y).toBeGreaterThan(-0.6);
    expect(
      (g.getAttribute('position').array as Float32Array).every(Number.isFinite),
    ).toBe(true);
    expect(
      (g.getAttribute('uv').array as Float32Array).every(Number.isFinite),
    ).toBe(true);
    expect(tris(g)).toBeLessThan(6500);
  });
  it('has the real heights', () => {
    const h = (k: (typeof PLANT_KINDS)[number]) =>
      build(k, 0).boundingBox!.max.y;
    expect(h('shade')).toBeGreaterThan(9);
    expect(h('shade')).toBeLessThan(13);
    expect(h('eucalyptus')).toBeGreaterThan(16);
    expect(h('eucalyptus')).toBeLessThan(22);
    expect(h('column')).toBeGreaterThan(1.4);
    expect(h('column')).toBeLessThan(1.9);
    expect(h('hedge')).toBeLessThan(1.45);
    expect(h('redhedge')).toBeLessThan(1.15);
    expect(h('foxtail')).toBeGreaterThan(6.8);
    expect(h('foxtail')).toBeLessThan(8);
  });
  it('keeps far hedges and middle trees cheap', () => {
    expect(tris(build('hedge', 1))).toBeLessThanOrEqual(10);
    for (const k of ['shade', 'mango', 'pine', 'eucalyptus'] as const)
      expect(tris(build(k, 1))).toBeLessThan(1700);
  });
  it('draws a foxtail palm with no more triangles than a royal palm', () => {
    for (const lod of [0, 1])
      expect(tris(build('foxtail', lod))).toBeLessThanOrEqual(
        tris(build('palm', lod)),
      );
  });
});

describe('foxtail palms', () => {
  const south = JSON.parse(
      readFileSync('public/world/south.json', 'utf8'),
    ) as Manifest,
    palms = south.plants.filter((p) => p.kind === 'foxtail');

  it('stand on the lawn beside F Block', () => {
    expect(palms.length).toBeGreaterThan(0);
    for (const p of palms) {
      expect(p.y).toBe(0.17);
      expect(
        south.lawns.some((l) => pointInPolygon([p.x, p.z], l)),
        `${p.x},${p.z}`,
      ).toBe(true);
    }
  });
  it('stand clear of benches, lanterns, shrubs and other trunks', () => {
    for (const p of palms)
      for (const o of [...south.solids, ...south.plants])
        if (o !== p)
          expect(
            Math.hypot(o.x - p.x, o.z - p.z),
            `${p.x},${p.z} / ${o.x},${o.z}`,
          ).toBeGreaterThan(1.1);
  });
});

describe('grass field', () => {
  it('fits all lawns and widens with the number of tufts', () => {
    const s = lawnSquare([
      [
        [-10, 5],
        [30, 5],
        [30, 20],
      ],
      [
        [0, 40],
        [5, 45],
        [0, 45],
      ],
    ]);
    expect(s.x).toBeLessThan(-10);
    expect(s.x + s.size).toBeGreaterThan(30);
    expect(s.z + s.size).toBeGreaterThan(45);
    expect(grassRadius(130_000)).toBeGreaterThan(grassRadius(9_000));
  });
});
