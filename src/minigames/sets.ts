import { z } from 'zod';
import { readKept, writeKept } from '../systems/keep';

// Which set of questions comes next. Every set comes once before one comes
// again, and never the same one twice in a row; remembered in this browser.

const schema = z.record(
  z.string(),
  z.strictObject({
    /** Sets that are still to come in this round. */
    left: z.array(z.number().int().min(0)),
    last: z.number().int().min(0),
  }),
);
type Kept = z.infer<typeof schema>;

/** For browsers that keep nothing. */
let here: Kept = {};

/** @example const set = nextSet('quiz', 6, ctx.random); // 0..5 */
export function nextSet(
  game: string,
  count: number,
  random: () => number,
): number {
  const kept = { ...here, ...readKept('sets', schema, {}) };
  const old = kept[game];
  let left = old?.left.filter((n) => n < count && n !== old.last) ?? [];
  if (!left.length)
    left = Array.from({ length: count }, (_, i) => i).filter(
      (n) => count < 2 || n !== old?.last,
    );
  const next = left[Math.floor(random() * left.length)]!;
  here = {
    ...kept,
    [game]: { left: left.filter((n) => n !== next), last: next },
  };
  writeKept('sets', here);
  return next;
}
