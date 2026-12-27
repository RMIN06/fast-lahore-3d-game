import type { MiniGameId } from '../minigames/schema';

// "Watch tutorial": a short animated film that shows how a game is played. It
// is never needed: the start card has the keys, this shows them at work. Every
// game has one file in src/tutorials/games/<id>.ts with a default export; the
// player (TutorialPlayer.tsx) finds it by its name and loads it on demand.

/** The stage is always this big; the player scales it. */
export const STAGE = { width: 960, height: 540 } as const;

/** What a key does, as on the start card: ["Hold E", "put a box down"]. */
export type KeyLine = readonly [key: string, does: string];

export interface TutorialStep {
  /** Two to five words: "Hit it in time". */
  title: string;
  /** One or two short plain sentences, read while the picture moves. */
  text: string;
  /** Length of the loop of this step (4 to 9 s). */
  seconds: number;
  /** Keys of this step, and when they are down (s): drawn and pressed by the player. */
  keys?: readonly {
    key: string;
    down: readonly (readonly [from: number, to: number])[];
  }[];
  /**
   * Draws the picture `t` seconds after the start of the step. Only from `t`:
   * no state, no random numbers, so that it can be paused, repeated and tested.
   */
  draw(c: CanvasRenderingContext2D, t: number): void;
}

export interface Tutorial {
  id: MiniGameId;
  /** Colours of the game: ground of the picture, main colour, bright accent. */
  theme: { back: string; main: string; accent: string };
  steps: readonly TutorialStep[];
}
