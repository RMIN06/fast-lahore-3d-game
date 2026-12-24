import { expect, test } from 'vitest';
import campusJson from '../../data/campus.json';
import { loadCampus } from '../world/campus-loader';
import { interiorLayouts } from '../world/interiors';
import {
  lightAt,
  lightGroups,
  roomLevels,
  seenFromOutside,
} from './rooms-light';
import { planFloor } from './rooms-plan';

const campus = loadCampus(campusJson, { mode: 'site-plan' }).campus;
const floorLight = (building: string, floorId: string, id: string) => {
  const layout = interiorLayouts(campus).find(
    (l) => l.buildingId === building,
  )!;
  const cells = planFloor(
      layout,
      layout.floors.find((f) => f.floorId === floorId)!,
    ),
    groups = lightGroups(cells);
  const c = cells.find((x) => x.id === id)!;
  return {
    c,
    at: (u: number, v: number) =>
      lightAt(groups.get(c)!, u, c.y0, v, 0, 1, 0, [0, 0]),
  };
};

test('lamps reach the level asked for in the middle of a classroom', () => {
  const { c, at } = floorLight('C', '1', 'C-1-CS2');
  const mid = at((c.rect.u0 + c.rect.u1) / 2, (c.rect.v0 + c.rect.v1) / 2)[0];
  expect(mid).toBeGreaterThan(c.light.level * 0.85);
  expect(mid).toBeLessThan(c.light.level * 1.35);
  // Darker in the corner than in the middle.
  expect(at(c.rect.u0 + 0.05, c.rect.v0 + 0.05)[0]).toBeLessThan(mid * 0.85);
});

test('daylight is strong by the window and fades into the room; basements have none', () => {
  const { c, at } = floorLight('C', '1', 'C-1-CS2');
  const window = c.sides.v1.openings.find((o) => o.kind === 'window')!;
  const u = (window.a + window.b) / 2;
  const close = at(u, c.rect.v1 - 1)[1],
    far = at(u, c.rect.v0 + 0.5)[1];
  expect(close).toBeGreaterThan(far * 2);
  expect(far).toBeGreaterThan(0.02);
  const cellar = floorLight('C', 'B1', 'C-B1-CS15');
  expect(cellar.at(cellar.c.rect.u0 + 2, cellar.c.rect.v0 + 2)[1]).toBe(0);
});

test('every space on every floor is lit, and nothing burns out', () => {
  for (const layout of interiorLayouts(campus))
    for (const floor of layout.floors) {
      const cells = planFloor(layout, floor),
        groups = lightGroups(cells);
      for (const c of cells)
        for (const [fu, fv] of [
          [0.5, 0.5],
          [0.03, 0.03],
          [0.9, 0.2],
        ] as const) {
          const u = c.rect.u0 + (c.rect.u1 - c.rect.u0) * fu,
            v = c.rect.v0 + (c.rect.v1 - c.rect.v0) * fv;
          const [lamp, day] = lightAt(
            groups.get(c)!,
            u,
            c.y0,
            v,
            0,
            1,
            0,
            [0, 0],
          );
          expect(lamp, c.id).toBeGreaterThan(0.1);
          expect(lamp, c.id).toBeLessThan(1.3);
          expect(day, c.id).toBeGreaterThanOrEqual(0);
          expect(day, c.id).toBeLessThan(2.1);
        }
    }
});

test('halls look dark from outside by day, but not at their door and not at night', () => {
  const day = roomLevels(12 * 60).daytime,
    night = roomLevels(23 * 60).daytime;
  expect(seenFromOutside(1, day)).toBe(1);
  expect(seenFromOutside(20, day)).toBeLessThan(0.5);
  expect(seenFromOutside(20, day)).toBe(seenFromOutside(Infinity, day));
  expect(seenFromOutside(20, night)).toBeGreaterThan(0.9);
});

test('noon is bright from outside, night only from lamps', () => {
  const noon = roomLevels(12 * 60),
    night = roomLevels(23 * 60);
  expect(Math.min(...noon.day)).toBeGreaterThan(0.6);
  expect(Math.max(...noon.sun)).toBeGreaterThan(1);
  expect(Math.max(...night.day)).toBeLessThan(0.05);
  expect(Math.max(...night.sun)).toBe(0);
  expect(night.panel).toBeGreaterThan(0.5);
});
