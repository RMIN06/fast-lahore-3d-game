import {
  BALLS,
  WICKETS,
  inningsOver,
  newInnings,
  play,
} from '../../minigames/cricket/rules';
import type { Innings, Outcome } from '../../minigames/cricket/rules';
import type { Match, Member } from '../protocol';

// Cricket for two teams: one bats, then the other, each innings with the rules
// of the game for one. Pure logic. A match is only its log, one letter for
// every ball; everything else follows from it.

/** Runs, or b(owled) and c(aught). */
export type Code = '0' | '1' | '2' | '4' | '6' | 'b' | 'c';
export type Log = readonly [first: string, second: string];

/** Number of a ball in the match: the second innings starts at BALLS. */
export const LAST_BALL = 2 * BALLS - 1;

const OUTCOMES: Record<Code, Outcome> = {
  0: { runs: 0, label: 'No run' },
  1: { runs: 1, label: 'Single' },
  2: { runs: 2, label: 'Two runs' },
  4: { runs: 4, label: 'FOUR!' },
  6: { runs: 6, label: 'SIX!' },
  b: { runs: 0, out: 'bowled', label: 'Bowled!' },
  c: { runs: 0, out: 'caught', label: 'Caught!' },
};
export const labelOf = (code: string) => OUTCOMES[code as Code].label;
export const codeOf = (o: Outcome): Code =>
  o.out ? (o.out === 'bowled' ? 'b' : 'c') : (`${o.runs}` as Code);

export function inningsOf(balls: string): Innings {
  const i = newInnings();
  for (const c of balls) play(i, OUTCOMES[c as Code]);
  return i;
}

/** What the second team needs to win. */
export const targetOf = (log: Log) => inningsOf(log[0]).runs + 1;

/** Without balls that cannot have been bowled. */
export function clean(log: Log): Log {
  const first = inningsOf(log[0]);
  const a = log[0].slice(0, first.balls);
  if (!inningsOver(first)) return [a, ''];
  let b = '';
  for (const c of log[1]) {
    const i = inningsOf(b);
    if (inningsOver(i) || i.runs > first.runs) break;
    b += c;
  }
  return [a, b];
}

/** The number of the ball that comes next; undefined when the match is over. */
export function nextBall(log: Log): number | undefined {
  const first = inningsOf(log[0]);
  if (!inningsOver(first)) return first.balls;
  const second = inningsOf(log[1]);
  return inningsOver(second) || second.runs > first.runs
    ? undefined
    : BALLS + second.balls;
}

export function add(log: Log, code: Code): Log {
  const ball = nextBall(log);
  if (ball === undefined) return log;
  return ball < BALLS ? [log[0] + code, ''] : [log[0], log[1] + code];
}

/** Only the balls before this one. */
export const until = (log: Log, ball: number): Log => [
  log[0].slice(0, ball),
  log[1].slice(0, Math.max(0, ball - BALLS)),
];
export const codeAt = (log: Log, ball: number): string | undefined =>
  ball < BALLS ? log[0][ball] : log[1][ball - BALLS];

/** His word counts for the balls he knows; what he has not seen yet stays. */
export const merge = (mine: Log, his: Log): Log =>
  clean([
    his[0] + mine[0].slice(his[0].length),
    his[1] + mine[1].slice(his[1].length),
  ]);

/** Whose turn it is: everybody of a team gets the same number of balls, in order. */
const turn = (team: readonly Member[], ball: number) =>
  Math.floor(((ball % BALLS) * team.length) / BALLS);

export interface Roles {
  /** The team that bats. */
  side: 0 | 1;
  batter: Member;
  bowler: Member;
  /** Bats at the other end. */
  partner: Member | undefined;
  fielders: Member[];
}
export function rolesOf(teams: Match['teams'], ball: number): Roles {
  const side = ball < BALLS ? 0 : 1;
  const bat = teams[side],
    field = teams[side === 0 ? 1 : 0];
  const b = turn(bat, ball),
    f = turn(field, ball);
  return {
    side,
    batter: bat[b] ?? { bot: 1 },
    bowler: field[f] ?? { bot: 1 },
    partner: bat.length > 1 ? bat[(b + 1) % bat.length] : undefined,
    fielders: field.filter((_, i) => i !== f),
  };
}

export const TEAM = ['Team A', 'Team B'] as const;
const count = (n: number, what: string) => `${n} ${what}${n === 1 ? '' : 's'}`;

export function resultOf(log: Log): string {
  const a = inningsOf(log[0]),
    b = inningsOf(log[1]);
  if (a.runs === b.runs) return 'It is a tie';
  return a.runs > b.runs
    ? `${TEAM[0]} won by ${count(a.runs - b.runs, 'run')}`
    : `${TEAM[1]} won by ${count(WICKETS - b.wickets, 'wicket')}`;
}
