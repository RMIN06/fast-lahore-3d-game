import { create } from 'zustand';
import { z } from 'zod';
import { readKept, writeKept } from '../systems/keep';
import type { Line } from './script';

// What the opening shows over the picture (src/opening/OpeningHud.tsx). The film is
// in src/opening/game.ts.

const NAME = 'last-night',
  schema = z.object({ seen: z.boolean() });
/** Has this browser not seen it to the end? */
export const openingWaits = (): boolean =>
  !readKept(NAME, schema, { seen: false }).seen;
export const openingSeen = (): void => {
  writeKept(NAME, { seen: true });
};

export interface OpeningState {
  /** From Start until the first day belongs to the player. */
  on: boolean;
  /** `load`: black, with the phone; then the scene of the film. */
  stage: string;
  /** Every message has been read, or Esc was pressed: the film may begin. */
  read: boolean;
  line: (Line & { key: number }) | undefined;
  /** Big words: over black, over the end, or small at the side. */
  title:
    | { kind: 'years' | 'game' | 'place'; big: string; small?: string }
    | undefined;
  /** Esc was pressed once: once more, and the film goes to its next part. */
  sure: boolean;
  begin: () => void;
  end: () => void;
}

/** The messages are on: the campus gets ready quietly, or they would stand still. */
export const messagesOn = (): boolean => {
  const { on, read } = useOpeningStore.getState();
  return on && !read;
};

const NOTHING = {
  stage: 'load',
  read: false,
  line: undefined,
  title: undefined,
  sure: false,
} as const;

export const useOpeningStore = create<OpeningState>((set) => ({
  on: false,
  ...NOTHING,
  begin: () => set({ on: true, ...NOTHING }),
  end: () => set({ on: false, ...NOTHING }),
}));
