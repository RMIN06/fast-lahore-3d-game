import { expect, test } from 'vitest';
import { loadedCampus } from '../world/campus';
import { interiorLayouts } from '../world/interiors';
import { campusFixtures } from './fixtures';
import { quietSeats } from './quiet-spot';

test('the quiet spot is a few benches beside the prayer place, never the mats', () => {
  const { campus } = loadedCampus;
  const fixtures = campusFixtures(campus, interiorLayouts(campus));
  const seats = quietSeats(campus, fixtures);
  expect(seats.size).toBeGreaterThan(0);
  expect(seats.size).toBeLessThan(6);
  for (const f of fixtures.filter((f) => seats.has(f.id))) {
    expect(f.kind).toBe('bench');
    expect(f.areaId).toBe('lawns-central');
  }
});
