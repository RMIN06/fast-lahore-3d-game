import { create } from 'zustand';
import { z } from 'zod';
import { readKept, writeKept } from '../systems/keep';
import type { FilmClock, Track } from './sound';

// The opening film "Proxy!": is it on, and what the page and the film tell each other.
// The page is src/opening/OpeningHud.tsx, the film src/opening/film.ts.

const schema = z.object({ seen: z.boolean() }),
  NAME = 'proxy',
  /** The film before this one: who has seen that needs no other. */
  BEFORE = 'last-night';
const seen = (name: string) => readKept(name, schema, { seen: false }).seen;
/** Has this browser not seen an opening? */
export const openingWaits = (): boolean => !seen(NAME) && !seen(BEFORE);
export const openingSeen = (): void => {
  writeKept(NAME, { seen: true });
};

/** Mode of the game that is the film (src/game/MiniGameHost.tsx). */
export const PROXY = 'proxy';

export interface OpeningState {
  /** From Start until the campus belongs to the player. */
  on: boolean;
  /** `roll`: the roll call, while the campus loads. */
  stage: 'roll' | 'film';
  begin: () => void;
  end: () => void;
}
export const useOpeningStore = create<OpeningState>((set) => ({
  on: false,
  stage: 'roll',
  begin: () => {
    forget();
    set({ on: true, stage: 'roll' });
  },
  end: () => {
    forget();
    set({ on: false, stage: 'roll' });
  },
}));

/** Between page and film, many times a second: no state of React. */
export const link: {
  clock?: FilmClock | undefined;
  track?: Track | undefined;
  /** The canvas over the picture, and its size. */
  over?:
    { g: CanvasRenderingContext2D; width: number; height: number } | undefined;
  /** Everything of the film is there and was drawn once. */
  ready: boolean;
  /** When the roll call ends and the film begins (s on the clock). */
  startsAt?: number | undefined;
  /** Esc or Space was pressed. */
  skip: boolean;
} = { ready: false, skip: false };
const forget = () => {
  link.ready = link.skip = false;
  link.startsAt = undefined;
};

/** The roll call is on: the campus gets ready quietly beside it. */
export const rollCallOn = (): boolean => {
  const { on, stage } = useOpeningStore.getState();
  return on && stage === 'roll';
};
