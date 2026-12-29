import type { Vec3 } from '../../minigames/types';
import type { Campus } from '../../types/campus';
import { placeRound } from '../games/aside';
import { GROUP_SIZES } from '../protocol';

/** Nearer than this to a friend you came in on his spot (m). */
const ON_THE_SPOT = 0.8;
/** So much room is kept to everybody at the new place (m). */
const ROOM = 1;
/** So many are in a room at most; numbers go on when somebody leaves. */
const MOST = Math.max(...GROUP_SIZES);

/**
 * Where `you` step to when you came in on the spot of a friend; undefined when you
 * stand free. Two who arrive together both step aside, before one hears of the
 * other's step: so everybody has places of their own, by the number of the player.
 */
export function stepAside(
  campus: Campus,
  you: string,
  feet: Vec3,
  others: readonly (readonly number[])[],
): Vec3 | undefined {
  const free = (at: Vec3, gap: number) =>
    others.every((o) => Math.hypot(o[0]! - at[0], o[2]! - at[2]) > gap);
  if (free(feet, ON_THE_SPOT)) return undefined;
  const own = ((Number(you.slice(1)) - 1) % MOST) + 1;
  // The same places on every page; those of the others are left out, taken or not.
  for (let i = own; i <= own + 3 * MOST; i += MOST) {
    const at = placeRound(campus, feet, i);
    if (at !== feet && free(at, ROOM)) return at;
  }
  // Hardly any room here: any free place is better than none.
  const any = placeRound(campus, feet, 1, (at) => free(at, ROOM));
  return any === feet ? undefined : any;
}
