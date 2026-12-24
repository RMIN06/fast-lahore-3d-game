import type { ActWish } from '../systems/acts/types';

// Between the crowd (src/game/Npcs.tsx) and whoever wants something of it.
// Plain objects: the frame loop reads them.

/** Seconds that the crowd has been moving; the clock of all acts. */
export const actClock = { now: 0 };

/** When the player last talked to somebody, by NPC id. */
export const talkedAt = new Map<string, number>();
/** Call this when the player greets or talks to an NPC. */
export const playerTalkedTo = (id: string): void => {
  talkedAt.set(id, actClock.now);
};

/** Tools and tests: these people do this, whatever the pickers say. */
export const forcedActs = new Map<string, ActWish>();

/** One drawn NPC, for tools and tests. */
export interface DrawnPerson {
  id: string;
  state: string;
  position: readonly [number, number, number];
  yaw: number;
  /** Metres from the player. */
  distance: number;
  /** The act that is mostly seen now, and one that has played to its end. */
  act?: string | undefined;
  ended?: string | undefined;
}
/** Set by the crowd while it is there. */
export const drawnPeople: { list: () => DrawnPerson[] } = { list: () => [] };
