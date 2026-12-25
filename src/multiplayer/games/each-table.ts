import { z } from 'zod';

// The table of a game that everybody plays for himself. It lives as long as
// the match: nothing of it is kept.

/** What a player says of his own game: the newest word counts. */
export const eachEvent = z.strictObject({
  n: z.number().int().min(0).max(9999),
  over: z.boolean(),
  /** The room where he stands; that of the host is the room for all. */
  room: z
    .string()
    .regex(/^[\w-]{1,40}$/)
    .optional(),
});
export type EachEvent = z.infer<typeof eachEvent>;

export interface Row {
  id: string;
  /** The same for the same score. */
  rank: number;
  n: number;
  state: 'plays' | 'done' | 'left';
}

/** The best first; players of the same score stay in the order of the match. */
export function tableOf(
  ids: readonly string[],
  said: ReadonlyMap<string, EachEvent>,
  present: ReadonlySet<string>,
): Row[] {
  const rows = ids.map((id) => {
    const e = said.get(id);
    return {
      id,
      n: e?.n ?? 0,
      state: e?.over
        ? ('done' as const)
        : present.has(id)
          ? ('plays' as const)
          : ('left' as const),
    };
  });
  return rows
    .map((r) => ({ ...r, rank: 1 + rows.filter((o) => o.n > r.n).length }))
    .sort((a, b) => a.rank - b.rank);
}

/** Those for whom the table still waits. */
export const waitsFor = (rows: readonly Row[], you: string) =>
  rows.filter((r) => r.id !== you && r.state === 'plays').map((r) => r.id);

const NOTE = { plays: ' (not finished)', done: '', left: ' (left)' };
/** The final table, one line for each player. */
export const finalLines = (
  rows: readonly Row[],
  nameOf: (id: string) => string,
) => rows.map((r) => `${r.rank}. ${nameOf(r.id)}: ${r.n}${NOTE[r.state]}`);

/** "3 / 5", "12 pts", "2 / 5 books": the first number is what one has. */
export const pointsIn = (score: string) =>
  Math.min(9999, Number(/\d+/.exec(score)?.[0] ?? 0));
