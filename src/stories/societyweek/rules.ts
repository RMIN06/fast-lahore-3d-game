// Who comes to the event, and how good it is. Pure logic.

export interface Week {
  members: number;
  signs: number;
  /** From what was bought. */
  guests: number;
  cheer: number;
  permission: number;
  moments: number;
}
export const newWeek = (): Week => ({
  members: 0,
  signs: 0,
  guests: 0,
  cheer: 0,
  permission: 0,
  moments: 0,
});

/** A few come by chance; every member brings a friend. */
export const guestsOf = (w: Week): number =>
  3 + w.members * 2 + w.signs + w.guests;
export const pointsOf = (w: Week): number =>
  guestsOf(w) + w.cheer + w.permission + w.moments;
/** Never more than this many bodies in the scene. */
export const MOST_GUESTS = 24;
