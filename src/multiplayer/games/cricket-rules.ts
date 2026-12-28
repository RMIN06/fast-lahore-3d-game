import {
  count,
  inningsOver,
  matchOver,
  newMatch,
  nextInnings,
  now,
} from '../../minigames/cricket/match';
import type {
  BallResult,
  Match as Score,
  OutBy,
  Side,
} from '../../minigames/cricket/match';
import type { Match, Member } from '../protocol';
import { placeFor } from './order';

// Cricket for two teams, counted with the rules of the game for one
// (src/minigames/cricket/match.ts). Pure logic. A match is only its log, one
// letter for every ball; score, turns and target follow from it.

export const RULES = { overs: 2, wickets: 3 } as const;
const BALLS = RULES.overs * 6;
/** After so many wides and no-balls in a row the computer bowls one. */
const EXTRAS = 2;
/** More balls than this cannot be bowled. */
export const LONGEST = 2 * BALLS * (EXTRAS + 1);

/** Everything a ball can bring; its place in the list is its letter. */
const RESULTS: BallResult[] = [];
for (const extra of [undefined, 'noball'] as const) {
  const add = (r: BallResult) => RESULTS.push(extra ? { ...r, extra } : r);
  for (const runs of [0, 1, 2, 3]) add({ runs });
  for (const boundary of [4, 6] as const) add({ runs: boundary, boundary });
  for (const out of ['bowled', 'lbw', 'caught'] as const) add({ runs: 0, out });
  for (const runs of [0, 1, 2, 3])
    for (const partner of [false, true]) add({ runs, out: 'runout', partner });
}
RESULTS.push({ runs: 0, extra: 'wide' });

export const codeOf = (r: BallResult): string =>
  RESULTS.findIndex(
    (x) =>
      x.runs === r.runs &&
      x.boundary === r.boundary &&
      x.out === r.out &&
      Boolean(x.partner) === Boolean(r.partner) &&
      x.extra === r.extra,
  ).toString(36);
export const resultOf = (code: string): BallResult =>
  RESULTS[parseInt(code, 36)]!;
/** What a log looks like on the line. */
export const LOG = new RegExp(`^[0-9a-y]{0,${LONGEST}}$`);

const OUT: Record<OutBy, string> = {
  bowled: 'BOWLED!',
  caught: 'CAUGHT!',
  runout: 'RUN OUT!',
  lbw: 'LBW! Leg before wicket',
};
/** The big word for a ball that this computer has seen differently. */
export const wordOf = (r: BallResult): string =>
  r.out
    ? OUT[r.out]
    : r.boundary
      ? r.boundary === 6
        ? 'SIX!'
        : 'FOUR!'
      : r.extra === 'wide'
        ? 'Wide ball'
        : r.runs
          ? r.runs === 1
            ? 'One run'
            : `${r.runs} runs`
          : 'No run';

/** The match as one player sees it: his team is 'you'. */
export interface View {
  /** Who bats ball number `at`; `n` turns of his side are over. */
  bat?: (side: Side, at: number, n: number) => number;
  first: Side;
  /** At least four each: one batter more than wickets. */
  names: Record<Side, readonly string[]>;
  /** Players of a side; everybody faces the same number of balls. */
  size: Record<Side, number>;
}

/** The team that bats first. */
export const firstOf = (seed: number): 0 | 1 => (seed % 2 ? 1 : 0);

export function viewOf(
  match: Pick<Match, 'teams' | 'seed'>,
  mine: 0 | 1,
  nameOf: (m: Member) => string,
  picks: () => Match['picks'] = () => undefined,
): View {
  const names = (team: readonly Member[]) =>
    Array.from({ length: Math.max(RULES.wickets + 1, team.length) }, (_, i) =>
      // The other end of the pitch needs somebody; he never faces a ball.
      team[i] ? nameOf(team[i]) : 'Runner',
    );
  const you = match.teams[mine],
    them = match.teams[mine === 0 ? 1 : 0];
  return {
    first: firstOf(match.seed) === mine ? 'you' : 'them',
    names: { you: names(you), them: names(them) },
    size: { you: Math.max(1, you.length), them: Math.max(1, them.length) },
    bat: (side, at, n) => {
      const team = side === 'you' ? mine : mine === 0 ? 1 : 0;
      const size = Math.max(1, match.teams[team].length);
      return placeFor(picks(), team, 'bat', at, n, size);
    },
  };
}

