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

/** One place for most games, one per table where a game has several. */
function positions(
  venue: VenueRef,
  spot: Spot,
  fixtures: readonly Fixture[],
  tables: readonly GamesTable[],
): ({ at: Vec3; yaw: number } | undefined)[] {
  if (venue.place) {
    const p = placeOf(venue.place);
    return [
      {
        at: p.point(...(spot.at ?? [0, 0])),
        yaw: Math.atan2(-p.u[1], p.u[0]),
      },
    ];
  }
  if (spot.table !== undefined) {
    const here = tables.filter((x) => x.spaceId === venue.space);
    return [spot.table, ...(spot.also ?? [])].map((i) => {
      const t = here[i];
      return t && { at: t.position, yaw: t.yaw };
    });
  }
  if (spot.counter === undefined) return [];
  const c = fixtures.filter(
    (f) =>
      f.kind === 'counter' &&
      (venue.space ? f.spaceId === venue.space : f.areaId === venue.area),
  )[spot.counter];
  if (!c) return [];
  // To the side, along the counter.
  return [
    {
      at: [
        c.position[0] + Math.cos(c.yaw) * spot.beside,
        c.position[1],
        c.position[2] - Math.sin(c.yaw) * spot.beside,
      ],
      yaw: c.yaw,
    },
  ];
}

export function gameSpots(
  data: Pick<MiniGamesData, 'games'>,
  fixtures: readonly Fixture[],
  tables: readonly GamesTable[],
): GameSpot[] {
  return data.games.flatMap(({ id, venue }) => {
    const { spot } = venue;
    if (!spot) return [];
    const found = positions(venue, spot, fixtures, tables);
    if (!found.length) found.push(undefined);
    return found.map((p) => {
      if (!p) throw new Error(`data/minigames.json: no spot for "${id}"`);
      return {
        id,
        verb: spot.verb,
        label: spot.label,
        position: p.at,
        yaw: p.yaw,
        height: spot.table === undefined ? 1 : 0.75,
      };
    });
  });
}

/** Is a point near enough for "E Play"? A game without a limit is offered all over its room or place. */
export function offeredAt(
  { id, venue }: MiniGamesData['games'][number],
  spots: readonly GameSpot[],
  at: Vec3,
): boolean {
  const within = venue.spot?.within,
    spot = within && nearestSpot(spots, id, at);
  return (
    !spot ||
    Math.hypot(spot.position[0] - at[0], spot.position[2] - at[2]) < within
  );
}

/** The place of a game nearest to a point: a game can wait at two tables. */
export function nearestSpot(
  spots: readonly GameSpot[],
  id: MiniGameId,
  [x, , z]: Vec3,
): GameSpot | undefined {
  const far = ({ position: p }: GameSpot) => Math.hypot(p[0] - x, p[2] - z);
  return spots.filter((s) => s.id === id).sort((a, b) => far(a) - far(b))[0];
}
