import { describe, expect, test } from 'vitest';
import campusJson from '../../data/campus.json';
import minigamesJson from '../../data/minigames.json';
import { pointInPolygon } from '../systems/campus-geometry';
import { campusFixtures, gamesTables } from '../systems/fixtures';
import { REACH } from '../systems/interaction';
import { loadCampus } from '../world/campus-loader';
import { interiorLayouts } from '../world/interiors';
import { arrivalAt, nearestRoom } from './arrival';
import { validateMinigames } from './data';
import { nearPlace } from './places';
import { gameSpots } from './spots';

const campus = loadCampus(campusJson, { mode: 'site-plan' }).campus;
const layouts = interiorLayouts(campus);
const { games } = validateMinigames(campus, layouts, minigamesJson).data!;
const spots = gameSpots(
  { games },
  campusFixtures(campus, layouts),
  gamesTables(campus, layouts),
);
/** Two far corners of the campus: the way there must not matter. */
const STARTS = [
  [0, 0, 0],
  [-120, 0, 90],
] as const;

describe('take me there', () => {
  for (const g of games.filter((x) => !x.venue.anywhere))
    test(`${g.title}: a free spot inside, looking at the place`, () => {
      for (const from of STARTS) {
        const spot = spots.find((s) => s.id === g.id)?.position;
        const at = arrivalAt(campus, layouts, g.venue, from, spot)!;
        expect(at).toBeDefined();
        const [x, y, z] = at.position;
        let middle: readonly number[];
        if (spot) {
          // Beside the table or counter, so that E starts the game at once.
          middle = spot;
          const d = Math.hypot(spot[0] - x, spot[2] - z);
          expect(d).toBeGreaterThan(0.7);
          expect(d).toBeLessThan(REACH);
          if (g.venue.place) expect(nearPlace(g.venue.place, x, z)).toBe(true);
        } else if (g.venue.area) {
          const p = campus.areas.find((a) => a.id === g.venue.area)!.polygon!;
          expect(pointInPolygon([x, z], p)).toBe(true);
          const n = p.length;
          middle = [
            p.reduce((s, q) => s + q[0], 0) / n,
            0,
            p.reduce((s, q) => s + q[1], 0) / n,
          ];
        } else {
          const { room } = nearestRoom(layouts, g.venue, from)!;
          expect(pointInPolygon([x, z], room.polygon)).toBe(true);
          expect(y).toBeCloseTo(room.anchor[1], 0);
          middle = room.anchor;
        }
        const dx = middle[0]! - x,
          dz = middle[2]! - z,
          d = Math.hypot(dx, dz);
        // Roughly ahead (corners of odd shapes differ a little).
        if (d > (spot ? 0 : 3))
          expect(
            (-Math.sin(at.yaw) * dx - Math.cos(at.yaw) * dz) / d,
          ).toBeGreaterThan(0.8);
      }
    });
  test('a kind of room means the nearest one', () => {
    const ref = { spaceKind: 'classroom' };
    const all = layouts.flatMap((l) =>
      l.floors.flatMap((f) => f.rooms.filter((r) => r.kind === 'classroom')),
    );
    const some = all[all.length - 1]!;
    expect(nearestRoom(layouts, ref, some.anchor)!.room.spaceId).toBe(
      some.spaceId,
    );
  });
});
