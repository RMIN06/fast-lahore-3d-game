import { z } from 'zod';
import { readKept, writeKept } from '../../systems/keep';

// The week so far: the marks of the days that are over. Only on this computer.

const schema = z.object({
  version: z.literal(2),
  marks: z.array(z.number().int().min(0).max(10)).max(3),
});
export type Week = z.infer<typeof schema>;
const KEY = 'examweek';
const fresh = (): Week => ({ version: 2, marks: [] });

/** A finished week begins anew. */
export function keptWeek(): Week {
  const week = readKept(KEY, schema, fresh());
  return week.marks.length >= 3 ? fresh() : week;
}
export const keepWeek = (week: Week) => writeKept(KEY, week);
