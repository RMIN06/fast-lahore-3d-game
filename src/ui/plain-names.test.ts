import { expect, test } from 'vitest';
import places from '../../data/details/places.json';
import { campusFixtures } from '../systems/fixtures';
import { loadedCampus } from '../world/campus';
import { interiorLayouts } from '../world/interiors';
import { plainNames } from './plain-names';

const { campus } = loadedCampus;

test('lines made from the map data use the names on the place signs', () => {
  expect(plainNames('Bench (Central lawns (between A, C, D))')).toBe(
    'Bench (CBD gardens)',
  );
  expect(plainNames('Go to: Cricket Ground')).toBe('Go to: F-Block ground');
  expect(plainNames('Door · F201')).toBe('Door · F201');
});

test('no outdoor thing you can use shows a note of the map makers', () => {
  const labels = campusFixtures(campus, interiorLayouts(campus))
    .filter((f) => f.areaId)
    .map((f) => plainNames(f.label));
  expect(labels.length).toBeGreaterThan(20);
  for (const label of labels)
    expect(label).not.toMatch(/between|below|surface|under the|New \(/);
});

test('every area that has a name on the large map is in places.json', () => {
  for (const { id, kind } of campus.areas)
    if (kind !== 'path' && kind !== 'water_feature')
      expect(Object.keys(places.areas)).toContain(id);
});
