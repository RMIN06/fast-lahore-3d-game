import { create } from 'zustand';
import {
  DEFAULT_SETTINGS,
  NEW_PLAYER_SETTINGS,
  deleteSave,
  readSave,
  readSettings,
  writeSave,
} from '../systems/save';
import type {
  LoadResult,
  Profile,
  SaveGame,
  SaveStorage,
  Settings,
} from '../systems/save';
import { departmentSpawn } from '../systems/campus-geometry';
import { outdoorGroundAt } from '../world/interiors';
import { standingSpot } from '../world/standing-spot';
import { FIRST_START, START } from '../systems/time';
import { loadedCampus } from '../world/campus';
import { gameClock, heldTime, useClockStore } from './clock-store';
import { openingWaits, useOpeningStore } from '../opening/store';
import { usePlayerStore } from './player-store';

// App flow (PRD §5): Title → Register → Game, with Continue from a local save.

export type Screen = 'title' | 'register' | 'game';
export type Overlay =
  | 'pause'
  | 'settings'
  | 'phone'
  | 'map'
  | 'time'
  | 'dialogue'
  | 'controls'
  | 'mystery'
  | 'play'
  | 'wasted'
  | 'accident'
  | null;

export interface Spawn {
  position: [number, number, number];
  yaw: number;
}

/** localStorage when available (private mode or tests may block it). */
export const browserStorage = (): SaveStorage | undefined => {
  try {
    return window.localStorage;
  } catch {
    return undefined;
  }
};

const SETTINGS_KEY = 'fast-lahore.settings.v1';
const hasStoredSettings = () => {
  try {
    return Boolean(browserStorage()?.getItem(SETTINGS_KEY));
  } catch {
    return false;
  }
};
const earlierSave = () => {
  try {
    const storage = browserStorage();
    return storage && readSave(storage);
  } catch {
    return undefined;
  }
};
const loadSettings = (): Settings => {
  try {
    const text = browserStorage()?.getItem(SETTINGS_KEY);
    if (text) return readSettings(JSON.parse(text));
  } catch {
    // Fall back to defaults on unreadable settings.
    return DEFAULT_SETTINGS;
  }
  const save = earlierSave();
  if (!save) return NEW_PLAYER_SETTINGS;
  // Somebody who has played before keeps the clock of the saved game.
  const clock = save.ok ? save.save.settings.clock : undefined;
  return { ...DEFAULT_SETTINGS, clock: clock ?? 'lahore' };
};
/** Nothing of an earlier visit when the page was opened: a new student. */
const newcomer = !hasStoredSettings() && !earlierSave();
/** Their first game: by day, among people, with one goal. */
const firstVisit = () => newcomer && openingWaits();

interface AppState {
  screen: Screen;
  overlay: Overlay;
  profile?: Profile;
  settings: Settings;
  spawn?: Spawn;
  /** Last save attempt/result shown in the pause menu and title. */
  saveMessage?: string;
  /** Session counter so the 3D world remounts for each new game/continue. */
  session: number;
  setScreen: (screen: Screen) => void;
  setOverlay: (overlay: Overlay) => void;
  setSettings: (settings: Partial<Settings>) => void;
  peekSave: () => LoadResult | undefined;
  startNewGame: (profile: Profile) => void;
  continueGame: () => boolean;
  /** Builds the 3D world again around the player, who stays where they are. */
  rebuildWorld: () => void;
  saveNow: () => boolean;
  exitToTitle: () => void;
  /** Sets the clock to the day a new game would begin, so that it can be planned. */
  expectGame: () => void;
}

const snapshotSave = (profile: Profile, settings: Settings): SaveGame => {
  const player = usePlayerStore.getState();
  const { day, minutes } = heldTime.current ?? gameClock;
  return {
    version: 2,
    profile,
    position: {
      x: player.position[0],
      y: player.position[1], // below 0 in basements
      z: player.position[2],
      yaw: player.yaw,
    },
    time: { day, minutes },
    settings,
    savedAt: new Date().toISOString(),
  };
};

/** Menus that stop the game time while they are open. */
export const PAUSING: Overlay[] = [
  'pause',
  'settings',
  'controls',
  'wasted',
  'accident',
];

/** The clock the player chose; everything but the fast day shows Lahore time. */
const applyClock = (settings: Settings) =>
  useClockStore.getState().setLive(settings.clock !== 'fast');

