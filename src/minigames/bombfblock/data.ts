import { z } from 'zod';
import json from '../../../data/bombfblock.json';
import { place } from '../world/data';
import { COVERS } from './covers';

// data/bombfblock.json: places by ids of campus.json, never by coordinates.

const end = z.union([z.literal(0), z.literal(1)]);
const hide = z.strictObject({
  id: z.string(),
  /** "One is hidden …" */
  where: z.string(),
  at: place,
  /** What it is hidden under or behind (covers.ts). */
  cover: z.enum(COVERS),
  /** So high above the ground, on a low wall (m). */
  lift: z.number().min(0.4).max(1.2).optional(),
});
export const bombSchema = z.strictObject({
  version: z.literal(1),
  note: z.string(),
  /** Building of campus.json that falls down. */
  block: z.string(),
  start: place,
  /** More than four, so that finding the rest is never a dead end. */
  hides: z.array(hide).min(12),
  /** Other places, for a group of friends. */
  friendHides: z.array(hide).min(10),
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
    /** After two catches in one run he walks and sees like this. */
    easy: z.strictObject({
      pace: z.number().positive(),
      sees: z.number().positive(),
    }),
  }),
});
export type BombData = z.infer<typeof bombSchema>;
export const bombData = bombSchema.parse(json);
