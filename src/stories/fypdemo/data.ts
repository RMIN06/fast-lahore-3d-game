import { z } from 'zod';
import json from '../../../data/stories/fypdemo.json';

const text = z.string().min(1);
const person = z.strictObject({
  id: text,
  name: text,
  body: z.enum(['male', 'female']),
});
export const VERBS = ['plug', 'tape', 'screw', 'turn', 'press'] as const;

export const fypSchema = z.strictObject({
  version: z.literal(2),
  /** The room with the tables. */
  hall: text,
  people: z.strictObject({
    team: z.array(person).length(2),
    rivals: z.array(person).length(4),
    judges: z.array(person).length(3),
  }),
  start: z.array(text).min(1),
  spark: z.array(text).min(1),
  fixed: z.array(text).min(1),
  near: z.array(text).length(3),
  ready: text,
  forced: text,
  /** What the judges say at the other tables. */
  stops: z.array(text).length(3),
  arrive: text,
  projects: z
    .array(
      z.strictObject({
        id: z.enum(['chai', 'bus', 'plant']),
        title: text,
        line: text,
        poster: z.array(text).length(3),
        rivals: z.array(text).length(2),
        /** What is broken, and what the hands must do. */
        jobs: z
          .array(
            z.strictObject({
              verb: z.enum(VERBS),
              part: text,
              fault: text,
              how: text,
            }),
          )
          .length(5)
          .refine(
            (j) => new Set(j.map((x) => x.verb)).size === 5,
            'Every kind of work once',
          ),
        good: z.array(text).length(2),
        bad: z.array(text).length(3),
        questions: z
          .array(
            z.strictObject({
              text,
              options: z
                .array(
                  z.strictObject({
                    text,
                    score: z.number().int().min(0).max(2),
                    reply: text,
                  }),
                )
                .length(3)
                .refine(
                  (a) => a.some((x) => x.score === 2),
                  'One answer must be good',
                ),
            }),
          )
          .length(4),
      }),
    )
    .length(3),
  endings: z
    .array(z.strictObject({ from: z.number().int().min(0), title: text, text }))
    .length(4)
    .refine(
      (t) => t.every((x, i) => i === 0 || x.from < t[i - 1]!.from),
      'Best ending first',
    ),
});
export type FypData = z.infer<typeof fypSchema>;
export type Project = FypData['projects'][number];
export type ProjectId = Project['id'];
export type Verb = (typeof VERBS)[number];

export const fypData = (): FypData => fypSchema.parse(json);
