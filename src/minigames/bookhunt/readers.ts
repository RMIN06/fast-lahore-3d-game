import type { ActName } from '../../realism/acts';
import { hash, rng } from '../../systems/npc';

// Small choices for the library of the book hunt. Plain maths, unit tested.

/** Tops of the shelf boards that are easy to see (m); art/furniture.py, `bookshelf`. */
const BOARDS = [0.892, 1.282, 1.672];

/**
 * Where a book stands in its shelf: across from the middle and the board under
 * it. Not behind the middle wall of the shelf and not at its ends.
 */
export function spotFor(key: string): { x: number; y: number } {
  const r = rng(hash(`book:${key}`));
  const side = r() < 0.5 ? -1 : 1;
  return {
    x: side * (0.14 + r() * 0.74),
    y: BOARDS[Math.floor(r() * BOARDS.length)]!,
  };
}

const ACTS: readonly ActName[] = [
  'study.read',
  'study.readHead',
  'study.write',
  'study.finger',
  'study.read',
  'study.readUp',
  'study.worry',
];

/** What somebody with this habit does at this second; it changes slowly. */
export function readerAct(habit: number, time: number): ActName {
  const slot = Math.floor(time / (24 + 20 * habit) + habit * 50);
  return ACTS[hash(`${slot}:${habit}`) % ACTS.length]!;
}

/** Chairs for the readers, spread over the whole hall; the same ones every time. */
export const pickChairs = <Chair extends { id: string }>(
  chairs: readonly Chair[],
  count: number,
): Chair[] =>
  chairs
    .map((chair) => ({ chair, r: rng(hash(`read:${chair.id}`))() }))
    .sort((a, b) => a.r - b.r)
    .slice(0, count)
    .map(({ chair }) => chair);
