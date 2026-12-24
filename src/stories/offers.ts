import { z } from 'zod';
import json from '../../data/stories/offers.json';
import { MINIGAME_IDS } from '../minigames/schema';
import { pointInPolygon } from '../systems/campus-geometry';
import { parseTime } from '../systems/time';
import { loadedCampus } from '../world/campus';
import { placeSchema } from './kit/schema';

// Which story offers itself where and when. Pure apart from the campus data.

const time = z.string().regex(/^\d\d:\d\d$/);
export const offersSchema = z.strictObject({
  version: z.literal(1),
  offers: z.array(
    z.strictObject({
      game: z.enum(MINIGAME_IDS),
      mode: z.string().min(1),
      at: placeSchema,
      from: time,
      to: time,
      /** 0 is Monday. */
      days: z.array(z.number().int().min(0).max(6)).min(1),
      title: z.string().min(1),
      text: z.string().min(1),
    }),
  ),
});
export type StoryOffer = z.infer<typeof offersSchema>['offers'][number];

let read: StoryOffer[] | undefined;
export const storyOffers = (): StoryOffer[] =>
  (read ??= offersSchema.parse(json).offers);

export interface Here {
  spaceId: string | undefined;
  buildingId: string | undefined;
  position: readonly [number, number, number];
  day: number;
  minutes: number;
}

export function offerHere(h: Here): StoryOffer | undefined {
  return storyOffers().find((o) => {
    if (!o.days.includes(h.day)) return false;
    if (h.minutes < parseTime(o.from) || h.minutes > parseTime(o.to))
      return false;
    if (o.at.space) return o.at.space === h.spaceId;
    const area = loadedCampus.campus.areas.find((a) => a.id === o.at.area);
    return Boolean(
      !h.buildingId &&
      area?.polygon &&
      pointInPolygon([h.position[0], h.position[2]], area.polygon),
    );
  });
}
