import type { Pack } from '../../realism/acts/types';
import type { Campus } from '../../types/campus';
import { pointInPolygon } from '../campus-geometry';
import type { InteriorLayout } from '../interior';
import type { Vec3 } from '../npc';
import { cafe } from './cafe';
import { photo } from './photo';
import { social } from './social';
import { study } from './study';
import type { ActContext, ActWish, Picker, Place } from './types';

export { spreadOf, tableFinder } from './cafe';
export { momentOf, yawTo } from './moment';
export type { Moment } from './moment';
export type { ActContext, ActWish, Neighbour, Picker, Place } from './types';

// Who does what. src/game/Npcs.tsx asks four times a second and keeps the answer;
// the first picker that has one decides. No answer: talk, phone or idling as ever.

/** People further apart than this do not notice each other (m). */
export const NEIGHBOURS = 3;

/** A group photo needs everybody in it; a greeting is short, so tea and notes can wait for it. */
export const PICKERS: readonly (readonly [Pack, Picker])[] = [
  ['photo', photo],
  ['social', social],
  ['cafe', cafe],
  ['study', study],
];

export function pickAct(
  context: ActContext,
  pickers: readonly (readonly [string, Picker])[] = PICKERS,
): ActWish | undefined {
  for (const [, pick] of pickers) {
    const wish = pick(context);
    if (wish) return wish;
  }
  return undefined;
}

/** Finds the room or area of a spot. */
export function placeFinder(
  campus: Campus,
  layouts: readonly InteriorLayout[],
): (at: Vec3, spaceId?: string) => Place {
  const rooms = new Map<string, Place>();
  for (const layout of layouts)
    for (const floor of layout.floors)
      for (const { spaceId, kind } of floor.rooms)
        rooms.set(spaceId, { id: spaceId, kind, indoors: true });
  const areas = campus.areas.flatMap(({ id, kind, polygon }) =>
    polygon ? [{ polygon, place: { id, kind, indoors: false } }] : [],
  );
  const open: Place = { kind: 'outdoors', indoors: false };
  return (at, spaceId) =>
    (spaceId && rooms.get(spaceId)) ||
    areas.find((a) => pointInPolygon([at[0], at[2]], a.polygon))?.place ||
    open;
}
