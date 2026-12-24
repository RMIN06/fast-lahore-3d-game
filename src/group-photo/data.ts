import { z } from 'zod';
import json from '../../data/group-photo.json';

// The friends in the garden: who they are, where and when, what they say.

const time = z.string().regex(/^\d\d:\d\d$/);
const lines = z.array(z.string().min(1)).min(1);

export const PARTS = [
  'caller',
  'strong',
  'calm',
  'lively',
  'joker',
  'late',
] as const;
export type Part = (typeof PARTS)[number];

export const friendSchema = z.strictObject({
  id: z.string().min(1),
  name: z.string().min(1),
  body: z.enum(['male', 'female']),
  /** The first one of these figures that is built. */
  person: z.array(z.string().min(1)).min(1),
  /** Standing height (m) when it is not the figure's own. */
  height: z.number().min(1.5).max(1.95).optional(),
  color: z.string().regex(/^#[0-9a-f]{6}$/),
  part: z.enum(PARTS),
});
export type Friend = z.infer<typeof friendSchema>;

export const groupPhotoSchema = z.strictObject({
  version: z.literal(1),
  note: z.string(),
  confidence: z.enum(['placeholder', 'estimated']),
  place: z.strictObject({
    /** Ids of areas in data/campus.json. */
    area: z.string(),
    beside: z.string(),
    /** Metres. */
    within: z.number().positive(),
    awayFromPrayer: z.number().min(5),
  }),
  times: z.strictObject({
    earliest: time,
    latest: time,
    /** Minutes kept free round classes and prayers. */
    beforeClass: z.number().min(0),
    afterClass: z.number().min(0),
    beforePrayer: z.number().min(0),
    afterPrayer: z.number().min(0),
    /** Height of the sun (degrees). */
    sunAbove: z.number(),
    /** Class slots without a class for them, Monday to Friday. */
    free: z.array(z.array(z.number().int().min(0))).length(5),
  }),
  friends: z.array(friendSchema).min(4).max(7),
  lines: z.strictObject({
    call: lines,
    callHer: lines,
    gather: lines,
    hair: lines,
    late: lines,
    wait: lines,
    again: lines,
    look: lines,
    like: lines,
    thanks: lines,
    thanksHer: lines,
    none: lines,
    join: lines,
    selfie: lines,
  }),
});
export type GroupPhotoData = z.infer<typeof groupPhotoSchema>;
export type LineKind = keyof GroupPhotoData['lines'];

let read: GroupPhotoData | undefined;
export const groupPhoto = (): GroupPhotoData =>
  (read ??= groupPhotoSchema.parse(json));
