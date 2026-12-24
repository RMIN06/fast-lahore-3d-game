import { create } from 'zustand';
import { GameClock, isGateHeld, isGateOpen } from '../systems/time';
import type { Speed } from '../systems/time';
import { loadedCampus } from '../world/campus';
import { npcFeet } from './npc-store';

// One game clock for the whole app. The renderer advances it every frame;
// React sees a snapshot a few times per second (never per frame).
export const gameClock = new GameClock();

/**
 * The player's own clock while a story shows another hour: what a save keeps, and
 * what comes back. The clock setting can change meanwhile; it counts afterwards.
 */
export const heldTime: {
  current?: { day: number; minutes: number; live: boolean } | undefined;
} = {};

const gateStates = () =>
  Object.fromEntries(
    loadedCampus.campus.gates.map((gate) => [
      gate.id,
      isGateOpen(gate, gameClock.day, gameClock.minutes) ||
        isGateHeld(gate, gameClock.day, gameClock.minutes, npcFeet),
    ]),
  );

interface ClockState {
  label: string;
  speed: Speed;
  paused: boolean;
  /** Real Lahore time instead of a fast day. */
  live: boolean;
  dayType: GameClock['dayType'];
  gatesOpen: Record<string, boolean>;
  publish: () => void;
  setSpeed: (speed: Speed) => void;
  setPaused: (paused: boolean) => void;
  setTime: (minutes: number, day?: number) => void;
  setLive: (live: boolean) => void;
}

const snapshot = () => ({
  label: gameClock.label(),
  speed: gameClock.speed,
  paused: gameClock.paused,
  live: gameClock.live,
  dayType: gameClock.dayType,
  gatesOpen: gateStates(),
});

export const useClockStore = create<ClockState>((set, get) => ({
  ...snapshot(),
  publish: () => {
    const next = snapshot();
    const current = get();
    const gatesChanged = Object.entries(next.gatesOpen).some(
      ([id, open]) => current.gatesOpen[id] !== open,
    );
    if (
      next.label !== current.label ||
      next.paused !== current.paused ||
      next.speed !== current.speed ||
      next.live !== current.live ||
      gatesChanged
    )
      set(gatesChanged ? next : { ...next, gatesOpen: current.gatesOpen });
  },
  setSpeed: (speed) => {
    gameClock.setSpeed(speed);
    get().publish();
  },
  setPaused: (paused) => {
    gameClock.paused = paused;
    get().publish();
  },
  setTime: (minutes, day) => {
    gameClock.setTime(minutes);
    if (day !== undefined) gameClock.setDay(day);
    get().publish();
  },
  setLive: (live) => {
    if (heldTime.current) {
      heldTime.current.live = live;
      return;
    }
    gameClock.setLive(live);
    // Lahore time cannot stop, and has no button to go on.
    if (live) gameClock.paused = false;
    get().publish();
  },
}));
