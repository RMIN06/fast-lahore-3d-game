import words from './commentary-words.json';
import type { Tongue } from '../sports/commentary';

export { canSay, MOST_BALLS, MOST_RUNS, needText } from './commentary-need';

// What the two commentators say. Both are invented: Edward speaks English,
// Zubair Urdu (on the screen in Roman letters, the way students write it).
// The lines are written in scripts/commentary/en.json and ur.json, cut into
// phrases that say how each is spoken; scripts/commentary-lines.mjs makes the
// words of this file from them, and the list for the voices. The id of a line
// is its slot and its place.
//
// A line about a ball on its way ends open: the voice stays up, and what comes
// of it follows in the same breath.

export { NAMES } from '../sports/commentary';
export type { Tongue } from '../sports/commentary';

/**
 * When something is said. A slot that ends in `+` is the answer of the second
 * man; `by-` a bowler who begins, `in-` a batter of theirs who comes in.
 */
export type Slot = keyof typeof words.en;

export const LINES: Record<Tongue, Record<Slot, readonly string[]>> = words;
