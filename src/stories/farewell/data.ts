import { z } from 'zod';
import json from '../../../data/stories/farewell.json';
import { AFTER_MAGHRIB } from '../../systems/prayer-times';
import { personSchema, placeSchema } from '../kit/schema';

const text = z.string().min(1);
/** [who, text] */
const line = z.tuple([text, text]);
const ask = z.strictObject({
  who: text,
  text,
  options: z
    .array(
      z.strictObject({
        text,
        reply: line,
        /** What of it is told at the end. */
        keep: text,
      }),
    )
    .length(3),
});

export const farewellSchema = z.strictObject({
  version: z.literal(1),
  day: z.number().int().min(0).max(6),
  friends: z.array(personSchema).length(3),
  guard: personSchema,
  intro: z.strictObject({ title: text, text }),
  begin: z.array(line).min(1),
  stops: z
    .array(
      z.strictObject({
        id: text,
        goal: text,
        place: placeSchema,
        /** Minutes before sunset. */
        before: z.number().min(0),
        lines: z.array(line).min(1),
        ask,
      }),
    )
    .length(5),
  picture: z.strictObject({ count: text, caption: text, look: line, text }),
  /** Between the picture and the way to the gate everybody prays. */
  maghrib: z.strictObject({ title: text, text }),
  end: z.strictObject({
    goal: text,
    place: placeSchema,
    /** Minutes after sunset: time for Maghrib in between. */
    after: z.number().min(AFTER_MAGHRIB),
    guard: z.array(line).min(1),
    ask,
  }),
  endings: z.strictObject({
    cards: z.array(z.strictObject({ title: text, text })).length(3),
    summary: text,
  }),
});
export type FarewellData = z.infer<typeof farewellSchema>;
export type Line = z.infer<typeof line>;
export const farewellData = (): FarewellData => farewellSchema.parse(json);
