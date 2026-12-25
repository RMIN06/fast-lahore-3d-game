import { arrivalAt } from '../../minigames/arrival';
import { matchesRoom } from '../../minigames/data';
import { yawTo } from '../../minigames/kit';
import { MINIGAMES } from '../../minigames/registry';
import type { MiniGameId } from '../../minigames/schema';
import type {
  RepairMode,
  RepairSession,
} from '../../minigames/bikerepair/game';
import type { RushMode, RushSession } from '../../minigames/chairush/game';
import type {
  ParkingMode,
  ParkingSession,
} from '../../minigames/parkingpuzzle/game';
import type { StreetSession } from '../../minigames/streetcricket/game';
import type { MiniGameContext, Session } from '../../minigames/types';
import { minigameData } from '../../state/minigame-store';
import { usePlayerStore } from '../../state/player-store';
import { useTaskStore } from '../../state/task-store';
import { pointInPolygon } from '../../systems/campus-geometry';
import { keepAside } from '../../systems/keep';
import { hash, rng } from '../../systems/npc';
import { venueAround, venueOf } from '../../minigames/venue';
import { loadedCampus } from '../../world/campus';
import { interiorLayouts } from '../../world/interiors';
import type { SharedContext } from '../contract';
import { placeRound } from './aside';
import { SharedEach } from './each';
import type { EachGame } from './each';
import { pointsIn } from './each-table';

// The games for one that friends play side by side, and where each of them stands.

/** Into the room of the host, if this game is played in such a room. */
const placeInRoom: EachGame['place'] = (ctx, index, host) => {
  const { campus } = loadedCampus;
  const layouts = interiorLayouts(campus);
  const { venue } = minigameData().games.find((g) => g.id === ctx.match.game)!;
  const rooms = layouts.flatMap((l) => l.floors.flatMap((f) => f.rooms));
  const room =
    rooms.find((r) => r.spaceId === host?.room && matchesRoom(venue, r)) ??
    rooms.find((r) => r.spaceId === ctx.venue.spaceId);
  if (!room) return undefined;
  const there = venueOf(campus, layouts, { space: room.spaceId });
  // Who sits in this room keeps the chair.
  if (useTaskStore.getState().seated?.spaceId === room.spaceId) return there;
  const door = arrivalAt(
    campus,
    layouts,
    { space: room.spaceId },
    room.anchor,
  )?.position;
  if (!door) return there;
  const position = placeRound(campus, door, index, ([x, , z]) =>
    pointInPolygon([x, z], room.polygon),
  );
  usePlayerStore
    .getState()
    .requestTeleport({ position, yaw: yawTo(position, room.anchor) });
  return there;
};

/** A game without a place of its own begins where the host stands. */
const placeAtHost: EachGame['place'] = (ctx, index, host) => {
  if (!host?.at) return undefined;
  if (ctx.match.host !== ctx.you)
    usePlayerStore.getState().requestTeleport({
      position: placeRound(loadedCampus.campus, host.at, index),
      yaw: ctx.player.yaw(),
    });
  return venueAround(host.at);
};

const same = (id: MiniGameId): EachGame['open'] =>
  async function open(ctx, mode) {
    return MINIGAMES[id].start(ctx, mode);
  };

/** Looks at the game each time before it is asked for its result: ten times a second. */
function watched(session: Session, look: () => void): Session {
  const result = session.result.bind(session);
  session.result = () => {
    look();
    return result();
  };
  return session;
}

/** A lesson ends with a card that offers another round: with friends it is over there. */
const once = (session: Session) =>
  watched(session, () => {
    const actions = session.hud().classroom?.card?.actions;
    if (actions?.some((a) => a.id === 'leave')) session.act?.('leave');
  });

const left = (most: number, used: number) => Math.max(0, most - used);

/** What only the finished game tells; before that nothing is won. */
const scored =
  (points: (score: Record<string, number>) => number) => (session: Session) =>
    points(session.result()?.score ?? {});

/** In the classroom of the host, everybody on his own chair: nobody sees the others. */
const lesson = (id: MiniGameId, limit: number): EachGame => ({
  open: same(id),
  place: placeInRoom,
  unit: 'points',
  hides: true,
  limit,
});

