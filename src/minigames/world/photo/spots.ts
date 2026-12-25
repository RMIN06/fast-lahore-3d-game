import { z } from 'zod';
import json from '../../../../data/details/photo-hunt.json';
import type { Campus } from '../../../types/campus';
import { place, placeAt } from '../data';
import { outdoorBaseAt } from '../../../world/interiors';
import type { Vec3 } from '../../types';

// data/details/photo-hunt.json: where the pictures of the photo hunt were taken
// (by ids) and what they look at. The pictures themselves are drawn by the game:
// scripts/photo-hunt.mjs writes public/games/photo-hunt/<id>.webp.

export const photoHuntSchema = z.strictObject({
  version: z.literal(1),
  note: z.string(),
  /** Hour of all pictures (minutes after midnight). */
  minutes: z.number().min(0).max(1439),
  spots: z
    .array(
      z.strictObject({
        id: z.string().regex(/^[a-z0-9-]+$/),
        title: z.string(),
        stand: place,
        /** Looks at this place, at this height over the ground there (m). */
        look: place,
        height: z.number(),
        zoom: z.number().min(1).max(3),
      }),
    )
    .min(5),
});
export const photoHunt = photoHuntSchema.parse(json);
/** Height of the camera over the ground (between the two bodies of the game). */
export const EYE = 1.62;

export interface Spot {
  id: string;
  title: string;
  at: Vec3;
  yaw: number;
  pitch: number;
  zoom: number;
}
export function spotsOf(campus: Campus): Spot[] {
  return photoHunt.spots.map((s) => {
    const at = placeAt(campus, s.stand),
      look = placeAt(campus, s.look);
    at[1] = outdoorBaseAt(at[0], at[2]);
    look[1] = outdoorBaseAt(look[0], look[2]) + s.height;
    const dx = look[0] - at[0],
      dz = look[2] - at[2];
    return {
      id: s.id,
      title: s.title,
      at,
      yaw: Math.atan2(-dx, -dz),
      pitch: Math.atan2(look[1] - at[1] - EYE, Math.hypot(dx, dz)),
      zoom: s.zoom,
    };
  });
}
export const pictureOf = (spot: { id: string }) =>
  `${import.meta.env.BASE_URL}games/photo-hunt/${spot.id}.webp`;
