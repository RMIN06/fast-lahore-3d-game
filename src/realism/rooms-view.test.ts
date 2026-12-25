import { BoxGeometry, PlaneGeometry } from 'three';
import { expect, test } from 'vitest';
import campusJson from '../../data/campus.json';
import { toWorld } from '../systems/interior';
import { loadCampus } from '../world/campus-loader';
import { interiorLayouts } from '../world/interiors';
import { flatOf, shownFloors } from './rooms-view';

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

test('rooms of the next floor are drawn only where an opening leads to it', () => {
  const { campus } = loadCampus(campusJson, { mode: 'site-plan' });
  const F = interiorLayouts(campus).find((l) => l.buildingId === 'F')!;
  const seen = (id: string) => {
    const { base } = F.floors.find((f) => f.floorId === id)!;
    const [x, z] = toWorld(F.frame, 57, -21);
    const shown = shownFloors(F, { x, y: base + 1.6, z }, true);
    return [...shown].filter(([, s]) => s.rooms).map(([k]) => k);
  };
  // The openings are in the floor of storey 1.
  expect(new Set(F.voids.map((v) => v.floorId))).toEqual(new Set(['1']));
  expect(seen('1')).not.toContain('2');
  expect(seen('2')).toEqual(['2']);
});

test('floors and ceilings are known by the way they face; steps are neither', () => {
  const floor = new PlaneGeometry(4, 4)
      .rotateX(-Math.PI / 2)
      .translate(0, 5, 0),
    ceiling = new PlaneGeometry(4, 4).rotateX(Math.PI / 2).translate(0, 8, 0);
  expect(flatOf(floor)).toEqual({ up: true, y: 5 });
  expect(flatOf(ceiling)).toEqual({ up: false, y: 8 });
  expect(flatOf(new BoxGeometry(1, 1, 1))).toBeUndefined();
});
