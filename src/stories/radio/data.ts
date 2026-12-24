import { z } from 'zod';
import json from '../../../data/stories/radio.json';
import { personSchema, placeSchema } from '../kit/schema';

const text = z.string().min(1);
const choice = z.enum(['canteen', 'rain', 'birds', 'stairs', 'rickshaw']);
const answers = z
  .array(
    z.strictObject({
      text,
      score: z.number().int().min(0).max(2),
      reply: text,
    }),
  )
  .length(3);
const moods = z.strictObject({
  love: z.array(text).min(4),
  like: z.array(text).min(4),
  odd: z.array(text).min(4),
});

export const radioSchema = z.strictObject({
  version: z.literal(1),
  studio: placeSchema,
  scene: z.strictObject({
    day: z.number().int().min(0).max(6),
    time: z.string().regex(/^\d\d:\d\d$/),
  }),
  people: z.strictObject({
    producer: personSchema,
    listeners: z.array(personSchema).length(4),
  }),
  breaks: z.array(z.strictObject({ id: choice, about: text })).length(5),
  intro: z.array(text).min(2),
  hello: z.strictObject({ text, options: answers }),
  requests: z
    .array(
      z.strictObject({
        from: text,
        text,
        love: z.array(choice).min(1),
        like: z.array(choice).min(1),
      }),
    )
    .min(4),
  reactions: moods,
  after: z.strictObject({ love: text, like: text, odd: text }),
  cards: z
    .array(
      z.strictObject({
        text,
        options: z
          .array(
            z.strictObject({
              text,
              reaction: text,
              score: z.number().int().min(0).max(2),
            }),
          )
          .length(3),
      }),
    )
    .min(3),
  trouble: z
    .array(z.strictObject({ who: text, text, options: answers }))
    .min(1),
  bye: z.strictObject({ text, options: answers }),
  endings: z
    .array(
      z.strictObject({
        from: z.number().int().min(0),
        title: text,
        text,
        summary: text,
      }),
    )
    .length(3),
});
export type RadioData = z.infer<typeof radioSchema>;
export const radioData = (): RadioData => radioSchema.parse(json);
