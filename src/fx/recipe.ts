import type { Buf, Rng } from '../world/audio-dsp';

/** How one computed sound is made (see src/world/audio-library.ts). */
export interface Recipe {
  lufs: number;
  /** Different takes; the engine never plays the same one twice in a row. */
  takes: number;
  loop?: boolean;
  /** Dull sounds are stored at half the sample rate. */
  half?: boolean;
  /** Fade to zero at the end of a one-shot (s). */
  out?: number;
  make: (sr: number, r: Rng, take: number) => Buf | Buf[];
}
export type Recipes = Record<string, Recipe>;
