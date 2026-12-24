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

/** People this close to the player are the ones spoken to (m). */
export const SPOKEN_TO = 2.8;
/**
 * A conversation begins with the player here, looking this way: the nearest one in
 * front answers it, not somebody who waits beside or behind the player.
 */
export function playerTalksAt(
  [x, y, z]: readonly [number, number, number],
  yaw: number,
): void {
  let near: DrawnPerson | undefined;
  let least = SPOKEN_TO;
  for (const p of drawnPeople.list()) {
    const [px, py, pz] = p.position;
    const d = Math.hypot(px - x, pz - z);
    const ahead = -(px - x) * Math.sin(yaw) - (pz - z) * Math.cos(yaw);
    if (d < least && ahead > d * 0.6 && d > 0.3 && Math.abs(py - y) < 1.5)
      [near, least] = [p, d];
  }
  if (near) playerTalkedTo(near.id);
}

/** Tools and tests: these people do this, whatever the pickers say. */
export const forcedActs = new Map<string, ActWish>();

/** One drawn NPC, for tools and tests. */
export interface DrawnPerson {
  id: string;
  body: 'male' | 'female';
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