const GAMES: Partial<Record<MiniGameId, EachGame>> = {
  quiz: { open: same('quiz'), place: placeInRoom },
  labdebug: { open: same('labdebug'), place: placeInRoom },
  bookhunt: { open: same('bookhunt'), place: placeInRoom },
  // One class: 70 s, and three times a scolding.
  sneakphone: lesson('sneakphone', 150),
  // Fourteen sheets, and nobody is in a hurry.
  paperthrow: lesson('paperthrow', 240),
  presentation: lesson('presentation', 300),
  attendance: {
    open: same('attendance'),
    place: placeAtHost,
    // Whoever comes late is still before those who never come.
    points: scored(({ present = 0, spare = 0 }) =>
      present ? 100 + Math.max(0, spare) : 0,
    ),
    unit: 'points',
    limit: 240,
  },
  basketball: { open: same('basketball'), hides: true },
  raindash: {
    open: same('raindash'),
    // On the way the dry pages; there, always more than somebody on the way.
    points: (s) => {
      const { score } = s.result() ?? {};
      if (score) return score.points ?? 0;
      const pages = s.hud().world?.marks ?? [];
      return pages.filter((p) => p.state === 'on').length;
    },
    unit: 'points',
    limit: 180,
  },
  // Five places all over the campus, and nobody has to hurry.
  photohunt: {
    open: same('photohunt'),
    place: placeAtHost,
    unit: 'points',
    limit: 480,
  },
  // Three rounds of 2, 2.5 and 3 minutes at most.
  fogfriend: { open: same('fogfriend'), unit: 'points', limit: 500 },
  ghostrace: {
    open: same('ghostrace'),
    // A hundred for each ring, and ten for each second before the ghost goes home.
    points: (s) => {
      const { delta, time = 0 } = s.result()?.score ?? {};
      const rings = pointsIn(s.hud().world?.meters?.[0]?.note ?? '');
      return rings * 100 + (delta === undefined ? 0 : left(240, time) * 10);
    },
    unit: 'points',
    limit: 330,
  },
  afterdark: {
    open: same('afterdark'),
    // A hundred for each breaker; with all four, the time that is left as well.
    points: (s) => {
      const { time, mistakes = 0 } = s.result()?.score ?? {};
      const on = pointsIn(s.hud().score);
      return (
        on * 100 + (time === undefined ? 0 : left(600, time + 5 * mistakes))
      );
    },
    unit: 'points',
    limit: 660,
  },
  parkingpuzzle: {
    open: async (ctx, mode) => {
      const game = await import('../../minigames/parkingpuzzle/game');
      return new game.ParkingSession(ctx, mode as ParkingMode);
    },
    // One yard after the other until the time is over.
    points: (s) => (s as ParkingSession).solved.size,
    unit: 'yards',
    hides: true,
  },
  bikerepair: {
    open: async (ctx, mode) => {
      const game = await import('../../minigames/bikerepair/game');
      return new game.RepairSession(ctx, mode as RepairMode);
    },
    points: (s) => {
      const { round, phase } = s as RepairSession;
      const runs = phase === 'runs' || phase === 'end' ? 1 : 0;
      return s.result()?.score.repaired ?? round + runs;
    },
    unit: 'bikes',
    hides: true,
    limit: 420,
  },
  chairush: {
    open: async (ctx, mode) => {
      const game = await import('../../minigames/chairush/game');
      const rush = new game.RushSession(ctx, mode as RushMode);
      // One day for all: nobody goes on to the next, or tries again.
      return watched(rush, () => {
        if (rush.phase === 'evening') rush.phase = 'done';
      });
    },
    points: (s) => (s as RushSession).counter.income,
    unit: 'rupees',
    hides: true,
  },
  streetcricket: {
    open: async (ctx) => {
      const game = await import('../../minigames/streetcricket/game');
      return new game.StreetSession(ctx);
    },
    // The sign shows one round; the runs of all three count.
    points: (s) => (s as StreetSession).total,
    hides: true,
  },
};

export const EACH_GAMES = Object.keys(GAMES) as MiniGameId[];

/** The game for one, as fair for friends as it can be. */
async function begin(
  game: EachGame,
  ctx: SharedContext,
  { venue }: MiniGameContext,
  mode: string,
): Promise<Session> {
  const back = keepAside();
  try {
    const { seed } = ctx.match;
    const session = await game.open(
      // A plain object: some games hand on a copy of it.
      {
        ...ctx,
        venue,
        from: [venue.center[0], venue.y, venue.center[1]],
        luck: (what) => rng(hash(`${seed}:${what}`)),
      },
      mode,
    );
    const dispose = session.dispose.bind(session);
    session.dispose = () => {
      dispose();
      back();
    };
    return once(session);
  } catch (error) {
    back();
    throw error;
  }
}

export function startEach(ctx: SharedContext): Session {
  const game = GAMES[ctx.match.game as MiniGameId];
  if (!game) throw new Error(`"${ctx.match.game}" is not a game for each`);
  return new SharedEach(ctx, {
    ...game,
    open: (mine, mode) => begin(game, ctx, mine, mode),
  });
}
