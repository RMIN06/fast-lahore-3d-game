import { expect, test } from 'vitest';
import campusJson from '../../data/campus.json';
import { toWorld } from '../systems/interior';
import { loadCampus } from '../world/campus-loader';
import { interiorLayouts } from '../world/interiors';
import { shownFloors } from './rooms-view';

const layouts = interiorLayouts(
  loadCampus(campusJson, { mode: 'site-plan' }).campus,
);
const D = layouts.find((l) => l.buildingId === 'D')!;
const seen = (floorId: string, u: number, v: number) => {
  const [x, z] = toWorld(D.frame, u, v),
    { base } = D.floors.find((f) => f.floorId === floorId)!;
  return [...shownFloors(D, { x, y: base + 1.6, z }, true).keys()];
};

test('openings above each other show the hall two floors away', () => {
  const u = (D.hall.u0 + D.hall.u1) / 2,
    v = D.hall.v0 + 0.5;
  expect(seen('2', u, v)).toEqual(expect.arrayContaining(['2', '1', 'G']));
  expect(seen('G', u, v)).toEqual(expect.arrayContaining(['G', '1', '2']));
});

test('in a room only its own floor shows', () => {
  const { rect: r } = D.floors.find((f) => f.floorId === '2')!.rooms[0]!;
  expect(seen('2', (r.u0 + r.u1) / 2, (r.v0 + r.v1) / 2)).toEqual(['2']);
});
