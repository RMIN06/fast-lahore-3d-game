// Question rounds shared by the class quiz and the CS lab debugging puzzle,
// plus the library book hunt's search rounds. Pure logic (GAMEPLAY_SPEC §6–7).

import type { Talk } from './classroom/hud';

export interface Question {
  /** Code snippet shown above the question (lab puzzle). */
  code?: string;
  text: string;
  options: string[];
  /** Index of the right option. */
  answer: number;
  /** Why (shown after answering). */
  explain?: string;
}

export interface Rounds {
  questions: Question[];
  index: number;
  correct: number;
  /** Seconds left for the current question. */
  clock: number;
  perQuestion: number;
  /** Last answer's feedback. */
  feedback?: string;
  over: boolean;
}

/** Pick `count` questions (seeded shuffle). */
export function pickQuestions(
  bank: Question[],
  count: number,
  random: () => number,
): Question[] {
  const copy = [...bank];
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(random() * (i + 1));
    [copy[i], copy[j]] = [copy[j]!, copy[i]!];
  }
  return copy.slice(0, Math.min(count, copy.length));
}

export const newRounds = (
  questions: Question[],
  perQuestion: number,
): Rounds => ({
  questions,
  index: 0,
  correct: 0,
  clock: perQuestion,
  perQuestion,
  over: questions.length === 0,
});

/** Answer the current question (0-based option). */
export function answer(r: Rounds, option: number) {
  if (r.over) return;
  const q = r.questions[r.index]!;
  if (option < 0 || option >= q.options.length) return;
  const right = option === q.answer;
  if (right) r.correct += 1;
  r.feedback = right
    ? `Correct.${q.explain ? ` ${q.explain}` : ''}`
    : `Not quite: ${q.options[q.answer]}.${q.explain ? ` ${q.explain}` : ''}`;
  next(r);
}

function next(r: Rounds) {
  r.index += 1;
  r.clock = r.perQuestion;
  if (r.index >= r.questions.length) r.over = true;
}

/** Time passes; an unanswered question times out. */
export function tickRounds(r: Rounds, dt: number) {
  if (r.over) return;
  r.clock -= dt;
  if (r.clock <= 0) {
    const q = r.questions[r.index]!;
    r.feedback = `Time's up: ${q.options[q.answer]}.`;
    next(r);
  }
}

/** What happened to the question before this one. */
export interface Answered {
  question: Question;
  /** Nothing: the time was over. */
  option: number | undefined;
  right: boolean;
}

/**
 * The room around the questions. It comes after the first question is already
 * on the screen, and only looks at the rules.
 */
export interface RoundsView {
  readonly talk: Talk;
  /** So long the room is still seen after the last answer (s). */
  readonly ending: number;
  update(dt: number, rounds: Rounds, news: Answered | undefined): void;
  dispose(): void;
}

// ---- Book hunt ----

export interface Hunt {
  /** Shelf codes to find, in order, with their call numbers. */
  targets: { shelf: string; call: string }[];
  found: number;
  clock: number;
  misses: number;
  over: boolean;
}

/** A shelf has been searched. */
export interface HuntNews {
  shelf: string;
  found: boolean;
}
/** The library around the hunt; it only looks at the rules. */
export interface HuntView {
  readonly talk: Talk;
  /** `facing`: the shelf that the player looks at. */
  update(
    dt: number,
    hunt: Hunt,
    facing: string | undefined,
    news: HuntNews | undefined,
  ): void;
  dispose(): void;
}

export const MISS_PENALTY = 5;

export function newHunt(
  shelves: string[],
  count: number,
  seconds: number,
  random: () => number,
): Hunt {
  const picks = pickQuestions(
    shelves.map((s) => ({ text: s, options: [], answer: 0 })),
    count,
    random,
  ).map((q) => ({
    shelf: q.text,
    call: `${q.text}-${100 + Math.floor(random() * 900)}`,
  }));
  return {
    targets: picks,
    found: 0,
    clock: seconds,
    misses: 0,
    over: picks.length === 0,
  };
}

/** Searched a shelf: right one → next book; wrong → time penalty. */
export function search(h: Hunt, shelf: string): 'found' | 'wrong' | undefined {
  if (h.over) return undefined;
  if (h.targets[h.found]?.shelf === shelf) {
    h.found += 1;
    if (h.found >= h.targets.length) h.over = true;
    return 'found';
  }
  h.misses += 1;
  h.clock = Math.max(0, h.clock - MISS_PENALTY);
  if (h.clock === 0) h.over = true;
  return 'wrong';
}

export function tickHunt(h: Hunt, dt: number) {
  if (h.over) return;
  h.clock = Math.max(0, h.clock - dt);
  if (h.clock === 0) h.over = true;
}

/** With friends everybody begins with another book of the one list. */
export function shareHunt(h: Hunt, index: number, count: number) {
  const first = Math.floor((index * h.targets.length) / count);
  h.targets.push(...h.targets.splice(0, first));
}
/** A friend has this book: nobody has to look for it any more. False: it was found already. */
export function foundByFriend(h: Hunt, call: string): boolean {
  const i = h.targets.findIndex((t) => t.call === call);
  if (h.over || i < h.found) return false;
  h.targets.splice(h.found, 0, ...h.targets.splice(i, 1));
  h.found += 1;
  if (h.found >= h.targets.length) h.over = true;
  return true;
}
/** A friend was at a wrong shelf: that costs all of them time. */
export function missedByFriend(h: Hunt) {
  if (h.over) return;
  h.clock = Math.max(0, h.clock - MISS_PENALTY);
  if (h.clock === 0) h.over = true;
}
