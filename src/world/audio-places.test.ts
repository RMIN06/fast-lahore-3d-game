import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import campusJson from '../../data/campus.json';
import type { Manifest } from '../realism/manifest';
import { pointInPolygon } from '../systems/campus-geometry';
import type { Vec2 } from '../types/campus';
import { buildPlaces, groundOf, lineDistance, whereIs } from './audio-places';
import { loadCampus } from './campus-loader';
import { interiorLayouts } from './interiors';

const campus = loadCampus(campusJson, { mode: 'site-plan' }).campus;
const layouts = interiorLayouts(campus);
const manifests = ['north', 'courtyard'].map(
  (n) => JSON.parse(readFileSync(`public/world/${n}.json`, 'utf8')) as Manifest,
);
const places = buildPlaces(campus, layouts, manifests);
const wall = campus.boundary.polygon as Vec2[];
const inside = (s: { x: number; z: number }) =>
  pointInPolygon([s.x, s.z], wall);

test('water sounds sit on the pools of the models', () => {
  const pools = manifests.flatMap((m) => m.pools).filter((p) => p.jets?.length);
  expect(places.waters).toHaveLength(pools.length);
  places.waters.forEach((w, i) =>
    expect(pointInPolygon([w.x, w.z], pools[i]!.polygon)).toBe(true),
  );
  expect(places.waters.some((w) => w.kind === 'fountain')).toBe(true);
  expect(places.waters.some((w) => w.kind === 'jets')).toBe(true);
});

test('the street runs outside the wall, past the main gate', () => {
  const { from, to } = places.road;
  const gate = campus.gates.find((g) => g.id === campus.meta.origin)!.position!;
  const { distance, along } = lineDistance(gate, from, to);
  expect(distance).toBeGreaterThan(4);
  expect(distance).toBeLessThan(15);
  const l = Math.hypot(to[0] - from[0], to[1] - from[1]);
  const at = {
    x: from[0] + ((to[0] - from[0]) * along) / l,
    z: from[1] + ((to[1] - from[1]) * along) / l,
  };
  expect(inside(at)).toBe(false);
});

test('people talk where the tables and seats are', () => {
  const open = places.crowds.find((c) => c.id === 'new-cafe')!;
  expect(open.tables.length).toBeGreaterThan(5);
  expect(open.counters).toHaveLength(4);
  expect([...open.tables, ...open.counters].every(inside)).toBe(true);
  expect(
    [...open.tables, ...open.counters].every(
      (t) => Math.hypot(t.x - open.x, t.z - open.z) < 25,
    ),
  ).toBe(true);
  const f = places.crowds.find((c) => c.buildingId === 'F')!;
  expect(f.kind).toBe('cafe');
  for (const t of [...f.tables, ...f.counters])
    expect(whereIs(places, layouts, t.x, t.y, t.z).room?.kind).toBe('cafe');
});

test('trees, courts and machines are on the campus', () => {
  expect(places.trees.length).toBeGreaterThan(100);
  expect(places.trees.every((t) => inside(t) && t.y > 2)).toBe(true);
  expect(places.edges.every(inside)).toBe(true);
  expect(places.courts.map((c) => c.sport).sort()).toEqual([
    'badminton',
    'basketball',
    'cricket',
    'futsal',
  ]);
  expect(places.hums.filter((h) => h.spaceId).length).toBeGreaterThan(20);
  for (const h of places.hums.filter((x) => x.spaceId))
    expect(whereIs(places, layouts, h.x, h.y - 1, h.z).room?.spaceId).toBe(
      h.spaceId,
    );
});

test('whereIs tells rooms, corridors, stairs and the open air apart', () => {
  for (const l of layouts) {
    const f = l.floors.find((x) => x.corridors && x.rooms.length);
    if (!f) continue;
    const r = f.rooms[0]!;
    const w = whereIs(
      places,
      layouts,
      r.anchor[0],
      r.anchor[1] + 1,
      r.anchor[2],
    );
    expect(w.room?.spaceId).toBe(r.spaceId);
    expect(w.floorId).toBe(f.floorId);
  }
  const g = campus.gates.find((x) => x.id === campus.meta.origin)!.position!;
  expect(whereIs(places, layouts, g[0], 1, g[1]).layout).toBeUndefined();
});

test('the drawn lawns are grass', () => {
  const lawn = places.lawns.reduce((a, b) => (a.length > b.length ? a : b));
  const x = lawn.reduce((s, p) => s + p[0], 0) / lawn.length,
    z = lawn.reduce((s, p) => s + p[1], 0) / lawn.length;
  if (pointInPolygon([x, z], lawn)) expect(groundOf(places, x, z)).toBe('lawn');
  expect(groundOf(places, wall[0]![0] - 50, wall[0]![1])).toBeUndefined();
});
