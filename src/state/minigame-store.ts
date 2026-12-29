import { create } from 'zustand';
import minigamesJson from '../../data/minigames.json';
import { InputState } from '../systems/input-map';
import type { Noted } from '../systems/best-results';
import type { Rapier, World } from '../systems/physics';
import type { Pace } from '../systems/player-controller';
import { matchesRoom, validateMinigames } from '../minigames/data';
import { MINIGAMES } from '../minigames/registry';
import type { LeakReport } from '../minigames/runner';
import type { MiniGameId } from '../minigames/schema';
import type {
  GameCard,
  MiniGameHud,
  PlayerHandle,
  Session,
} from '../minigames/types';
import { nearPlace, placeOf } from '../minigames/places';
import { gameSpots } from '../minigames/spots';
import type { GameSpot } from '../minigames/spots';
import { venueAround, venueOf } from '../minigames/venue';
import type { Venue } from '../minigames/venue';
import { pointInPolygon } from '../systems/campus-geometry';
import { gamesTables } from '../systems/fixtures';
import type { Fixture } from '../systems/fixtures';
import { loadedCampus } from '../world/campus';
import { interiorLayouts } from '../world/interiors';
import { usePlayerStore } from './player-store';
import { useWorldStore } from './world-store';

// M11 mini-game state: which game runs, its HUD, and the last result with
// its leak report. Scores live here for the session only; the best results of
// the sports are kept by systems/best-results.ts.

/** One keyboard/mouse state shared by the player rig and mini-games. */
export const gameInput = new InputState();

/** Physics world and player handle, registered by the player rig. */
export const physicsRef: {
  current?: {
    R: Rapier;
    world: World;
    player: PlayerHandle;
    /** Furniture boxes in the world now. */
    furniture?: () => number;
  };
} = {};

/** The running session, for the buttons of the board games' panel. */
export const sessionRef: { current?: Session | undefined } = {};

const layouts = () => interiorLayouts(loadedCampus.campus);

let data: ReturnType<typeof validateMinigames>['data'];
export function minigameData() {
  if (data) return data;
  const result = validateMinigames(
    loadedCampus.campus,
    layouts(),
    minigamesJson,
  );
  if (result.issues.length || !result.data)
    throw new Error(
      `Invalid data/minigames.json:\n${result.issues.map((i) => `${i.path}: ${i.message}`).join('\n')}`,
    );
  return (data = result.data);
}

let spots: GameSpot[] | undefined;
/** Where pressing E starts a game. */
export const gameSpotsHere = (fixtures: readonly Fixture[]): GameSpot[] =>
  (spots ??= gameSpots(
    minigameData(),
    fixtures,
    gamesTables(loadedCampus.campus, layouts()),
  ));

/** The venue for a game where the player is now (or why not). */
export function venueHere(id: MiniGameId): { venue?: Venue; why: string } {
  const game = minigameData().games.find((g) => g.id === id)!;
  const { campus } = loadedCampus;
  const where = useWorldStore.getState().location;
  const { position } = usePlayerStore.getState();
  const [x, , z] = position;
  const v = game.venue;
  if (v.anywhere)
    return v.anywhere === 'outdoors' && where.buildingId
      ? { why: 'Go outside' }
      : { venue: venueAround(position), why: 'anywhere' };
  if (v.place) {
    const place = placeOf(v.place);
    return !where.buildingId && nearPlace(v.place, x, z)
      ? { venue: place, why: place.label }
      : { why: `Go to: ${place.label}` };
  }
  if (v.area) {
    const area = campus.areas.find((a) => a.id === v.area)!;
    const here =
      !where.buildingId && area.polygon && pointInPolygon([x, z], area.polygon);
    return here
      ? {
          venue: venueOf(campus, layouts(), { area: v.area })!,
          why: area.label,
        }
      : { why: `Go to: ${area.label}` };
  }
  const room = layouts()
    .flatMap((l) => l.floors.flatMap((f) => f.rooms))
    .find((r) => r.spaceId === where.spaceId);
  if (room && matchesRoom(v, room))
    return {
      venue: venueOf(campus, layouts(), { space: room.spaceId })!,
      why: room.name,
    };
  const label = v.space
    ? (layouts()
        .flatMap((l) => l.floors.flatMap((f) => f.rooms))
        .find((r) => r.spaceId === v.space)?.name ?? v.space)
    : v.namePattern
      ? 'a CS lab'
      : `a ${v.spaceKind?.replace('_', ' ')}`;
  return { why: `Go to: ${label}` };
}

/** In a room of friends a game that is started goes to them first (src/multiplayer): true when it did. */
export const friendsFirst: {
  current?: ((id: MiniGameId, mode: string) => boolean) | undefined;
} = {};

interface MiniGameState {
  active?: {
    id: MiniGameId;
    title: string;
    mode: string;
    freeMovement: boolean;
    ownsCamera: boolean;
    /** Speeds of the player in this game, if it has its own. */
    pace?: Pace | undefined;
    /** Where it was started, for "Start again". */
    venue: Venue;
    /** It has a start card, and so the Esc menu. */
    card: boolean;
  };
  /** The start card is open: the game waits. */
  card?: GameCard | undefined;
  /** The Esc menu is open: the game waits. */
  menu: boolean;
  hud?: MiniGameHud;
  /** Last finished or exited game. */
  last?: {
    id: MiniGameId;
    title: string;
    summary: string;
    finished: boolean;
    /** Set when the card offers another round. */
    mode?: string;
    /** The numbers behind the summary, for the card. */
    score?: Record<string, number>;
    details?: string[];
    /** The best of this sport so far, and whether this game made it. */
    best?: Noted;
    leaks?: LeakReport;
  };
  /** Set by the UI; the host starts or stops the session. */
  request?: { id: MiniGameId; mode: string; venue: Venue } | 'exit';
  start: (id: MiniGameId, mode: string) => string | undefined;
  exit: () => void;
  /** Start on the start card. */
  begin: () => void;
  openMenu: () => void;
  closeMenu: () => void;
  /** The same game from the beginning. */
  again: () => void;
  choose: (index: number) => void;
  /** A button of the board panel (`BoardHud.actions`). */
  act: (id: string) => void;
}

export const useMiniGameStore = create<MiniGameState>((set, get) => ({
  menu: false,
  start: (id, mode) => {
    if (friendsFirst.current?.(id, mode)) return undefined;
    const { venue, why } = venueHere(id);
    if (!venue) return why;
    set({ request: { id, mode, venue }, last: undefined });
    return undefined;
  },
  exit: () => set({ request: 'exit' }),
  begin: () => {
    gameInput.consume('interact');
    gameInput.consume('primary');
    gameInput.consume('jump');
    set({ card: undefined });
  },
  openMenu: () => {
    // A number typed in the game before must not answer the menu.
    for (const choice of ['choice1', 'choice2', 'choice3'] as const)
      gameInput.consume(choice);
    set({ menu: true });
  },
  closeMenu: () => set({ menu: false }),
  again: () => {
    const { active } = get();
    if (!active) return;
    const { id, mode, venue } = active;
    set({ request: { id, mode, venue }, menu: false, card: undefined });
  },
  choose: (index) => {
    gameInput.down(`Digit${index + 1}`);
    gameInput.up(`Digit${index + 1}`);
  },
  act: (id) => {
    const session = sessionRef.current;
    session?.act?.(id);
    if (session) set({ hud: session.hud() });
  },
}));

export const gameTitle = (id: MiniGameId) => MINIGAMES[id].title;
