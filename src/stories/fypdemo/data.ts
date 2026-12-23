import { z } from 'zod';
import json from '../../../data/stories/fypdemo.json';
import { personSchema } from '../kit/schema';

const text = z.string().min(1);
const answers = z
  .array(
    z.strictObject({
      text,
      score: z.number().int().min(0).max(2),
      reply: text,
    }),
  )
  .length(3)
  .refine((a) => a.some((x) => x.score === 2), 'One answer must be good');

export const fypSchema = z.strictObject({
  version: z.literal(1),
  /** The room with the tables. */
  hall: text,
  hallLabel: text,
  seconds: z.strictObject({
    /** How long the judges stay at each of the other tables. */
    table: z.number().positive(),
    /** What a wrong guess costs. */
    wrong: z.number().positive(),
  }),
  people: z.strictObject({
    team: z.array(personSchema).length(2),
    rivals: z.array(personSchema).length(4),
    judges: z.array(personSchema).length(3),
  }),
  intro: z.strictObject({ card: text, arrive: text, worry: text, plan: text }),
  quips: z.strictObject({
    fixed: z.array(text).min(3),
    healthy: z.array(text).min(1),
    line: z.array(text).min(1),
    ready: z.array(text).min(1),
  }),
  neighbour: z.strictObject({
    who: text,
    text,
    options: z.array(text).length(2),
    yes: text,
    no: text,
  }),
  /** Heard from the first and from the last table. */
  overheard: z.array(z.array(text).min(1)).length(2),
  coming: text,
  projects: z
    .array(
      z.strictObject({
        id: z.enum(['chai', 'bus', 'plant']),
        title: text,
        line: text,
        poster: z.array(text).length(3),
        rivals: z.array(text).length(2),
        openings: answers,
        questions: z
          .array(z.strictObject({ text, options: answers }))
          .length(4),
      }),
    )
    .length(3),
  show: z.strictObject({
    ask: text,
    good: z.array(text).min(2),
    broken: text,
    options: z
      .array(
        z.strictObject({
          text,
          score: z.number().int().min(0).max(1),
          reply: text,
        }),
      )
      .length(3),
  }),
  endings: z.strictObject({
    wait: text,
    tiers: z
      .array(
        z.strictObject({
          from: z.number().int().min(0),
          title: text,
          text,
          summary: text,
        }),
      )
      .length(4)
      .refine(
        (t) => t.every((x, i) => i === 0 || x.from < t[i - 1]!.from),
        'Best ending first',
      ),
    kind: text,
    friends: z.array(text).min(1),
  }),
});
export type FypData = z.infer<typeof fypSchema>;
export type ProjectId = FypData['projects'][number]['id'];

export const fypData = (): FypData => fypSchema.parse(json);