/** Whose turn it is of `size` players: the same number of balls each, in order. */
export const turn = (size: number, ball: number) =>
  Math.floor((Math.min(ball, BALLS - 1) * size) / BALLS);

/** Puts the batter of the next ball at the bat. */
export function face(m: Score, view: View, at: number) {
  const i = now(m);
  const size = view.size[i.side];
  const n = turn(size, i.balls);
  i.striker = view.bat?.(i.side, at, n) ?? n;
  i.other = size > 1 ? (i.striker + 1) % size : 1;
}
/** Everybody is in the list from the start: nobody "comes in". */
function open(m: Score, view: View, at: number) {
  const i = now(m);
  i.batters = view.names[i.side].map((name) => ({ name, runs: 0, balls: 0 }));
  face(m, view, at);
}

/** Counts a log; `used` is how many balls of it could have been bowled. */
function tally(log: string, view: View): { score: Score; used: number } {
  const score = newMatch(RULES, view.first, view.names);
  open(score, view, 0);
  let used = 0;
  for (const code of log) {
    if (matchOver(score)) break;
    if (inningsOver(score)) {
      nextInnings(score);
      open(score, view, used);
    }
    count(score, resultOf(code));
    used += 1;
    face(score, view, used);
  }
  return { score, used };
}
/** The match after these balls. */
export const scoreAfter = (log: string, view: View): Score =>
  tally(log, view).score;
/** The same, and the other side has come in when an innings is over. */
export function scoreBefore(log: string, view: View): Score {
  const m = scoreAfter(log, view);
  if (inningsOver(m) && !matchOver(m)) {
    nextInnings(m);
    open(m, view, log.length);
  }
  return m;
}

const four = ['', '', '', ''];
const PLAIN: View = {
  first: 'you',
  names: { you: four, them: four },
  size: { you: 1, them: 1 },
};
/** Without balls that cannot have been bowled. */
export const clean = (log: string) => log.slice(0, tally(log, PLAIN).used);
export const isOver = (log: string) => matchOver(scoreAfter(log, PLAIN));
/** His word counts for the balls he knows; what he has not seen yet stays. */
export const merge = (mine: string, his: string) =>
  clean(his + mine.slice(his.length));

export interface Roles {
  /** The team that bats, and the places in the teams. */
  side: 0 | 1;
  bat: number;
  bowl: number;
  batter: Member;
  bowler: Member;
  /** Too many extras: the computer bowls this ball for him. */
  helped: boolean;
}
/** Who plays the ball after this log. */
export function rolesOf(
  { teams, seed, picks }: Pick<Match, 'teams' | 'seed' | 'picks'>,
  log: string,
): Roles {
  const m = scoreBefore(log, PLAIN);
  const i = now(m);
  const first = firstOf(seed);
  const side = m.innings.length === 1 ? first : first === 0 ? 1 : 0;
  const batters = teams[side],
    bowlers = teams[side === 0 ? 1 : 0];
  const place = (team: 0 | 1, role: 'bat' | 'bowl') => {
    const size = Math.max(1, teams[team].length);
    return placeFor(picks, team, role, log.length, turn(size, i.balls), size);
  };
  const bat = place(side, 'bat'),
    bowl = place(side === 0 ? 1 : 0, 'bowl');
  return {
    side,
    bat,
    bowl,
    batter: batters[bat] ?? { bot: 1 },
    bowler: bowlers[bowl] ?? { bot: 1 },
    helped:
      i.marks.length >= EXTRAS &&
      i.marks.slice(-EXTRAS).every((x) => /^(nb|wd)/.test(x)),
  };
}
