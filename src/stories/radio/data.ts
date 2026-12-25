import { z } from 'zod';
import json from '../../../data/stories/radio.json';
import { personSchema, placeSchema } from '../kit/schema';

const text = z.string().min(1);
const lines = z.array(text).min(1);
const choice = z.enum(['canteen', 'rain', 'birds', 'stairs', 'rickshaw']);

export const radioSchema = z.strictObject({
  version: z.literal(2),
  /** Where the cabin stands. */
  studio: placeSchema,
  scene: z.strictObject({
    day: z.number().int().min(0).max(6),
    time: z.string().regex(/^\d\d:\d\d$/),
  }),
  people: z.strictObject({
    producer: personSchema,
    listeners: z.array(personSchema).min(10),
  }),
  /** The app on the phone: what is played, and what is read out in between. */
  breaks: z.array(z.strictObject({ id: choice, about: text })).length(5),
  cards: z.array(text).min(3),
  /** What the co-host says. */
  talk: z.strictObject({
    hello: lines,
    tried: lines,
    go: lines,
    pick: lines,
    last: lines,
    dead: lines,
    sharp: lines,
    hit: lines,
    wrong: lines,
    missed: lines,
    silent: lines,
    after: lines,
    red: lines,
    off: lines,
    howl: lines,
    tape: lines,
    bye: lines,
  }),
  /** What the people on the grass say. */
  lawn: z.strictObject({
    laugh: lines,
    odd: lines,
    come: lines,
    ears: lines,
    end: lines,
  }),
  endings: z
    .array(
      z.strictObject({
        from: z.number().int().min(1),
        title: text,
        summary: text,
      }),
    )
    .length(3),
});
export type RadioData = z.infer<typeof radioSchema>;
export const radioData = (): RadioData => radioSchema.parse(json);
