import { create } from 'zustand';
import { z } from 'zod';
import { readKept, writeKept } from '../systems/keep';

// Confidence and progress (owner's decision of 26 December 2026, see
// docs/DECISIONS.md). A DC notice takes a third of the confidence; the third
// one takes everything: WASTED, and the progress is gone. Notices count for one
// visit, progress stays in this browser. Name, settings, photos and bookmarks
// are never touched.

export const MOST_NOTICES = 3;

const progressSchema = z.strictObject({
  missions: z.array(z.string()).catch([]),
  points: z.number().min(0).catch(0),
  bombs: z.number().int().min(0).catch(0),
});
export type Progress = z.infer<typeof progressSchema>;
const NONE: Progress = { missions: [], points: 0, bombs: 0 };

/** 100, 67, 33, 0. */
export const confidenceAfter = (notices: number): number =>
  Math.max(0, Math.round(100 - (100 / MOST_NOTICES) * notices));

interface Conduct {
  notices: number;
  /** 0..100 */
  confidence: number;
  progress: Progress;
  /** The letter that lands on the screen; new `id` for every one. */
  letter?: { id: number; reason: string } | undefined;
  /** What was won last, for a small sign. */
  won?: { id: number; text: string } | undefined;
  wasted: boolean;
  /** Something bad was done: "Threw paper at the teacher". */
  notice: (reason: string) => void;
  /** A mission is done. The same `mission` counts once, points always. */
  reward: (gain: {
    mission?: string;
    points?: number;
    bombs?: number;
    text: string;
  }) => void;
  /** False: none left. */
  takeBomb: () => boolean;
  /** After WASTED: from the beginning, with full confidence. */
  again: () => void;
  readLetter: () => void;
}

const keep = (progress: Progress) => {
  writeKept('progress', progress);
  return progress;
};

export const useConductStore = create<Conduct>((set, get) => ({
  notices: 0,
  confidence: 100,
  progress: readKept('progress', progressSchema, NONE),
  wasted: false,
  notice: (reason) => {
    const { notices, wasted, letter } = get();
    if (wasted) return;
    const now = Math.min(MOST_NOTICES, notices + 1);
    set({
      notices: now,
      confidence: confidenceAfter(now),
      letter: { id: (letter?.id ?? 0) + 1, reason },
      ...(now >= MOST_NOTICES ? { wasted: true, progress: keep(NONE) } : {}),
    });
  },
  reward: ({ mission, points = 0, bombs = 0, text }) => {
    const { progress, won, wasted } = get();
    // Behind WASTED nothing new begins: that is for the next start.
    if (wasted) return;
    const old = mission !== undefined && progress.missions.includes(mission);
    set({
      progress: keep({
        missions:
          mission === undefined || old
            ? progress.missions
            : [...progress.missions, mission],
        points: progress.points + points,
        // A mission gives its bomb the first time only.
        bombs: progress.bombs + (old ? 0 : bombs),
      }),
      won: { id: (won?.id ?? 0) + 1, text },
    });
  },
  takeBomb: () => {
    const { progress } = get();
    if (progress.bombs < 1) return false;
    set({ progress: keep({ ...progress, bombs: progress.bombs - 1 }) });
    return true;
  },
  again: () =>
    set({ notices: 0, confidence: 100, wasted: false, letter: undefined }),
  readLetter: () => set({ letter: undefined }),
}));

/** Short way for games. */
export const dcNotice = (reason: string) =>
  useConductStore.getState().notice(reason);
export const reward = (gain: Parameters<Conduct['reward']>[0]) =>
  useConductStore.getState().reward(gain);
