import { arrivalAt } from '../../minigames/arrival';
import { matchesRoom } from '../../minigames/data';
import { yawTo } from '../../minigames/kit';
import { MINIGAMES } from '../../minigames/registry';
import type { MiniGameId } from '../../minigames/schema';
import type { StreetSession } from '../../minigames/streetcricket/game';
import type { Session, Vec3 } from '../../minigames/types';
import { minigameData } from '../../state/minigame-store';
import { usePlayerStore } from '../../state/player-store';
import { useTaskStore } from '../../state/task-store';
import { pointInPolygon } from '../../systems/campus-geometry';
import type { Campus } from '../../types/campus';
import { loadedCampus } from '../../world/campus';
import { interiorLayouts } from '../../world/interiors';
import { standingSpot } from '../../world/standing-spot';
import type { SharedContext } from '../contract';
import { SharedEach } from './each';
import type { EachGame } from './each';

// The games for one that friends play side by side, and where each of them stands.

/** Nobody stands closer to a friend than this (m). */
const APART = 1.3;

/** The place of the player with this number round the first one; the same on every computer. */
export function placeRound(
  campus: Campus,
  first: Vec3,
  index: number,
  allowed: (at: Vec3) => boolean = () => true,
): Vec3 {
  const places: Vec3[] = [first];
  for (let ring = 1; ring <= 4 && places.length <= index; ring += 1)
    for (let i = 0; i < 8 && places.length <= index; i += 1) {
      const a = (i * Math.PI) / 4;
      const free = standingSpot(campus, [
        first[0] + Math.cos(a) * ring * APART,
        first[1],
        first[2] + Math.sin(a) * ring * APART,
      ]);
      if (
        free &&
        allowed(free) &&
        places.every(
          (p) => Math.hypot(p[0] - free[0], p[2] - free[2]) > APART - 0.1,
        )
      )
        places.push(free);
    }
  return places[index] ?? first;
}

/** Into the room of the host, if this game is played in such a room. */
function placeInRoom(ctx: SharedContext, index: number, wish?: string) {
  const { campus } = loadedCampus;
  const layouts = interiorLayouts(campus);
  const { venue } = minigameData().games.find((g) => g.id === ctx.match.game)!;
  const rooms = layouts.flatMap((l) => l.floors.flatMap((f) => f.rooms));
  const room =
    rooms.find((r) => r.spaceId === wish && matchesRoom(venue, r)) ??
    rooms.find((r) => r.spaceId === ctx.venue.spaceId);
  if (!room) return;
  // Who sits in this room keeps the chair.
  if (useTaskStore.getState().seated?.spaceId === room.spaceId) return;
  const door = arrivalAt(
    campus,
    layouts,
    { space: room.spaceId },
    room.anchor,
  )?.position;
  if (!door) return;
  const position = placeRound(campus, door, index, ([x, , z]) =>
    pointInPolygon([x, z], room.polygon),
  );
  usePlayerStore
    .getState()
    .requestTeleport({ position, yaw: yawTo(position, room.anchor) });
}

/** After a game that had put everybody on the same spot. */
function placeAside(ctx: SharedContext, index: number) {
  usePlayerStore.getState().requestTeleport({
    position: placeRound(loadedCampus.campus, ctx.player.feet(), index),
    yaw: ctx.player.yaw(),
  });
}

const same = (id: MiniGameId): EachGame['open'] =>
  async function open(ctx, mode) {
    return MINIGAMES[id].start(ctx, mode);
  };

const GAMES: Partial<Record<MiniGameId, EachGame>> = {
  quiz: { open: same('quiz'), place: placeInRoom },
  labdebug: { open: same('labdebug'), place: placeInRoom },
  bookhunt: { open: same('bookhunt'), place: placeInRoom },
  basketball: { open: same('basketball'), place: placeAside, hides: true },
  streetcricket: {
    open: async (ctx) => {
      const game = await import('../../minigames/streetcricket/game');
      return new game.StreetSession(ctx);
    },
    // The sign shows one round; the runs of all three count.
    points: (s) => (s as StreetSession).total,
    place: placeAside,
    hides: true,
  },
};

export function startEach(ctx: SharedContext): Session {
  const game = GAMES[ctx.match.game as MiniGameId];
  if (!game) throw new Error(`"${ctx.match.game}" is not a game for each`);
  return new SharedEach(ctx, game);
}
