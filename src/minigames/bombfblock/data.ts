import { z } from 'zod';
import json from '../../../data/bombfblock.json';
import { place } from '../world/data';

// data/bombfblock.json: places by ids of campus.json, never by coordinates.

const end = z.union([z.literal(0), z.literal(1)]);
export const bombSchema = z.strictObject({
  version: z.literal(1),
  note: z.string(),
  /** Building of campus.json that falls down. */
  block: z.string(),
  start: place,
  /** More than four, so that finding the rest is never a dead end. */
  hides: z
    .array(
      z.strictObject({
        id: z.string(),
        /** "One is hidden …" */
        where: z.string(),
        at: place,
      }),
    )
    .min(8),
  corners: z
    .array(
      z.strictObject({
        id: z.string(),
        name: z.string(),
        /** Which end of the long and of the short side of the rooms. */
        end: z.tuple([end, end]),
        /** Where a tower stands out of the wall: farther away than the others. */
        beside: z.number().positive().optional(),
      }),
    )
    .length(4),
  /** Parked cars, for their alarms. */
  cars: place,
  /** Metres between the wall and a box. */
  beside: z.number().positive(),
  /** Where the people stand and watch. */
  line: place,
  guard: z.strictObject({
    /** Metres between the wall and his round. */
    beside: z.number().positive(),
    /** m/s */
    pace: z.number().positive(),
    /** How far his torch shows somebody (m), and half its angle (degrees). */
    sees: z.number().positive(),
    wide: z.number().positive(),
  }),
});
export type BombData = z.infer<typeof bombSchema>;
export const bombData = bombSchema.parse(json);
