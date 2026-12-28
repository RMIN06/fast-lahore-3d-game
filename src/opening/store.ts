import { create } from 'zustand';
import { z } from 'zod';
import { readKept, writeKept } from '../systems/keep';
import type { Line, Message } from './script';

// What the opening shows over the picture (src/opening/OpeningHud.tsx). The film and
// the play are in src/opening/game.ts.

const NAME = 'last-night',
  schema = z.object({ seen: z.boolean() });
/** Has this browser not seen it to the end, or skipped it? */
export const openingWaits = (): boolean =>
  !readKept(NAME, schema, { seen: false }).seen;
export const openingSeen = (): void => {
  writeKept(NAME, { seen: true });
};

export interface OpeningState {
  /** From Start until the first day belongs to the player. */
  on: boolean;
  /** `load`: black, with messages; then the scene of the game. */
  stage: string;
  /** Every message has been read: the film may begin. */
  read: boolean;
  /** Black bars: a film, no keys. */
  bars: boolean;
  line: (Line & { key: number }) | undefined;
  goal: { text: string; metres: number; turn: number } | undefined;
  keys: readonly (readonly [key: string, does: string])[];
  clock: string | undefined;
  /** Big words: over black, over the sky, or small at the side. */
  title:
    | { kind: 'years' | 'game' | 'place'; big: string; small?: string }
    | undefined;
  message: Message | undefined;
  /** 0..1: Space is held to skip. */
  skip: number;
  begin: () => void;
  end: () => void;
}

const NOTHING = {
  stage: 'load',
  read: false,
  bars: true,
  line: undefined,
  goal: undefined,
  keys: [],
  clock: undefined,
  title: undefined,
  message: undefined,
  skip: 0,
} as const;

export const useOpeningStore = create<OpeningState>((set) => ({
  on: false,
  ...NOTHING,
  begin: () => set({ on: true, ...NOTHING }),
  end: () => set({ on: false, ...NOTHING }),
}));
