import {
  badmintonCourt,
  basketballCourt,
  cricketCourt,
  futsalCourt,
  tableCourt,
  toEdge,
  within,
} from '../../minigames/sports/courts';
import type { Court } from '../../minigames/sports/courts';
import { planOf } from '../../minigames/sports/equipment';
import { places } from '../../minigames/sports/stands';
import type { Sport } from '../../minigames/sports/stands';
import { yawTo } from '../../minigames/kit';
import { placeOf } from '../../minigames/places';
import type { MiniGameId } from '../../minigames/schema';
import type { Vec3 } from '../../minigames/types';
import { venueOf, venueLocal, venuePoint } from '../../minigames/venue';
import type { Venue } from '../../minigames/venue';
import { gameSpotsHere, minigameData } from '../../state/minigame-store';
import { taskData } from '../../state/task-store';
import { loadedCampus } from '../../world/campus';
import { interiorLayouts } from '../../world/interiors';
import { standingSpot } from '../../world/standing-spot';

// Where a match is played, and where those stand who look on or wait: outside
// the lines, beside the invented crowd (data/details/sports.json, `watch`),
// never on the ground. SharedGameHost brings them there.

export interface Place {
  position: Vec3;
  yaw: number;
}
export interface Ground {
  venue: Venue;
  middle: Vec3;
  /** Would somebody with his feet here stand in the way of those who play? */
  on(at: Vec3): boolean;
  /** Beside it, the best places first. */
  places: readonly Place[];
}

/** From one to the next, and to one of the crowd (m). */
const APART = 0.8,
  FROM_CROWD = 0.6;
/** So much of the ground outside the lines belongs to the match (m). */
const RUN_OFF = 0.7;
/** Behind the rope of the cricket ground (m). */
const BEHIND = 1.1;
/** A free place that lies farther than this from the wanted one is another place (m). */
const MOVED = 0.35;
const UP = 2;
/** From somebody on a team bench to where its roof is not in the way any more (m). */
const ROOF = 1.6;
/** Round a table: whose it is, and where the others stand (m). */
const AT_TABLE = 2.1,
  ROUND = [2.5, 3.2] as const;

const COURTS = {
  futsal: futsalCourt,
  basketball: basketballCourt,
  badminton: badmintonCourt,
  tabletennis: tableCourt,
  cricket: cricketCourt,
  // Flown over the same ground.
  kites: cricketCourt,
} as const;

/** The venue without a look at where the player is now. */
function venueFor(game: MiniGameId): Venue | undefined {
  const ref = minigameData().games.find((g) => g.id === game)?.venue;
  if (!ref) return undefined;
  if (ref.place) return placeOf(ref.place);
  const { campus } = loadedCampus;
  return venueOf(campus, interiorLayouts(campus), ref);
}

const far = (a: Vec3, b: Vec3) => Math.hypot(a[0] - b[0], a[2] - b[2]);

/** Those of the wanted places where one can stand, looking at `at`. */
function free(
  wanted: readonly Vec3[],
  look: (p: Vec3) => Vec3,
  crowd: readonly { x: number; z: number }[],
): Place[] {
  const out: Place[] = [];
  for (const w of wanted) {
    const position = standingSpot(loadedCampus.campus, w);
    if (!position || far(position, w) > MOVED) continue;
    if (Math.abs(position[1] - w[1]) > 0.6) continue;
    const [x, , z] = position;
    if (crowd.some((c) => Math.hypot(c.x - x, c.z - z) < FROM_CROWD)) continue;
    if (out.some((o) => far(o.position, position) < APART - 0.1)) continue;
    out.push({ position, yaw: yawTo(position, look(position)) });
  }
  return out;
}

/** 0, 0.8, −0.8, 1.6 … as far as `most`. */
const fromMiddle = (most: number) =>
  Array.from({ length: 2 * Math.floor(most / APART) + 1 }, (_, i) =>
    i % 2 ? ((i + 1) / 2) * APART : (-i / 2) * APART,
  );

