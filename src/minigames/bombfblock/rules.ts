/** Boxes for the block: one at each corner. */
export const NEED = 4;
/** Of all the bombs somebody has earned, so many go into the bag. */
export const mostHeld = (bombs: number): number =>
  Math.min(NEED, Math.max(0, Math.floor(bombs)));
/** One to ten, as everybody counts along. */
export const URDU = [
  'ek',
  'do',
  'teen',
  'chaar',
  'paanch',
  'chhe',
  'saat',
  'aath',
  'nau',
  'das',
] as const;
