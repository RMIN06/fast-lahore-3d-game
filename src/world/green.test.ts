import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import type { Manifest } from '../realism/manifest';
import { dropsOf } from '../realism/litter';
import { PARTS } from '../realism/parts';
import { pointInPolygon } from '../systems/campus-geometry';
import type { Vec2 } from '../types/campus';
import { type GreenPlan, growGreen, toOutline, toSolid } from './green';
import { type GroundMap, groundTypeAt, HARD } from './ground-map';
import type { OutdoorData } from './outdoor';

const json = <T>(name: string) => JSON.parse(readFileSync(name, 'utf8')) as T;
const plan = json<GreenPlan>('data/details/green.json');
const outdoor = json<OutdoorData>('data/details/outdoor.json');
const ground = json<GroundMap>('data/details/ground.json');
const footprints = json<{ buildings: { footprint?: Vec2[] }[] }>(
  'data/campus.json',
).buildings.flatMap((b) => (b.footprint ? [b.footprint] : []));
const manifests = PARTS.map((p) => json<Manifest>(`public/world/${p}.json`));
const green = manifests.find((m) => m.part === 'green')!;
const others = manifests.filter((m) => m !== green);
const TREE = /^(shade|avenue|mango|pine|eucalyptus)$/;
const trees = green.plants.filter((p) => TREE.test(p.kind));

describe('the close-standing trees', () => {
  test('there are many, larger than the usual ones', () => {
    expect(trees.length).toBeGreaterThan(35);
    expect(trees.filter((t) => t.s! > 1.1).length).toBeGreaterThan(25);
  });
  test('no trunk stands on a path, in a wall, in a bench or in another trunk', () => {
    for (const t of green.plants) {
      expect(groundTypeAt(ground, t.x, t.z), `${t.x} ${t.z}`).not.toBe(HARD);
      for (const f of footprints) {
        expect(pointInPolygon([t.x, t.z], f)).toBe(false);
        expect(toOutline([t.x, t.z], f)).toBeGreaterThan(0.85);
      }
      for (const s of outdoor.solids)
        expect(toSolid([t.x, t.z], s), `${t.x} ${t.z}`).toBeGreaterThan(0.6);
    }
    const all = manifests
      .flatMap((m) => m.plants)
      .filter((p) => TREE.test(p.kind));
    for (const t of trees)
      for (const o of all)
        if (o.x !== t.x || o.z !== t.z)
          expect(Math.hypot(o.x - t.x, o.z - t.z)).toBeGreaterThan(plan.apart);
  });
  test('none stands on a game field', () => {
    const { areas } = json<{ areas: { id: string; polygon?: Vec2[] }[] }>(
      'data/campus.json',
    );
    const fields = areas.filter((a) =>
      /cricket|futsal|basketball|badminton|ground/.test(a.id),
    );
    expect(fields.length).toBeGreaterThan(2);
    for (const { polygon } of fields)
      for (const p of green.plants)
        expect(polygon && pointInPolygon([p.x, p.z], polygon)).not.toBe(true);
  });
  test('the same plan always gives the same trees, and the file is of today', () => {
    const grow = () =>
      growGreen(plan, { outdoor, ground, footprints, manifests: others });
    expect(grow()).toEqual(grow());
    expect(grow().length).toBe(green.plants.length);
  });
});

test('leaves lie under every tree, and more of them under a large one', () => {
  const [small, large] = dropsOf([
    { kind: 'mango', x: 1, z: 2, s: 1 },
    { kind: 'mango', x: 1, z: 2, s: 1.5 },
    { kind: 'rose', x: 0, z: 0 },
  ]);
  expect(large![2]).toBeCloseTo(small![2]! * 1.5);
  expect(dropsOf([{ kind: 'rose', x: 0, z: 0 }])).toEqual([]);
});

test('the car park is packed: two of three cars white, silver or black, a few red', () => {
  const cars = manifests
    .flatMap((m) => m.vehicles ?? [])
    .filter((v) => v.kind !== 'bike');
  const share = (names: string) =>
    cars.filter((c) => names.includes(c.colour)).length / cars.length;
  expect(cars.length).toBeGreaterThan(105);
  expect(share('white silver black')).toBeGreaterThan(0.66);
  expect(share('red')).toBeGreaterThan(0);
  expect(share('red')).toBeLessThan(0.1);
});
