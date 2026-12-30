import { z } from 'zod';

// The table of a game that everybody plays for himself. It lives as long as
// the match: nothing of it is kept.

const spot = z.number().min(-2000).max(2000);

/** What a player says of his own game: the newest word counts. */
export const eachEvent = z.strictObject({
  n: z.number().int().min(0).max(9999),
  over: z.boolean(),
  /** What helps or troubles the others (`Session.forFriends`). */
  news: z.array(z.number().int().min(0).max(99_999)).max(120).optional(),
  /** Where he stands: a game without a place of its own begins at the host. */
  at: z.tuple([spot, spot, spot]).optional(),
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
  /** Less is better (a time); nothing to show before the end. */
  low = false,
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
  const before = (a: (typeof rows)[number], b: (typeof rows)[number]) =>
    low ? a.state === 'done' && (b.state !== 'done' || a.n < b.n) : a.n > b.n;
  return rows
    .map((r) => ({ ...r, rank: 1 + rows.filter((o) => before(o, r)).length }))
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
  unit = '',
) =>
  rows.map(
    (r) =>
      `${r.rank}. ${nameOf(r.id)}: ${r.n}${unit && ` ${unit}`}${NOTE[r.state]}`,
  );

/**
 * How you did among your friends, for the first line of the card at the end:
 * "You won", "Level with Sara", "Sara is first". Empty when there is nothing to compare.
 */
export function placeOf(
  rows: readonly Row[],
  you: string,
  nameOf: (id: string) => string,
): string {
  const own = rows.find((r) => r.id === you);
  const rivals = rows.filter((r) => r.id !== you && r.state !== 'left');
  if (!own || !rivals.length || rows.every((r) => !r.n)) return '';
  const first = rows.filter((r) => r.rank === 1 && r.id !== you);
  if (own.rank > 1)
    return first.length > 1
      ? `${first.length} friends are first`
      : `${nameOf(first[0]!.id)} is first`;
  if (!first.length) return 'You won';
  return `Level with ${first.length > 1 ? `${first.length} friends` : nameOf(first[0]!.id)}`;
}

/** "3 / 5", "12 pts", "2 / 5 books": the first number is what one has. */
export const pointsIn = (score: string) =>
  Math.min(9999, Number(/\d+/.exec(score)?.[0] ?? 0));
