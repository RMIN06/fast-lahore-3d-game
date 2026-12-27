import { expect, test } from 'vitest';
import campusJson from '../../data/campus.json';
import { planDay } from '../systems/npc';
import { loadCampus } from '../world/campus-loader';
import { interiorLayouts } from '../world/interiors';
import { spared } from './rules';

// Everybody of a whole week, in everything they do: who can be hit at all?

test('of all people of all days only men who study and do not pray or sit', () => {
  const campus = loadCampus(campusJson, { mode: 'site-plan' }).campus;
  const info = { campus, layouts: interiorLayouts(campus) };
  let can = 0,
    never = 0;
  for (let day = 0; day < 7; day += 1)
    for (const p of planDay(info, day))
      for (const a of p.activities) {
        const no = spared({
          body: p.body,
          archetype: p.archetype,
          sits: Boolean(a.sit),
          prays: a.kind === 'prayer',
        });
        const fair =
          p.body === 'male' &&
          p.archetype === 'student' &&
          !a.sit &&
          a.kind !== 'prayer';
        expect(no === undefined, `${p.id} ${a.kind}`).toBe(fair);
        if (no) never += 1;
        else can += 1;
      }
  expect(can).toBeGreaterThan(20);
  expect(never).toBeGreaterThan(can);
});
