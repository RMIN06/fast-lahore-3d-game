import { z } from 'zod';
import json from '../../../data/world-games.json';
import { centroid } from '../../systems/geometry-utils';
import type { Campus } from '../../types/campus';
import type { Vec3 } from '../types';

// data/world-games.json: where the games around the campus are played, by ids.

export const place = z.strictObject({
  ref: z.string().regex(/^(gate|area|entry):[\w/-]+$/),
  /** Metres to the east and to the south of it. */
  aside: z.tuple([z.number(), z.number()]).optional(),
});
export type PlaceRef = z.infer<typeof place>;

export const worldGamesSchema = z.strictObject({
  version: z.literal(1),
  note: z.string(),
  rain: z
    .array(
      z.strictObject({
        id: z.string(),
        label: z.string(),
        from: place,
        /** A friend waits here with one more page. */
        via: place,
        viaName: z.string(),
        to: place,
        /** What the goal is called in a sentence. */
        end: z.string(),
      }),
    )
    .min(1),
  fog: z.strictObject({
    start: place,
    /** Friends and strangers stand on the paths around these. */
    around: z.array(place).min(1),
  }),
  race: z
    .array(
      z.strictObject({
        id: z.string(),
        label: z.string(),
        stops: z.array(place).min(2),
      }),
    )
    .min(1),
  night: z.strictObject({
    start: place,
    breakers: z
      .array(
        z.strictObject({
          at: place,
          /** The door of the box looks this way. */
          faces: place,
          confidence: z.literal('placeholder'),
        }),
      )
      .length(4),
  }),
  kites: z.strictObject({
    stand: place,
    /** The wind blows, and the player looks, towards this. */
    toward: place,
  }),
});
export const worldGames = worldGamesSchema.parse(json);

/** The point a reference stands for, on the ground. Throws for an unknown id: tests check them all. */
export function placeAt(campus: Campus, { ref, aside }: PlaceRef): Vec3 {
  const [kind, id = ''] = ref.split(':');
  let at: readonly number[] | null | undefined;
  if (kind === 'gate') at = campus.gates.find((g) => g.id === id)?.position;
  else if (kind === 'area') {
    const polygon = campus.areas.find((a) => a.id === id)?.polygon;
    at = polygon && centroid(polygon);
  } else {
    const [building, entry] = id.split('/');
    at = campus.buildings
      .find((b) => b.id === building)
      ?.entries?.find((e) => e.id === entry)?.position;
  }
  if (!at) throw new Error(`Unknown place ${ref}`);
  return [at[0]! + (aside?.[0] ?? 0), 0, at[1]! + (aside?.[1] ?? 0)];
}
