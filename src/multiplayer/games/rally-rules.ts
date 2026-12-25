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

/** Who plays a point: after every point the next one of each team, in order. */
export const playerAt = (teams: Match['teams'], team: Team, p: number) =>
  teams[team][p % teams[team].length] ?? ({ bot: 1 } satisfies Member);

/** Points until it is the turn of number `place` in a team of `size`; 0 is now. */
export const turnsTo = (place: number, size: number, p: number) =>
  (((place - p) % size) + size) % size;

/** The team that makes stroke `n` of a point; 0 is the serve. */
export const striker = (server: Team, n: number): Team =>
  n % 2 ? other(server) : server;

export function resultOf(r: Rally, rules: RallyRules): string {
  const w = winnerOf(r, rules) ?? 0;
  return `${TEAM[w]} won ${r.score[w]}–${r.score[other(w)]}`;
}
