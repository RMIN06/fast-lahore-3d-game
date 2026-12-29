import { now, runsOf, thisOver } from './match';
import type { Match } from './match';

// What the goal of the day counts in a match (data/daily.json): your best over so
// far is the one that is being played, for the best one is kept anyway.

export function dayCounts(m: Match): Record<string, number> {
  const i = now(m);
  const of = (what: RegExp) => i.marks.filter((b) => what.test(b)).length;
  return i.side === 'you'
    ? { over: runsOf(thisOver(i)), sixes: of(/6$/), fours: of(/4$/) }
    : { wickets: i.wickets };
}
