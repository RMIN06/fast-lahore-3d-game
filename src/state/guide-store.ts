import { create } from 'zustand';
import type { Point } from '../systems/guide';
import type { Arrival } from '../minigames/arrival';
import { arrivalAt } from '../minigames/arrival';
import type { MiniGameId } from '../minigames/schema';
import { MINIGAMES } from '../minigames/registry';
import { offeredAt } from '../minigames/spots';
import { departmentSpawn } from '../systems/campus-geometry';
import { loadedCampus } from '../world/campus';
import { interiorLayouts, outdoorGroundAt } from '../world/interiors';
import { useAppStore } from './app-store';
import {
  gameSpotsHere,
  minigameData,
  useMiniGameStore,
  venueHere,
} from './minigame-store';
import { usePlayerStore } from './player-store';
import { taskData, useTaskStore } from './task-store';

// "Take me there": the way to a game's place on the ground, or a short fade
// and you stand there. And what can be played where the player is now.

/** Ways on the walking map; src/game/Npcs.tsx lends it while the world stands. */
export const walkRef: {
  find?: ((from: Point, to: Point) => Point[] | undefined) | undefined;
} = {};

interface GuideState {
  /** Where the player is being led. */
  goal: (Arrival & { game?: MiniGameId; title: string }) | undefined;
  /** Metres left, and where to turn (radians, 0 is straight ahead). */
  metres: number;
  turn: number;
  /** The screen goes dark while the player is moved. */
  dark: boolean;
  /** Games at the place where the player stands, for "E – Play". */
  here: readonly MiniGameId[];
  showWay: (id: MiniGameId) => boolean;
  goNow: (id: MiniGameId) => boolean;
  /** To any place: the waypoint of the large map. */
  lead: (at: Arrival, title: string) => void;
  stop: () => void;
}

/** The result of the last game would cover "E – Play" at the next place. */
const putAway = () => useMiniGameStore.setState({ last: undefined });

const FADE_MS = 280;

/** Where to go for a game; games for the open air begin before the department. */
export function placeOf(id: MiniGameId): Arrival | undefined {
  const { campus } = loadedCampus;
  const { venue } = minigameData().games.find((g) => g.id === id)!;
  if (venue.anywhere) {
    const { position, yaw } = departmentSpawn(
      campus,
      useAppStore.getState().profile?.departmentId ?? '',
    );
    return {
      position: [position[0], outdoorGroundAt(...position), position[1]],
      yaw,
    };
  }
  return arrivalAt(
    campus,
    interiorLayouts(campus),
    venue,
    usePlayerStore.getState().position,
    gameSpotsHere(taskData().fixtures).find((s) => s.id === id)?.position,
  );
}

export const useGuideStore = create<GuideState>((set, get) => ({
  goal: undefined,
  metres: 0,
  turn: 0,
  dark: false,
  here: [],
  showWay: (id) => {
    const at = placeOf(id);
    if (!at) return false;
    putAway();
    set({ goal: { ...at, game: id, title: MINIGAMES[id].title }, metres: 0 });
    return true;
  },
  goNow: (id) => {
    const at = placeOf(id);
    if (!at || get().dark) return false;
    putAway();
    set({ dark: true, goal: undefined });
    setTimeout(() => {
      const task = useTaskStore.getState();
      if (task.seated) task.setSeated(undefined);
      usePlayerStore.getState().requestTeleport(at);
      setTimeout(() => {
        set({ dark: false });
        arrived(id);
      }, FADE_MS);
    }, FADE_MS);
    return true;
  },
  lead: (at, title) => {
    putAway();
    set({ goal: { ...at, title }, metres: 0 });
  },
  stop: () => set({ goal: undefined }),
}));

/** One line on arrival; games for anywhere start from the phone. */
export function arrived(id: MiniGameId) {
  const anywhere = minigameData().games.find((g) => g.id === id)?.venue
    .anywhere;
  useTaskStore
    .getState()
    .notify(
      anywhere
        ? `${MINIGAMES[id].title}: open your phone (P) and start it here.`
        : `You are there: ${MINIGAMES[id].title}.`,
    );
}

/** Games of this very place (not those that go anywhere), in the phone's order. */
export const gamesHere = (): MiniGameId[] => {
  const { position } = usePlayerStore.getState(),
    spots = gameSpotsHere(taskData().fixtures);
  return minigameData()
    .games.filter(
      (g) =>
        !g.venue.anywhere &&
        venueHere(g.id).venue &&
        offeredAt(g, spots, position),
    )
    .map((g) => g.id);
};

/** E at a venue: starts the game, or asks which one. False when there is none. */
export function playHere(): boolean {
  const here = gamesHere();
  const [first] = here;
  if (!first) return false;
  const [mode, more] = MINIGAMES[first].modes;
  if (here.length > 1 || more) useAppStore.getState().setOverlay('play');
  else useMiniGameStore.getState().start(first, mode!.id);
  return true;
}
