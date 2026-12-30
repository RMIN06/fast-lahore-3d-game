/** So many times the film is asked for when it does not come. */
export const TRIES = 6;
/** The campus stands and has its walking map, but no place for the film (ms). */
const NO_PLACE_MS = 25_000,
  /** The walking map never comes: longer than any computer needs for it (ms). */
  NO_MAP_MS = 240_000;
/**
 * Waiting for the film. A slow computer or a slow line must never cost a new player
 * the opening, so it is given up only when there is really nothing to wait for.
 */
export const filmNext = (now: {
  /** The game of the film runs or is asked for. */
  busy: boolean;
  /** Its first picture has been seen. */
  began: boolean;
  /** So often it was asked for already. */
  tries: number;
  /** The walking map is still being made. */
  mapComes: boolean;
  /** Everything it needs is there. */
  place: boolean;
  /** Since the campus stands (ms). */
  waited: number;
}): 'wait' | 'ask' | 'end' => {
  if (now.busy) return 'wait';
  if (now.began || now.tries >= TRIES) return 'end';
  if (now.place) return 'ask';
  return now.waited > (now.mapComes ? NO_MAP_MS : NO_PLACE_MS) ? 'end' : 'wait';
};
