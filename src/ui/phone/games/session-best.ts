import { create } from 'zustand';

// The best result of each phone game since the page was opened. Never saved
// (AGENTS.md rule 6).

export interface Best {
  score: number;
  /** "1 240", "Won with 5 balls left". */
  text: string;
}
interface BestState {
  best: Record<string, Best | undefined>;
  /** True when it is a new best. */
  report: (game: string, score: number, text?: string) => boolean;
}
export const useBest = create<BestState>((set, get) => ({
  best: {},
  report: (game, score, text = score.toLocaleString('en')) => {
    if (score <= (get().best[game]?.score ?? 0)) return false;
    set((s) => ({ best: { ...s.best, [game]: { score, text } } }));
    return true;
  },
}));
