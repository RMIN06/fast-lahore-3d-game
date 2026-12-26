import { z } from 'zod';
import quizJson from '../../../data/classroom/quiz.json';

// Rules of the class quiz: six papers of ten questions. Everybody writes their
// own answers; a neighbour never says one, they only tell which box is wrong.
// Whoever is seen whispering twice gets a DC notice. Pure logic, unit tested.

export const SETS = 6,
  COUNT = 10;
/** Right answers that are enough. */
export const PASS = 5;
/** For the whole paper (s). */
export const SECONDS = 240;

export const quizSchema = z.strictObject({
  version: z.literal(2),
  sets: z
    .array(
      z.strictObject({
        name: z.string().min(3),
        questions: z
          .array(
            z
              .strictObject({
                text: z.string().min(5).max(80),
                options: z.array(z.string().min(1).max(24)).length(4),
                answer: z.number().int().min(0).max(3),
                explain: z.string().min(3).max(52),
                /** The sum behind the answer, checked by a test. */
                check: z.string().optional(),
              })
              .refine(
                (q) => new Set(q.options).size === 4,
                'options must differ',
              ),
          )
          .length(COUNT),
      }),
    )
    .length(SETS),
});
export type QuizSet = z.infer<typeof quizSchema>['sets'][number];
export type QuizQuestion = QuizSet['questions'][number];

let sets: QuizSet[] | undefined;
export const quizSets = () => (sets ??= quizSchema.parse(quizJson).sets);

export function shuffled<T>(list: readonly T[], random: () => number): T[] {
  const out = [...list];
  for (let i = out.length - 1; i > 0; i -= 1) {
    const j = Math.floor(random() * (i + 1));
    [out[i], out[j]] = [out[j]!, out[i]!];
  }
  return out;
}

/** Questions and boxes change places, so nobody learns "always the second". */
export const paperOf = (set: QuizSet, random: () => number): QuizQuestion[] =>
  shuffled(set.questions, random).map((q) => {
    const order = shuffled([0, 1, 2, 3], random);
    return {
      ...q,
      options: order.map((i) => q.options[i]!),
      answer: order.indexOf(q.answer),
    };
  });

/** What stands on the paper in the player's own hand. */
export class Answers {
  /** The box that counts, for every question. */
  readonly tick: (number | undefined)[];
  /** Boxes that were ticked before and scribbled out. */
  readonly struck: number[][];
  /** Boxes that a neighbour ruled out: a thin pencil line. */
  readonly ruled: number[][];
  /** The question the pen is at. */
  at = 0;

  constructor(readonly questions: readonly QuizQuestion[]) {
    this.tick = questions.map(() => undefined);
    this.struck = questions.map(() => []);
    this.ruled = questions.map(() => []);
  }

  /** Ticks a box; a tick that was there before is scribbled out. */
  write(question: number, option: number): boolean {
    const old = this.tick[question];
    if (question < 0 || question >= this.tick.length || old === option)
      return false;
    const struck = this.struck[question]!;
    if (old !== undefined && !struck.includes(old)) struck.push(old);
    this.tick[question] = option;
    return true;
  }
  get done() {
    return this.tick.filter((t) => t !== undefined).length;
  }
  get full() {
    return this.done === this.tick.length;
  }
  get right() {
    return this.questions.filter((q, i) => this.tick[i] === q.answer).length;
  }
  /** After question `from`: the next one without a tick, or none. */
  empty(from: number): number | undefined {
    const n = this.tick.length;
    for (let i = 1; i <= n; i += 1)
      if (this.tick[(from + i) % n] === undefined) return (from + i) % n;
    return undefined;
  }
  /** A neighbour rules out one wrong box; never the last one that is left. */
  rule(question: number, random: () => number): number | undefined {
    const q = this.questions[question]!,
      ruled = this.ruled[question]!;
    if (ruled.length) return undefined;
    const wrong = q.options
      .map((_, i) => i)
      .filter((i) => i !== q.answer && i !== this.tick[question]);
    const out = wrong[Math.floor(random() * wrong.length)];
    if (out !== undefined) ruled.push(out);
    return out;
  }
}

export const starsOf = (right: number) =>
  [PASS, 7, 9].filter((n) => right >= n).length;

/** What the teacher writes under the number. */
export const remark = (right: number) =>
  right === COUNT
    ? 'Full marks. Mashallah!'
    : right >= 9
      ? 'Shabash!'
      : right >= 7
        ? 'Very good.'
        : right >= PASS
          ? 'Passed. Just.'
          : right >= 3
            ? 'See me after class.'
            : 'Were you here?';