/** Along both sides of a court, in the rows of the crowd. */
function besideCourt(sport: Sport, court: Court): Place[] {
  const crowd = places(sport, court);
  if (sport === 'cricket') {
    // Before the tent of the players, on both sides of their bench.
    const [, across] = planOf('cricket').tent!.at as [number, number];
    const wanted = fromMiddle(7.5)
      .filter((b) => Math.abs(b) > 2.6)
      .map((b) =>
        venuePoint(
          court,
          -court.length -
            toEdge(court, -court.length, across + b, -1, 0) -
            BEHIND,
          across + b,
        ),
      );
    return free(wanted, () => venuePoint(court, 0, 0), crowd);
  }
  const rows = { up: 0, down: 0 };
  for (const p of crowd) {
    if (p.seat !== undefined) continue;
    const [a, b] = venueLocal(court, [p.x, 0, p.z]);
    if (Math.abs(b) / court.width <= Math.abs(a) / court.length) continue;
    if (b > 0) rows.up ||= b;
    else rows.down ||= b;
  }
  // Not behind a team bench: its roof hides the match.
  const benches = crowd
    .filter((p) => p.seat !== undefined)
    .map((p) => venueLocal(court, [p.x, 0, p.z]));
  const hidden = (a: number, b: number) =>
    benches.some(
      ([x, y]) =>
        y * b > 0 && Math.abs(y) < Math.abs(b) && Math.abs(x - a) < ROOF,
    );
  const wanted = fromMiddle(court.length / 2 - 1).flatMap((a) =>
    [rows.up, rows.down].flatMap((b) =>
      b && !hidden(a, b) ? [venuePoint(court, a, b)] : [],
    ),
  );
  return free(
    wanted,
    (p) => venuePoint(court, venueLocal(court, p)[0] * 0.5, 0),
    crowd,
  );
}

function groundOf(game: MiniGameId): Ground | undefined {
  const venue = venueFor(game);
  if (!venue) return undefined;
  const level = (y: number) => Math.abs(y - venue.y) < UP;
  if (game in COURTS) {
    const sport = (game === 'kites' ? 'cricket' : game) as keyof typeof COURTS &
      Sport;
    const court = COURTS[sport](venue);
    const wide =
      game === 'tabletennis'
        ? // The room is the court; they play at the table in its middle.
          Math.min(...places(sport, court).flatMap((p) => across(court, p)))
        : court.width / 2 + RUN_OFF;
    return {
      venue,
      middle: venuePoint(court, 0, 0),
      places: besideCourt(sport, court),
      on: (at) => {
        if (!level(at[1])) return false;
        if (sport === 'cricket') return within(court, at[0], at[2]);
        const [a, b] = venueLocal(court, at);
        return (
          Math.abs(a) < court.length / 2 + RUN_OFF && Math.abs(b) < wide - 0.4
        );
      },
    };
  }
  if (game === 'streetcricket') {
    const court = { ...venue, edge: [] };
    const row = Math.min(
      ...places('streetcricket', court).flatMap((p) => across(court, p)),
    );
    return {
      venue,
      middle: venuePoint(court, 0, 0),
      places: besideCourt('streetcricket', court),
      on: (at) => {
        const [a, b] = venueLocal(venue, at);
        return (
          level(at[1]) &&
          Math.abs(a) < venue.length / 2 &&
          Math.abs(b) < row - 0.4
        );
      },
    };
  }
  // At a table: a ring of people round those who play.
  const spots = gameSpotsHere(taskData().fixtures).filter((s) => s.id === game);
  const [spot] = spots;
  if (!spot) return undefined;
  const wanted = ROUND.flatMap((r) =>
    Array.from({ length: 12 }, (_, i): Vec3 => {
      const a = (i * Math.PI) / 6;
      const [x, y, z] = spot.position;
      return [x + Math.cos(a) * r, y, z + Math.sin(a) * r];
    }),
  );
  return {
    venue,
    middle: spot.position,
    places: free(wanted, () => spot.position, []),
    on: (at) =>
      spots.some(
        ({ position: p }) =>
          Math.abs(at[1] - p[1]) < UP && far(at, p) < AT_TABLE,
      ),
  };
}
/** How far from the middle line somebody of the crowd stands. */
const across = (court: Court, p: { x: number; z: number; seat?: number }) =>
  p.seat === undefined ? [Math.abs(venueLocal(court, [p.x, 0, p.z])[1])] : [];

const grounds = new Map<MiniGameId, Ground | undefined>();
/** Undefined where everybody walks about, or has the game to himself. */
export function ground(game: MiniGameId): Ground | undefined {
  if (!grounds.has(game)) grounds.set(game, groundOf(game));
  return grounds.get(game);
}

/**
 * The place for the one with this number. `taken`: feet of the people who are
 * drawn now; nobody is put into another.
 */
export function placeBeside(
  { places: all }: Ground,
  index: number,
  taken: readonly Vec3[] = [],
): Place | undefined {
  for (let i = 0; i < all.length; i += 1) {
    const p = all[(index + i) % all.length]!;
    if (taken.every((t) => far(t, p.position) >= FROM_CROWD)) return p;
  }
  return all[index % all.length];
}
