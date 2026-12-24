import { z } from 'zod';
import json from '../../../data/stories/societyweek.json';
import { personSchema, placeSchema } from '../kit/schema';

const text = z.string().min(1);
const answer = z.strictObject({
  text,
  score: z.number().int().min(0).max(2),
  reply: text,
});

export const societySchema = z.strictObject({
  version: z.literal(1),
  helper: personSchema,
  societies: z
    .array(
      z.strictObject({
        id: z.enum(['planes', 'poems', 'puddles']),
        title: text,
        motto: text,
        color: z.string().regex(/^#[0-9a-f]{6}$/),
        place: placeSchema,
        /** Of the event: an hour, or when Maghrib has been prayed. */
        time: z.union([
          z.literal('after-maghrib'),
          z.string().regex(/^\d\d:\d\d$/),
        ]),
        weather: z.enum(['fair', 'rain']),
        show: z.enum(['planes', 'lamps', 'boats']),
        why: text,
        /** After "The purpose is that …". */
        pitch: text,
        event: z.strictObject({
          title: text,
          text,
          moments: z
            .array(z.strictObject({ text, options: z.array(answer).length(3) }))
            .length(2),
          result: text,
        }),
      }),
    )
    .length(3),
  intro: text,
  start: z.array(text).min(1),
  students: z
    .array(
      z.strictObject({
        ...personSchema.shape,
        hello: text,
        pitches: z
          .array(z.strictObject({ text, joins: z.boolean(), reply: text }))
          .length(3)
          .refine(
            (p) => p.filter((x) => x.joins).length === 1,
            'Exactly one pitch wins somebody',
          ),
      }),
    )
    .length(8),
  /** So many people can be asked on Monday. */
  talks: z.number().int().min(1).max(8),
  wednesday: z.strictObject({
    title: text,
    text,
    posters: z.strictObject({
      goal: text,
      text,
      places: z.array(placeSchema).length(3),
    }),
    money: z.strictObject({
      text,
      options: z
        .array(
          z.strictObject({
            id: text,
            text,
            reply: text,
            /** More people come, and they have a better time. */
            guests: z.number().int().min(0),
            cheer: z.number().int().min(0),
          }),
        )
        .length(4),
    }),
    permission: z.strictObject({
      who: personSchema,
      text,
      options: z.array(answer).length(3),
    }),
  }),
  friday: z.strictObject({ title: text, text, door: z.array(text).min(1) }),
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
export type SocietyData = z.infer<typeof societySchema>;
export type Society = SocietyData['societies'][number];
export const societyData = (): SocietyData => societySchema.parse(json);
