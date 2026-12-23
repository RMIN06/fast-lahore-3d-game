import { z } from 'zod';
import quizJson from '../../../data/classroom/quiz.json';

// Rules of the surprise quiz: questions by department against a short clock,
// and three neighbours who whisper. Who can be trusted changes with every quiz
// and has to be found out. Pure logic, unit tested.

export const DEPARTMENTS = ['all', 'cs', 'ee', 'civil', 'mgmt'] as const;
export const quizSchema = z.strictObject({
  version: z.literal(1),
  questions: z.array(
    z
      .strictObject({
        department: z.enum(DEPARTMENTS),
        text: z.string().min(5),
        options: z.array(z.string().min(1)).length(4),
        answer: z.number().int().min(0).max(3),
        explain: z.string().min(3),
        /** The sum behind the answer, checked by a test. */
        check: z.string().optional(),
      })
      .refine((q) => new Set(q.options).size === 4, 'options must differ'),
  ),
});
export type QuizQuestion = z.infer<typeof quizSchema>['questions'][number];

let bank: QuizQuestion[] | undefined;
export const quizBank = () => (bank ??= quizSchema.parse(quizJson).questions);

export function shuffled<T>(list: readonly T[], random: () => number): T[] {
  const out = [...list];
  for (let i = out.length - 1; i > 0; i -= 1) {
    const j = Math.floor(random() * (i + 1));
    [out[i], out[j]] = [out[j]!, out[i]!];
  }
  return out;
}

export const COUNT = 8;
/** Mostly the player's own subject, some that everybody should know. */
export function quizFor(
  department: string,
  random: () => number,
  count = COUNT,
): QuizQuestion[] {
  const all = quizBank();
  const known = all.some((q) => q.department === department);
  const own = shuffled(
    all.filter((q) => q.department === (known ? department : 'cs')),
    random,
  ).slice(0, count - 3);
  const rest = shuffled(
    all.filter((q) => q.department === 'all'),
    random,
  ).slice(0, count - own.length);
  // Options change places, so that nobody learns "it is always the second".
  return shuffled([...own, ...rest], random).map((q) => {
    const order = shuffled([0, 1, 2, 3], random);
    return {
      ...q,
      options: order.map((i) => q.options[i]!),
      answer: order.indexOf(q.answer),
    };
  });
}

/** Seconds for a question: less and less. */
export const secondsFor = (index: number) => Math.max(11, 18 - index);

/** How often each kind of neighbour is right. */
export const HONESTY = [0.95, 0.6, 0.12] as const;

export interface Tip {
  option: number;
  /** Everybody sounds sure; the one who guesses sometimes says so. */
  sure: boolean;
}
export function tipOf(
  q: Pick<QuizQuestion, 'answer' | 'options'>,
  honesty: number,
  random: () => number,
): Tip {
  if (random() < honesty) return { option: q.answer, sure: random() < 0.8 };
  const wrong = q.options.map((_, i) => i).filter((i) => i !== q.answer);
  return {
    option: wrong[Math.floor(random() * wrong.length)]!,
    sure: honesty < 0.3 || random() < 0.4,
  };
}

/** Points of a right answer: speed counts, a row of right ones more. */
export const quizPoints = (left: number, total: number, streak: number) =>
  Math.round((10 + 10 * (left / total)) * (1 + 0.1 * Math.min(5, streak - 1)));
export const QUIZ_GOALS = [45, 85, 125] as const;
