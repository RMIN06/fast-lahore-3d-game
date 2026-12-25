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
import { gameSpots, nearestSpot, offeredAt } from './spots';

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

test('"E Play" shows at the place of a game, not all over the cafe or at the rail of the gym', () => {
  const game = (id: string) => games.find((g) => g.id === id)!;
  for (const [id, far] of [
    ['chairush', [143.6, 1.2, 204.6]],
    ['armwrestling', [102, 0, 120.3]],
  ] as const) {
    const g = game(id);
    expect(offeredAt(g, spots, [...far]), id).toBe(false);
    const at = nearestSpot(spots, g.id, [0, 0, 0])!.position;
    const there = arrivalAt(campus, layouts, g.venue, [0, 0, 0], at)!;
    expect(offeredAt(g, spots, there.position), id).toBe(true);
  }
  expect(offeredAt(game('futsal'), spots, [0, 0, 0])).toBe(true);
});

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
  test('a game at two tables: E works at both, and the nearer one is taken', () => {
    const mine = spots.filter((s) => s.id === 'carrom');
    expect(mine).toHaveLength(2);
    for (const { position } of mine) {
      const at = arrivalAt(
        campus,
        layouts,
        games.find((g) => g.id === 'carrom')!.venue,
        STARTS[0],
        position,
      )!.position;
      expect(Math.hypot(position[0] - at[0], position[2] - at[2])).toBeLessThan(
        REACH,
      );
      expect(nearestSpot(spots, 'carrom', at)!.position).toBe(position);
    }
    expect(nearestSpot(spots, 'futsal', [0, 0, 0])).toBeUndefined();
  });
  test('every games table of the Student Centre has a game', () => {
    const tables = gamesTables(campus, layouts).filter(
      (t) => t.spaceId === 'A-G-STUDENTCENTRE',
    );
    expect(tables.length).toBeGreaterThan(2);
    const taken = tables.map(
      (t) => spots.filter((s) => s.position === t.position).map((s) => s.id)[0],
    );
    expect(taken.sort()).toEqual(['carrom', 'carrom', 'chess']);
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
