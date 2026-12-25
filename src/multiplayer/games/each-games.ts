import { arrivalAt } from '../../minigames/arrival';
import { matchesRoom } from '../../minigames/data';
import { yawTo } from '../../minigames/kit';
import { MINIGAMES } from '../../minigames/registry';
import type { MiniGameId } from '../../minigames/schema';
import type { StreetSession } from '../../minigames/streetcricket/game';
import type { Session } from '../../minigames/types';
import { minigameData } from '../../state/minigame-store';
import { usePlayerStore } from '../../state/player-store';
import { useTaskStore } from '../../state/task-store';
import { pointInPolygon } from '../../systems/campus-geometry';
import { venueAround, venueOf } from '../../minigames/venue';
import { loadedCampus } from '../../world/campus';
import { interiorLayouts } from '../../world/interiors';
import type { SharedContext } from '../contract';
import { placeRound } from './aside';
import { SharedEach } from './each';
import type { EachGame } from './each';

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

const GAMES: Partial<Record<MiniGameId, EachGame>> = {
  quiz: { open: same('quiz'), place: placeInRoom },
  labdebug: { open: same('labdebug'), place: placeInRoom },
  bookhunt: { open: same('bookhunt'), place: placeInRoom },
  basketball: { open: same('basketball'), hides: true },
  raindash: { open: same('raindash'), place: placeAtHost, unit: 'points' },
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

export function startEach(ctx: SharedContext): Session {
  const game = GAMES[ctx.match.game as MiniGameId];
  if (!game) throw new Error(`"${ctx.match.game}" is not a game for each`);
  return new SharedEach(ctx, game);
}