export const useAppStore = create<AppState>((set, get) => ({
  screen: 'title',
  overlay: null,
  settings: loadSettings(),
  session: 0,
  setScreen: (screen) => set({ screen }),
  setOverlay: (overlay) => set({ overlay }),
  setSettings: (partial) => {
    const settings = { ...get().settings, ...partial };
    const clock = settings.clock !== get().settings.clock;
    set({ settings });
    // In the game a fast day goes on from the hour it is.
    if (clock && get().screen === 'game') applyClock(settings);
    try {
      browserStorage()?.setItem(SETTINGS_KEY, JSON.stringify(settings));
    } catch {
      // Settings still apply for this session.
    }
  },
  peekSave: () => {
    const storage = browserStorage();
    return storage ? readSave(storage) : undefined;
  },
  startNewGame: (profile) => {
    const spawn = departmentSpawn(loadedCampus.campus, profile.departmentId);
    const position: [number, number, number] = [
      spawn.position[0],
      outdoorGroundAt(...spawn.position),
      spawn.position[1],
    ];
    const first = firstVisit();
    // The start is in front of the door. A new student looks the other way, at the people.
    const yaw = first ? spawn.yaw + Math.PI : spawn.yaw;
    const start = first ? FIRST_START : START;
    gameClock.setDay(start.day);
    gameClock.setTime(start.minutes);
    gameClock.setSpeed(1);
    gameClock.paused = false;
    applyClock(get().settings);
    usePlayerStore.getState().publish({
      position,
      yaw,
      grounded: false,
      sprinting: false,
    });
    usePlayerStore.getState().setMode('first');
    useOpeningStore.getState().end();
    set((s) => ({
      profile,
      spawn: {
        position,
        yaw,
      },
      screen: 'game',
      overlay: null,
      session: s.session + 1,
    }));
    get().saveNow();
    // A new student first sees who is missing in class (src/opening).
    if (first) useOpeningStore.getState().begin();
  },
  continueGame: () => {
    const result = get().peekSave();
    if (!result?.ok) {
      set({ saveMessage: result ? result.error : 'No saved game' });
      return false;
    }
    const { save } = result;
    gameClock.setDay(save.time.day);
    gameClock.setTime(save.time.minutes);
    gameClock.paused = false;
    // Settings changed on the title screen are newer than the ones in the save.
    if (!hasStoredSettings())
      get().setSettings({ clock: 'lahore', ...save.settings });
    useOpeningStore.getState().end();
    applyClock(get().settings);
    const { x, y, z } = save.position;
    const start = departmentSpawn(
      loadedCampus.campus,
      save.profile.departmentId,
    ).position;
    // The campus may have changed since the save was written.
    const position = standingSpot(loadedCampus.campus, [x, y, z]) ?? [
      start[0],
      outdoorGroundAt(...start),
      start[1],
    ];
    usePlayerStore.getState().publish({
      position,
      yaw: save.position.yaw,
      grounded: false,
      sprinting: false,
    });
    usePlayerStore.getState().setMode('first');
    set((s) => ({
      profile: save.profile,
      spawn: { position, yaw: save.position.yaw },
      screen: 'game',
      overlay: null,
      saveMessage: undefined,
      session: s.session + 1,
    }));
    return true;
  },
  rebuildWorld: () => {
    const { position, yaw } = usePlayerStore.getState();
    // The new world knows nothing of an open menu or talk: close it, and let the
    // clock go on if it was the menu that had stopped it.
    if (PAUSING.includes(get().overlay))
      useClockStore.getState().setPaused(false);
    set((s) => ({
      spawn: { position, yaw },
      overlay: null,
      session: s.session + 1,
    }));
  },
  expectGame: () => {
    // Before the first game the people are planned for the hour it begins.
    if (get().session === 0 && firstVisit()) {
      gameClock.setDay(FIRST_START.day);
      gameClock.setTime(FIRST_START.minutes);
    }
    applyClock(get().settings);
  },
  saveNow: () => {
    const { profile, settings, screen } = get();
    const storage = browserStorage();
    if (!profile || screen !== 'game' || !storage) return false;
    // In the opening one is all over the campus: what was saved at its start holds.
    if (useOpeningStore.getState().on) return true;
    try {
      writeSave(storage, snapshotSave(profile, settings));
      set({ saveMessage: `Saved ${gameClock.label()}` });
      return true;
    } catch (error) {
      set({
        saveMessage: `Could not save: ${error instanceof Error ? error.message : String(error)}`,
      });
      return false;
    }
  },
  exitToTitle: () => {
    get().saveNow();
    set({ screen: 'title', overlay: null });
  },
}));

/** Delete the local save (title screen "Delete save"). */
export const clearSave = () => {
  const storage = browserStorage();
  if (storage) deleteSave(storage);
  useAppStore.setState({ saveMessage: 'Save deleted' });
};
