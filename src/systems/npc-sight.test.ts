import { expect, test } from 'vitest';
import campusJson from '../../data/campus.json';
import { loadCampus } from '../world/campus-loader';
import { interiorLayouts } from '../world/interiors';
import { toWorld } from './interior';
import type { Vec3 } from './npc';
import { outOfSight } from './npc-sight';

const campus = loadCampus(campusJson, { mode: 'site-plan' }).campus;
const layouts = interiorLayouts(campus);
const room = (id: string): Vec3 =>
  layouts
    .flatMap((l) => l.floors.flatMap((f) => f.rooms))
    .find((r) => r.spaceId === id)!.anchor;
const inC = { id: 'C', at: room('C-1-CS4') };

test('indoors, people on other floors and in other blocks are not drawn', () => {
  expect(outOfSight(layouts, inC, undefined, room('C-1-CS7'))).toBe(false);
  expect(outOfSight(layouts, inC, undefined, room('C-2-CS11'))).toBe(true);
  expect(outOfSight(layouts, inC, undefined, room('C-B1-CS16'))).toBe(true);
  expect(outOfSight(layouts, inC, undefined, room('F-1-CSOFFICE'))).toBe(true);
});

test('through a passage the same floor of the next block is seen', () => {
  const near = layouts
    .find((l) => l.buildingId === 'D')!
    .links.find((l) => l.id === 'c-d-1')!.position;
  const upstairs: Vec3 = [near[0], near[1] + 3.6, near[2]];
  expect(outOfSight(layouts, inC, 'D', near)).toBe(false);
  expect(outOfSight(layouts, inC, undefined, near)).toBe(true);
  expect(outOfSight(layouts, inC, 'D', upstairs)).toBe(true);
});

test('people outdoors are seen, and everybody is from outdoors', () => {
  expect(outOfSight(layouts, inC, undefined, [2, 0, 5])).toBe(false);
  const outside = { id: undefined, at: [2, 0, 5] as Vec3 };
  expect(outOfSight(layouts, outside, undefined, room('C-1-CS7'))).toBe(false);
});

test('in the hall one sees more floors', () => {
  const c = layouts.find((l) => l.buildingId === 'C')!,
    { u0, u1, v0, v1 } = c.hall;
  const [x, z] = toWorld(c.frame, (u0 + u1) / 2, (v0 + v1) / 2);
  const [first, second] = ['1', '2'].map((id): Vec3 => [
    x,
    c.floors.find((f) => f.floorId === id)!.base,
    z,
  ]);
  const viewer = { id: 'C', at: first! };
  expect(outOfSight(layouts, viewer, undefined, second!)).toBe(false);
});
