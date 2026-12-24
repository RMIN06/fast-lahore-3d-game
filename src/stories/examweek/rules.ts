import { z } from 'zod';

// Exam week as numbers: what a choice does to energy, calm, friends and
// knowledge, how a paper goes, and which ending fits. Pure logic; the test plays
// all 16,384 ways through the week to see that no single habit always wins.

export const DOINGS = [
  'library',
  'group',
  'chai',
  'rest',
  'sleep',
  'late',
  'allnight',
  'friend',
] as const;
export type Doing = (typeof DOINGS)[number];

export interface Effect {
  energy?: number | undefined;
  calm?: number | undefined;
  friends?: number | undefined;
  know?: number | undefined;
}

export interface Week {
  /** Next part of the week: 0–6 are choices, and a paper follows 0, 3 and 6. */
  step: number;
  /** Whether the paper after this step is written already. */
  energy: number;
  calm: number;
  friends: number;
  /** For the next paper only. */
  know: number;
  /** Study without a break makes less and less sense. */
  tiredOfBooks: number;
  marks: number[];
  /** Ids of the choices so far. */
  chosen: string[];
}

const share = z.number().min(0).max(100);
export const weekSchema = z.strictObject({
  step: z.number().int().min(0).max(7),
  energy: share,
  calm: share,
  friends: share,
  know: share,
  tiredOfBooks: z.number().min(0),
  marks: z.array(share).max(3),
  chosen: z.array(z.string()).max(7),
});

export const newWeek = (): Week => ({
  step: 0,
  energy: 66,
  calm: 58,
  friends: 34,
  know: 16,
  tiredOfBooks: 0,
  marks: [],
  chosen: [],
});

const BASE: Record<Doing, Required<Effect>> = {
  library: { energy: -14, calm: -10, friends: -4, know: 34 },
  group: { energy: -13, calm: -5, friends: 8, know: 22 },
  chai: { energy: 6, calm: 15, friends: 10, know: 0 },
  rest: { energy: 19, calm: 13, friends: 2, know: 0 },
  sleep: { energy: 46, calm: 12, friends: -3, know: 0 },
  late: { energy: 12, calm: -5, friends: 0, know: 26 },
  allnight: { energy: -24, calm: -14, friends: 1, know: 44 },
  friend: { energy: 13, calm: 8, friends: 17, know: 3 },
};
const STUDY: readonly Doing[] = ['library', 'group', 'late', 'allnight'];

const clamp = (n: number) => Math.min(100, Math.max(0, n));

/** How well a head works: tired or worried ones take in less. */
export const focus = (w: Pick<Week, 'energy' | 'calm'>): number =>
  (0.45 + 0.55 * Math.min(1, w.energy / 60)) *
  (0.6 + 0.4 * Math.min(1, w.calm / 45));

export function give(w: Week, e: Effect): void {
  w.energy = clamp(w.energy + (e.energy ?? 0));
  w.calm = clamp(w.calm + (e.calm ?? 0));
  w.friends = clamp(w.friends + (e.friends ?? 0));
  w.know = clamp(w.know + (e.know ?? 0));
}

/** One choice of the week. */
export function live(w: Week, id: string, doing: Doing): void {
  const b = BASE[doing];
  const learned = b.know * focus(w) * 0.78 ** w.tiredOfBooks;
  give(w, { ...b, know: learned });
  if (STUDY.includes(doing)) w.tiredOfBooks += 1;
  else w.tiredOfBooks = 0;
  w.chosen.push(id);
}

/** Papers are written after these steps. */
export const PAPERS = [0, 3, 6] as const;
export const paperAfter = (step: number): number =>
  PAPERS.indexOf(step as (typeof PAPERS)[number]);

/** Seconds for one question: a rested head reads faster. */
export const secondsPerQuestion = (w: Week) => Math.round(11 + 0.15 * w.energy);
/** Wrong answers one can cross out, one in each of so many questions. */
export const crossedOut = (w: Week) => Math.min(5, Math.floor(w.know / 14));

export const QUESTIONS = 5;

/** The mark of a paper from what one knew, the answers, and the state of the head. */
export function mark(w: Week, right: number): number {
  const known = Math.min(1, w.know / 60) * 46;
  const answers = (right / QUESTIONS) * 40;
  const head = focus(w) * 14;
  return Math.round(clamp(known + answers + head));
}

/** The paper is over: write the mark, and forget most of it by the evening. */
export function sit(w: Week, right: number): number {
  const m = mark(w, right);
  w.marks.push(m);
  w.know = clamp(8 + w.know * 0.12);
  w.tiredOfBooks = 0;
  give(w, { energy: -12, calm: m >= 60 ? 6 : -6 });
  return m;
}

export type EndingId =
  'balance' | 'topper' | 'friends' | 'asleep' | 'steady' | 'again';

export const average = (w: Week) =>
  w.marks.reduce((a, b) => a + b, 0) / Math.max(1, w.marks.length);

export function ending(w: Week): EndingId {
  const m = average(w);
  if (Math.min(...w.marks) < 45) return 'again';
  if (w.energy < 14 || w.calm < 12) return 'asleep';
  if (m >= 77 && w.friends >= 55 && w.calm >= 45 && w.energy >= 36)
    return 'balance';
  if (m >= 80) return 'topper';
  if (w.friends >= 72) return 'friends';
  return 'steady';
}
