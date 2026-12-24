import { BoxGeometry, PlaneGeometry } from 'three';
import { expect, test } from 'vitest';
import campusJson from '../../data/campus.json';
import { loadCampus } from '../world/campus-loader';
import { interiorLayouts } from '../world/interiors';
import { toWorld } from '../systems/interior';
import { flatOf, shownFloors } from './rooms-view';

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
