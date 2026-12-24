import { z } from 'zod';
import json from '../../../data/stories/rumours.json';
import { personSchema, placeSchema } from '../kit/schema';

const text = z.string().min(1);
/** Four ways to tell one detail: as said, and as noted. */
const detail = z
  .array(z.strictObject({ say: text, short: text.max(18) }))
  .length(4)
  .refine(
    (v) =>
      new Set(v.map((x) => x.say)).size === 4 &&
      new Set(v.map((x) => x.short)).size === 4,
    'Details must differ',
  );

export const rumoursSchema = z.strictObject({
  version: z.literal(1),
  people: z
    .array(
      z.strictObject({
        ...personSchema.shape,
        place: placeSchema,
        openers: z.array(text).min(2),
      }),
    )
    .length(8),
  scene: z.strictObject({
    day: z.number().int().min(0).max(6),
    time: z.string().regex(/^\d\d:\d\d$/),
  }),
  texts: z.strictObject({
    intro: text,
    rule: text,
    goal: text,
    source: z.array(text).min(1),
    told: z.array(text).min(1),
    toldNobody: z.array(text).min(1),
    next: text,
    known: text,
    accuse: text,
    back: text,
    confront: text,
    same: text,
    innocent: text,
    caught: text,
    missed: text,
  }),
  endings: z
    .array(
      z.strictObject({
        id: z.enum(['sharp', 'good', 'missed']),
        title: text,
        text,
        summary: text,
      }),
    )
    .length(3),
  rumours: z
    .array(
      z.strictObject({
        id: text,
        title: text,
        who: detail,
        what: detail,
        where: detail,
        when: detail,
        /** What people add to it. */
        after: z.array(text).length(4),
        truth: text,
        moral: text,
      }),
    )
    .min(10)
    .refine(
      (r) => new Set(r.map((x) => x.id)).size === r.length,
      'Every rumour once',
    ),
});
export type RumoursData = z.infer<typeof rumoursSchema>;
export type Rumour = RumoursData['rumours'][number];
export const rumoursData = (): RumoursData => rumoursSchema.parse(json);
