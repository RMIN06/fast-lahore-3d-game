import type { Gait } from '../systems/footsteps';

// Who walks in this frame, for the footsteps. Plain objects that the frame
// loop writes over: no React state, nothing allocated while walking.

/** The player, written by src/game/PlayerRig.tsx every frame. */
export const playerMove = {
  /** Ground really covered (m). */
  moved: 0,
  /** Ground the keys asked for, and how much of it was made that way (m). */
  asked: 0,
  made: 0,
  grounded: false,
  /** Gait cycle of the body while it can be seen; undefined in first person. */
  phase: undefined as number | undefined,
};

export interface Walker {
  at: readonly [number, number, number];
  gait: Gait;
  /** A foot came down in this frame. */
  fell: boolean;
}
/** Everyone but the player who walks in this frame (src/game/Npcs.tsx). */
export const walkers: Walker[] = [];
