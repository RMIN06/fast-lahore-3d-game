import { newRally, point, winnerOf } from '../../minigames/rally';
import type { Rally, RallyRules } from '../../minigames/rally';
import type { Match, Member } from '../protocol';

// Badminton and table tennis for two teams, with the points and the service of
// the game for one. Pure logic. A match is only its log: for every point the
// number of the team that won it, 0 or 1. Team A serves first.

export type Team = 0 | 1;
export const TEAM = ['Team A', 'Team B'] as const;
export const other = (t: Team): Team => (t === 0 ? 1 : 0);

export function rallyOf(log: string, rules: RallyRules): Rally {
  const r = newRally();
  for (const c of log) point(r, rules, c === '1' ? 1 : 0);
  return r;
}

/** Without points after the end. */
export function clean(log: string, rules: RallyRules): string {
  const { score } = rallyOf(log, rules);
  return log.slice(0, score[0] + score[1]);
}

/** His word counts for the points he knows; what he has not seen yet stays. */
export const merge = (mine: string, his: string, rules: RallyRules) =>
  clean(his + mine.slice(his.length), rules);

/** Badminton: everybody has his half. Table tennis: partners hit in turns. */
export type Doubles = 'halves' | 'turns';

/** Number 0 of a team has the left half, as he sees it, number 1 the right one. */
export const halfOf = (team: Team, b: number): 0 | 1 =>
  (team ? b > 0 : b < 0) ? 0 : 1;

/**
 * Who makes stroke `n` of point `p`. `b`: where the ball before it went across
 * the court, as Team A sees it. Everybody of a team is on the court all the time.
 */
export function hitter(
  teams: Match['teams'],
  how: Doubles,
  { server, score }: Rally,
  p: number,
  n: number,
  b?: number,
): Member {
  const team = striker(server, n);
  const list = teams[team];
  const i =
    how === 'turns'
      ? // The service goes round, and so does the one who gets it.
        Math.floor(n / 2) + Math.floor(p / (n % 2 ? 2 : 4))
      : n && b !== undefined
        ? halfOf(team, b)
        : score[server] % 2;
  return list[i % list.length] ?? { bot: 1 };
}

/** The team that makes stroke `n` of a point; 0 is the serve. */
export const striker = (server: Team, n: number): Team =>
  n % 2 ? other(server) : server;

export function resultOf(
  r: Rally,
  rules: RallyRules,
  names: readonly [string, string] = TEAM,
): string {
  const w = winnerOf(r, rules) ?? 0;
  return `${names[w]} won ${r.score[w]}–${r.score[other(w)]}`;
}
