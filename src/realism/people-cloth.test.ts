import { beforeAll, describe, expect, test } from 'vitest';
import { Inspector, Mannequin, MOMENTS, VIEWS } from '../dev/people/cloth';
import { onMat, PEOPLE, VEILED } from './people';
import type { PersonAsset, PersonId } from './people';
import type { ClipSet } from './people-clips';
import {
  installStandIns,
  openBodies,
  personFile,
  realClips,
} from './people-fixture';
import { parseSocks, parseVeils, withoutShoes } from './people-socks';

// Nothing worn or grown underneath may come through the clothes: every person in
// every kind of movement, in all positions of the prayer and with raised arms,
// seen from many sides (src/dev/people/cloth.ts). Numbers are square centimetres.
// Pictures and the full table: scripts/people-cloth.mjs.

let clips: ClipSet;
let open: (id: PersonId) => PersonAsset;
beforeAll(async () => {
  clips = realClips();
  installStandIns(clips);
  open = await openBodies(clips);
});
/**
 * At most this much in one position, and on average (cm², out of about 6000 of a
 * person): near, and for the coarser body that is drawn further away. Before the
 * clothes were rebuilt the averages were up to 91 and 81.
 */
const LIMITS = [
  { worst: 20, mean: 3.5 },
  { worst: 25, mean: 6 },
];
const IDS = Object.keys(PEOPLE) as PersonId[];
/** Half of the views are enough to notice a fault. */
const SIDES = VIEWS.filter((_, i) => i % 2 === 0);

test('while praying, hems lie on the mat instead of hanging through it', () => {
  for (const y of [0.05, 0.4, 1.7]) expect(onMat(y)).toBe(y);
  // Folds that were above each other still are.
  const low = [-0.2, -0.1, -0.02, 0, 0.01].map(onMat);
  expect(low[0]).toBeGreaterThanOrEqual(0.015);
  expect(low[4]).toBeLessThan(0.021);
  low.slice(1).forEach((y, i) => expect(y).toBeGreaterThan(low[i]!));
  const who = new Mannequin('student_m3', open('student_m3'), clips);
  const { data } = (who.rig as unknown as { bones: { data: Float32Array } })
    .bones;
  // Only on the mat: feet on steps and slopes stay as they are.
  expect(data[15 * 16 * 4 + 3]).toBe(0);
  who.rig.dispose();
});

describe('clothes stay on', () => {
  test.each(IDS)(
    '%s, near and further away',
    (id) => {
      const who = new Mannequin(id, open(id), clips);
      for (const [level, { worst, mean }] of LIMITS.entries()) {
        const inspector = new Inspector(who, level);
        let sum = 0;
        for (const moment of MOMENTS) {
          const { through, bare } = inspector.count(moment, SIDES);
          sum += through + bare;
          expect
            .soft(through + bare, `${moment.name}, level ${level}`)
            .toBeLessThan(worst);
        }
        expect(sum / MOMENTS.length, `mean, level ${level}`).toBeLessThan(mean);
      }
      who.rig.dispose();
    },
    150_000,
  );

  test.each([...VEILED])('%s with a dupatta over the head to pray', (id) => {
    const { names } = clips.skeleton;
    const body = open(id);
    const covered = withoutShoes(
      body,
      parseSocks(personFile('socks'), names).get(id)!,
      parseVeils(personFile('veils'), names).get(id),
    );
    const who = new Mannequin(id, { ...body, ...covered }, clips);
    const inspector = new Inspector(who, 0);
    for (const moment of MOMENTS.filter((m) => m.clip === 'Pray')) {
      const { through, bare } = inspector.count(moment, SIDES);
      expect(through + bare, moment.name).toBeLessThan(LIMITS[0]!.worst);
    }
    who.rig.dispose();
  });
});
