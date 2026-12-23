/**
 * The second hint: a blurred picture of the place, taken in the game itself
 * (reference/mystery/hints.mjs), 160 x 100, fetched only when it is asked for.
 */
export const hintPicture = (id: string): string => `/mystery/hints/${id}.webp`;
