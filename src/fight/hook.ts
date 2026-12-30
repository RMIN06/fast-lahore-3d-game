import type { ActName } from '../realism/acts';
import type { AnimState } from '../systems/character';
import type { Seen } from './extra';

// The few lines the walk, the people and the screen need to know about a fight.
// No heavy imports: PlayerRig and Npcs load at the start, the fight comes later.

/** Somebody who fights, looks on or comes as a guard: beside the plan of the day. */
export interface Bout {
  /** Away from where the plan has them (m). */
  x: number;
  y: number;
  z: number;
  yaw: number;
  state: AnimState;
  /** Ground covered in this picture (m). */
  moved: number;
  act: ActName | undefined;
  actTime: number | undefined;
}

/** What the player's own body does; the keys of walking wait meanwhile. */
export interface OwnPart {
  act: ActName;
  /** Seconds into it. */
  time: number;
  yaw: number;
  /** The feet stay, or `move` leads them. */
  still: boolean;
  /** A jump aside, along the look: like the keys of walking, at this speed (m/s). */
  move: { forward: number; right: number; speed: number } | undefined;
}

export const fighting: {
  person?: ((id: string) => Bout | undefined) | undefined;
  /** The same for the fight of a friend in the room (src/multiplayer/scene/harm.ts). */
  guests?: ((id: string) => Bout | undefined) | undefined;
  /** Who of the campus takes part in the fight of this player now. */
  cast?: (() => readonly (Seen & { id: string })[]) | undefined;
  /** Undefined: walks and stands as always. */
  /** Without an `act` the body does it by itself (hit by the car of a friend). */
  own?: (Omit<OwnPart, 'act'> & { act?: ActName }) | undefined;
  /** In a room with friends C and Z are for talking, until a fight goes on. */
  friends?: boolean | undefined;
  /** The bar over the opponent, while it is on the screen. */
  bar?: HTMLElement | undefined;
} = {};
