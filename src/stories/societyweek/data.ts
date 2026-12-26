import { z } from 'zod';
import json from '../../../data/stories/societyweek.json';
import { personSchema, placeSchema } from '../kit/schema';

const text = z.string().min(1);
const lines = z.array(text).min(1);
const when = {
  day: z.number().int().min(0).max(6),
  time: z.string().regex(/^\d\d:\d\d$/),
};
const colour = z.string().regex(/^#[0-9a-f]{6}$/);

export const societySchema = z.strictObject({
  version: z.literal(2),
  helper: personSchema,
  planes: z.strictObject({
    place: placeSchema,
    ...when,
    rivals: z
      .array(
        personSchema.extend({
          clean: z.number().min(0).max(1),
          pull: z.number().min(-1).max(1),
          power: z.number().min(0).max(1),
          up: z.number(),
          before: text,
          after: lines,
        }),
      )
      .length(2),
    crowd: z.array(personSchema).min(4),
    umpire: personSchema,
    cook: personSchema,
    says: z.strictObject({
      fold: lines,
      sharp: lines,
      good: lines,
      short: lines,
      warm: lines,
      umpire: lines,
      tea: lines,
      win: lines,
      lose: lines,
    }),
  }),
  poems: z.strictObject({
    place: placeSchema,
    ...when,
    poems: z
      .array(
        z.strictObject({
          title: text,
          /** Beats a minute. */
          beat: z.number().min(60).max(140),
          /** Words between stars carry a beat. */
          lines: z.array(text).length(4),
        }),
      )
      .min(3),
    good: lines,
    bad: lines,
    crowd: z.number().int().min(6).max(20),
    drummer: z.object({
      id: z.string(),
      body: z.enum(['male', 'female']),
      shirt: z.string(),
    }),
  }),
  puddles: z.strictObject({
    place: placeSchema,
    ...when,
    boats: z
      .array(
        z.strictObject({
          id: text,
          name: text,
          color: colour,
          pace: z.number().min(0.5).max(1.2),
        }),
      )
      .length(3),
    says: z.strictObject({
      go: lines,
      frog: lines,
      stone: lines,
      drain: lines,
      win: lines,
      lose: lines,
    }),
  }),
});
export type SocietyData = z.infer<typeof societySchema>;
export const societyData = (): SocietyData => societySchema.parse(json);
