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

/** Bent over the book, and sitting up; neighbours never do the same kind. */
const LOW: readonly ActName[] = [
  'study.read',
  'study.write',
  'study.readHead',
  'study.finger',
];
const HIGH: readonly ActName[] = [
  'study.readUp',
  'study.leanBack',
  'study.readUp',
  'study.think',
];

/** What a reader does at this second; it changes slowly. */
export function readerAct(
  habit: number,
  upright: boolean,
  time: number,
): ActName {
  const slot = Math.floor(time / (24 + 20 * habit) + habit * 50);
  const acts = upright ? HIGH : LOW;
  return acts[hash(`${slot}:${habit}`) % acts.length]!;
}

interface Chair {
  id: string;
  position: readonly [number, number, number];
  yaw: number;
}
/** Chairs of one row stand this close (m). */
const BESIDE = 0.75;

/** Rows of chairs side by side that look the same way. */
export function rowsOf<C extends Chair>(chairs: readonly C[]): C[][] {
  const rows: C[][] = [];
  const left = new Set(chairs);
  const along = (c: C) =>
    c.position[0] * Math.cos(c.yaw) - c.position[2] * Math.sin(c.yaw);
  for (const first of chairs) {
    if (!left.delete(first)) continue;
    const row = [first];
    for (const a of row)
      for (const b of left)
        if (
          Math.abs(Math.sin((a.yaw - b.yaw) / 2)) < 0.1 &&
          Math.hypot(
            a.position[0] - b.position[0],
            a.position[2] - b.position[2],
          ) < BESIDE
        ) {
          left.delete(b);
          row.push(b);
        }
    rows.push(row.sort((a, b) => along(a) - along(b)));
  }
  return rows;
}

/** Readers in twos and threes with free chairs between them, in every row. */
export function pickChairs<C extends Chair>(
  chairs: readonly C[],
): { chair: C; upright: boolean }[] {
  const out: { chair: C; upright: boolean }[] = [];
  for (const row of rowsOf(chairs)) {
    const r = rng(hash(`row:${row[0]!.id}`));
    let at = Math.floor(r() * 3);
    while (at + 2 <= row.length) {
      const size = r() < 0.5 ? 2 : 3;
      const first = r() < 0.5;
      row
        .slice(at, at + size)
        .forEach((chair, k) =>
          out.push({ chair, upright: (k % 2 === 0) === first }),
        );
      at += size + (r() < 0.5 ? 2 : 3);
    }
  }
  return out;
}
