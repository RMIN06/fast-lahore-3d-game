import type { Fixture, GamesTable, Vec3 } from '../systems/fixtures';
import type { MiniGameId, MiniGamesData, VenueRef } from './schema';
import { placeOf } from './places';

// Where E starts a game: a games table, a counter, or a spot in a place of its
// own. The positions come from the furniture and the details data.

export interface GameSpot {
  id: MiniGameId;
  verb: string;
  label: string;
  position: Vec3;
  /** Height of what one looks at. */
  height: number;
  /** Which way the furniture there is turned. */
  yaw: number;
}

type Spot = NonNullable<VenueRef['spot']>;

function position(
  venue: VenueRef,
  spot: Spot,
  fixtures: readonly Fixture[],
  tables: readonly GamesTable[],
): { at: Vec3; yaw: number } | undefined {
  if (venue.place) {
    const p = placeOf(venue.place);
    return {
      at: p.point(...(spot.at ?? [0, 0])),
      yaw: Math.atan2(-p.u[1], p.u[0]),
    };
  }
  if (spot.table !== undefined) {
    const t = tables.filter((x) => x.spaceId === venue.space)[spot.table];
    return t && { at: t.position, yaw: t.yaw };
  }
  if (spot.counter === undefined) return undefined;
  const c = fixtures.filter(
    (f) =>
      f.kind === 'counter' &&
      (venue.space ? f.spaceId === venue.space : f.areaId === venue.area),
  )[spot.counter];
  if (!c) return undefined;
  // To the side, along the counter.
  return {
    at: [
      c.position[0] + Math.cos(c.yaw) * spot.beside,
      c.position[1],
      c.position[2] - Math.sin(c.yaw) * spot.beside,
    ],
    yaw: c.yaw,
  };
}

export function gameSpots(
  data: Pick<MiniGamesData, 'games'>,
  fixtures: readonly Fixture[],
  tables: readonly GamesTable[],
): GameSpot[] {
  return data.games.flatMap(({ id, venue }) => {
    const { spot } = venue;
    if (!spot) return [];
    const found = position(venue, spot, fixtures, tables);
    if (!found) throw new Error(`data/minigames.json: no spot for "${id}"`);
    return [
      {
        id,
        verb: spot.verb,
        label: spot.label,
        position: found.at,
        yaw: found.yaw,
        height: spot.table === undefined ? 1 : 0.75,
      },
    ];
  });
}
