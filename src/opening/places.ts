import { z } from 'zod';
import json from '../../data/opening.json';
import { place, placeAt } from '../minigames/world/data';
import type { Campus } from '../types/campus';

// data/opening.json: where the shots of the opening are taken, by ids of campus.json.

const line = z.strictObject({ from: place, to: place });
export const openingSchema = z.strictObject({
  version: z.literal(1),
  note: z.string(),
  /** The two paths from the gate through the garden, flowers between them. */
  lane: line,
  /** The paved way from the fountain in the court to the block. */
  arm: line,
  /** The last run, to the door. */
  door: z.array(place).min(2),
  /** Where the car comes. */
  crossing: place,
  /** Where the cricket ball flies. */
  ground: place,
  classroom: place,
});
export const openingData = openingSchema.parse(json);

/** A straight way: metres along it and to the right of its middle. */
export interface Line {
  from: readonly [number, number];
  /** Along, and to the right. */
  ahead: readonly [number, number];
  right: readonly [number, number];
  long: number;
  /** Who walks along it looks this way. */
  yaw: number;
}
export function lineOf(campus: Campus, of: z.infer<typeof line>): Line {
  const a = placeAt(campus, of.from),
    b = placeAt(campus, of.to),
    x = b[0] - a[0],
    z = b[2] - a[2],
    long = Math.hypot(x, z),
    ahead = [x / long, z / long] as const;
  return {
    from: [a[0], a[2]],
    ahead,
    right: [-ahead[1], ahead[0]],
    long,
    yaw: Math.atan2(-ahead[0], -ahead[1]),
  };
}
