import { z } from 'zod';
import json from '../../../data/stories/farewell.json';

const text = z.string().min(1);
const lines = z.array(text).min(2);
const place = z.strictObject({
  area: text,
  /** Share of the area's box where the search for open ground begins. */
  at: z.tuple([z.number().min(0).max(1), z.number().min(0).max(1)]),
});
/** Which body plays it: nobody with a prayer cap, because eggs fly here. */
const person = z.enum([
  'student_m1',
  'student_m2',
  'student_m4',
  'student_m5',
  'student_f1',
  'student_f2',
  'student_f3',
  'student_f4',
]);
const friends = z
  .array(z.strictObject({ id: text, name: text, person }))
  .length(5);

export const farewellSchema = z.strictObject({
  version: z.literal(2),
  /** The lawn of the day, and where the bus stands. */
  place,
  road: place,
  /** A man plays among men, a woman among women. */
  men: friends,
  women: friends,
  colours: z.array(z.string().regex(/^#[0-9a-f]{6}$/)).length(6),
  begin: lines,
  hit: lines,
  gotYou: lines,
  together: text,
  eggs: lines,
  egged: lines,
  eggedYou: lines,
  /** For men, for women. */
  cake: z.tuple([text, text]),
  cakeSpeech: lines,
  seen: lines,
  caked: text,
  revenge: text,
  sign: text,
  signed: z.array(text).length(5),
  awards: z
    .array(
      z.strictObject({
        prize: text,
        for: text,
        does: z.enum(['sleep', 'phone', 'eat']),
      }),
    )
    .length(3),
  awarded: z.array(text).length(3),
  wrongAward: lines,
  photo: text,
  photoGood: text,
  photoLate: text,
  bus: z.array(text).length(3),
  last: lines,
});
export type FarewellData = z.infer<typeof farewellSchema>;
export const farewellData: FarewellData = farewellSchema.parse(json);
