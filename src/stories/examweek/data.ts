import { z } from 'zod';
import json from '../../../data/stories/examweek.json';
import { personSchema, placeSchema } from '../kit/schema';
import { DOINGS } from './rules';

const text = z.string().min(1);
const effect = z.strictObject({
  energy: z.number().min(-10).max(10).optional(),
  calm: z.number().min(-10).max(10).optional(),
  friends: z.number().min(-10).max(10).optional(),
  know: z.number().min(-10).max(10).optional(),
});
const time = z.string().regex(/^\d\d:\d\d$/);

export const examSchema = z.strictObject({
  version: z.literal(1),
  people: z.array(personSchema).length(5),
  intro: z.strictObject({ title: text, text }),
  exam: z.strictObject({
    place: placeSchema,
    before: z.array(text).length(3),
    tired: text,
    helped: text,
    after: z.strictObject({ good: text, fair: text, poor: text }),
  }),
  subjects: z
    .array(
      z.strictObject({
        name: text,
        questions: z
          .array(
            z
              .strictObject({
                text,
                options: z.array(text).length(4),
                answer: z.number().int().min(0).max(3),
              })
              .refine(
                (q) => new Set(q.options).size === 4,
                'Answers must differ',
              ),
          )
          .min(6),
      }),
    )
    .length(3),
  /** The seven choices of the week, in order. */
  slots: z
    .array(
      z.strictObject({
        when: text,
        day: z.number().int().min(0).max(2),
        time,
        text,
        options: z
          .array(
            z.strictObject({
              id: text,
              label: text,
              do: z.enum(DOINGS),
              place: placeSchema,
              with: text,
              lines: z.array(text).length(2),
              ask: z.strictObject({
                text,
                options: z
                  .array(z.strictObject({ text, reply: text, give: effect }))
                  .length(2),
              }),
            }),
          )
          .length(4),
      }),
    )
    .length(7),
  results: z.strictObject({ place: placeSchema, text }),
  endings: z
    .array(
      z.strictObject({
        id: z.enum([
          'balance',
          'topper',
          'friends',
          'asleep',
          'steady',
          'again',
        ]),
        title: text,
        text,
        summary: text,
      }),
    )
    .length(6),
});
export type ExamData = z.infer<typeof examSchema>;
export const examData = (): ExamData => examSchema.parse(json);
