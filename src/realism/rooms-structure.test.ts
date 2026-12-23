import { expect, test } from 'vitest';
import campusJson from '../../data/campus.json';
import { campusFurniture } from '../systems/fixtures';
import {
  DOOR_WIDTH,
  generateInterior,
  inRect,
  interiorColliders,
  toLocal,
} from '../systems/interior';
import { loadCampus } from '../world/campus-loader';
import { interiorLayouts } from '../world/interiors';
import { lightCentres, planFloor } from './rooms-plan';
import { beamLines } from './rooms-structure';
import { ROOM_STYLES } from './rooms-style';

const campus = loadCampus(campusJson, { mode: 'site-plan' }).campus;
const layouts = interiorLayouts(campus);
const f = layouts.find((l) => l.buildingId === 'F')!,
  ground = f.floors.find((x) => x.level === 0)!;

test('only halls named in the data get columns; they are solid from floor to slab', () => {
  for (const l of layouts)
    expect(l.columns.length > 0, l.buildingId).toBe(
      l.buildingId in ROOM_STYLES.structures,
    );
  expect(f.columns.length).toBeGreaterThan(20);
  const solid = interiorColliders(f).filter((c) => /column/.test(c.id ?? ''));
  expect(solid).toHaveLength(f.columns.length);
  for (const c of f.columns) {
    expect(c.top - c.thickness).toBeCloseTo(ground.base, 6);
    expect(c.top).toBeGreaterThan(ground.base + 3);
  }
});

test('columns stand about 7 to 10 m apart', () => {
  const at = f.columns.map(
    ({ rect: r }) => [(r.u0 + r.u1) / 2, (r.v0 + r.v1) / 2] as const,
  );
  for (const [u, v] of at) {
    const near = Math.min(
      ...at
        .filter(([a, b]) => a !== u || b !== v)
        .map(([a, b]) => Math.hypot(a - u, b - v)),
    );
    expect(near).toBeGreaterThan(6);
    expect(near).toBeLessThan(10);
  }
});

test('columns and glass keep clear of furniture, stairs, atrium and the way in', () => {
  const items = campusFurniture(campus, layouts).filter(
    (i) => i.buildingId === 'F' && i.floorId === 'G',
  );
  expect(items.length).toBeGreaterThan(300);
  for (const i of items) {
    const [u, v] = toLocal(f.frame, [i.position[0], i.position[2]]);
    // A chair or table is up to 0.45 m around its middle; plants and bins stand at walls.
    const pad = i.model.startsWith('table') ? 0.45 : 0.3;
    for (const c of f.columns)
      expect(
        inRect(c.rect, u, v, pad),
        `${i.model} at ${u.toFixed(2)}, ${v.toFixed(2)}`,
      ).toBe(false);
    for (const s of f.screens)
      expect(
        Math.abs(u - s.a[0]) < pad + 0.05 &&
          v > s.a[1] - pad &&
          v < s.b[1] + pad,
        `${i.model} in the glass front`,
      ).toBe(false);
  }
  const voids = f.voids.map((o) => o.rect);
  for (const { rect: r } of f.columns) {
    const u = (r.u0 + r.u1) / 2,
      v = (r.v0 + r.v1) / 2;
    for (const keep of [f.shaft, ...voids])
      expect(inRect(keep, u, v, 0.3)).toBe(false);
    for (const d of f.doors)
      expect(v > d.vestibule.v0 - 0.3 && v < d.vestibule.v1 + 0.3).toBe(false);
  }
  // The glass front opens in line with every door and with the counter.
  for (const d of f.doors) {
    const v = (d.vestibule.v0 + d.vestibule.v1) / 2;
    for (const s of f.screens)
      expect(v > s.a[1] - 1 && v < s.b[1] + 1).toBe(false);
  }
  // The cafe's own door hangs in an opening of exactly its width.
  const door = ground.rooms[0]!.door.v,
    edges = f.screens.flatMap((s) => [s.a[1], s.b[1]]);
  for (const side of [-1, 1])
    expect(
      edges.some((e) => Math.abs(e - door - (side * DOOR_WIDTH) / 2) < 0.001),
    ).toBe(true);
});

test('ceiling lights hang between the beams', () => {
  const cells = planFloor(f, ground),
    cafe = cells.find((c) => c.kind === 'cafe')!,
    half = ROOM_STYLES.structures.F!.beam[0] / 2;
  const l = cafe.light,
    lines = beamLines(f.columns),
    middle =
      (cafe.rect.u0 + cafe.rect.u1) / 2 + ROOM_STYLES.structures.F!.shift;
  const us = lightCentres(
    cafe.box.u1 - cafe.box.u0,
    l.pitch[0],
    l.half[0],
    l.offset[0],
  ).map((u) => u + cafe.box.u0);
  const vs = lightCentres(
    cafe.box.v1 - cafe.box.v0,
    l.pitch[1],
    l.half[1],
    l.offset[1],
  ).map((v) => v + cafe.box.v0);
  for (const u of us)
    for (const b of lines.u)
      if (Math.abs(b - middle) > 1)
        expect(Math.abs(u - b), `u ${u}`).toBeGreaterThan(half + l.half[0]);
  for (const v of vs)
    for (const b of lines.v)
      expect(Math.abs(v - b), `v ${v}`).toBeGreaterThan(half + l.half[1]);
});

test('a structure on a floor with a corridor is refused by name', () => {
  const b = campus.buildings.find((x) => x.id === 'F')!;
  expect(() =>
    generateInterior(b, campus.meta.defaults, 0, [], {
      floors: ['2'],
      size: 0.6,
      u: [0],
      v: [0],
    }),
  ).toThrow(/2 is not an open floor/);
});
