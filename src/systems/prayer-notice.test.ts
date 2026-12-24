import { describe, expect, test } from 'vitest';
import campusJson from '../../data/campus.json';
import { loadCampus } from '../world/campus-loader';
import { interiorLayouts } from '../world/interiors';
import { campusFixtures } from './fixtures';
import { prayerNotice } from './prayer-notice';

const campus = loadCampus(campusJson, { mode: 'site-plan' }).campus;
const layouts = interiorLayouts(campus);
const fixtures = campusFixtures(campus, layouts);
const world = { campus, layouts, fixtures };
const mat = (where: string) =>
  fixtures.find(
    (f) => f.kind === 'prayer' && (f.spaceId === where || f.areaId === where),
  )!;

describe('whose prayer place it is', () => {
  test.each(['F-2-GIRLSPRAYER', 'B-G-GIRLSCOMMON'])(
    '%s is for women; a man is shown the way to his',
    (where) => {
      expect(prayerNotice(world, mat(where), 'female')).toBeUndefined();
      expect(prayerNotice(world, mat(where), 'male')).toMatch(
        /^This prayer area is for the girls\. The nearest place for you: .+\.$/,
      );
    },
  );

  test('on the second floor of F both are next to each other', () => {
    expect(prayerNotice(world, mat('F-2-GIRLSPRAYER'), 'male')).toContain(
      'Boys Prayer Area, F block, 2nd floor',
    );
    expect(prayerNotice(world, mat('F-2-BOYSPRAYER'), 'female')).toContain(
      'Girls Prayer Area, F block, 2nd floor',
    );
  });

  test('one that lies on a landing is named with its floor', () => {
    expect(prayerNotice(world, mat('B-G-GIRLSCOMMON'), 'male')).toContain(
      'Boys Prayer Area 1, A block, 1st floor',
    );
  });

  test.each(['F-1-PRAYER', 'F-2-BOYSPRAYER', 'prayer-tree', 'masjid'])(
    '%s has the men’s rows; a woman is shown the way to hers',
    (where) => {
      expect(prayerNotice(world, mat(where), 'male')).toBeUndefined();
      expect(prayerNotice(world, mat(where), 'female')).toMatch(
        /^These are the men’s rows\. The nearest place for you: Girls .+\.$/,
      );
    },
  );

  test('every mat is for exactly one of the two, other things for both', () => {
    for (const f of fixtures) {
      const notes = (['male', 'female'] as const).map((b) =>
        prayerNotice(world, f, b),
      );
      expect(notes.filter(Boolean), f.id).toHaveLength(
        f.kind === 'prayer' ? 1 : 0,
      );
    }
  });
});
