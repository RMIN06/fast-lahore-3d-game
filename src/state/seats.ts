import { seatFinder } from '../systems/seats';
import type { Under } from '../systems/seats';
import type { FurnitureItem, Vec3 } from '../systems/fixtures';
import { loadedCampus } from '../world/campus';
import { interiorLayouts } from '../world/interiors';

// The seats of the loaded campus, and which of them are in the picture now.

let find: ReturnType<typeof seatFinder> | undefined;
/** The seat at a place, if there is one. */
export function seatAt(position: Readonly<Vec3>): Under | undefined {
  const { campus } = loadedCampus;
  find ??= seatFinder(campus, interiorLayouts(campus));
  return find(position);
}

/** Set by src/game/Fixtures.tsx, which draws the chairs. Before that there are none. */
export const furnitureShown = {
  shows: (() => false) as (item: FurnitureItem) => boolean,
};

/** Would somebody who sits here sit on nothing, because the chair is not drawn? */
export const seatMissing = (under: Under | undefined): boolean =>
  under?.item !== undefined && !furnitureShown.shows(under.item);
