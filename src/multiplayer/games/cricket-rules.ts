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
  MatchRules,
  OutBy,
  Side,
} from '../../minigames/cricket/match';
import type { Match, Member } from '../protocol';
import { placeFor } from './order';

// Cricket for two teams, counted with the rules of the game for one
// (src/minigames/cricket/match.ts). Pure logic. A match is only its log, one
// letter for every ball; score, turns and target follow from it.

export type Rules = Readonly<MatchRules>;
/** What is played when nobody has chosen anything. */
export const RULES: Rules = { overs: 2, wickets: 3 };
/** The rows of the start screen (setup/cricket.ts), in their order. */
export const OVERS = [2, 5, 10] as const;
export const WICKETS = [3, 5, 10] as const;
export const rulesFor = (overs = 0, wickets = 0): Rules => ({
  overs: OVERS[overs] ?? RULES.overs,
  wickets: WICKETS[wickets] ?? RULES.wickets,
});
/** After so many wides and no-balls in a row the computer bowls one. */
const EXTRAS = 2;
/** More balls than this cannot be bowled, in the longest match. */
export const LONGEST = 2 * Math.max(...OVERS) * 6 * (EXTRAS + 1);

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
  /** Who runs at the other end while `bat` bats; undefined: the next one. */
  run?: (side: Side, bat: number) => number | undefined;
  first: Side;
  /** One batter more than wickets, at least. */
  names: Record<Side, readonly string[]>;
  /** Players of a side; everybody faces the same number of balls. */
  size: Record<Side, number>;
  /** Left out: `RULES`. */
  rules?: Rules;
}
const rulesOf = (view: View) => view.rules ?? RULES;

/** The team that bats first. */
export const firstOf = (seed: number): 0 | 1 => (seed % 2 ? 1 : 0);

export function viewOf(
  match: Pick<Match, 'teams' | 'seed'>,
  mine: 0 | 1,
  nameOf: (m: Member) => string,
  picks: () => Match['picks'] = () => undefined,
  rules: Rules = RULES,
): View {
  const names = (team: readonly Member[]) =>
    Array.from({ length: Math.max(rules.wickets + 1, team.length) }, (_, i) =>
      // The other end of the pitch needs somebody; he never faces a ball.
      team[i] ? nameOf(team[i]) : 'Runner',
    );
  const you = match.teams[mine],
    them = match.teams[mine === 0 ? 1 : 0];
  return {
    rules,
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

/**
 * How many turns of a side of `size` players are over. In the shortest match
 * everybody has the same number of balls; in a longer one the next player
 * comes with every over, and the order begins again after the last.
 */
export function turn(size: number, ball: number, { overs }: Rules = RULES) {
  const balls = overs * 6;
  const at = Math.min(ball, balls - 1);
  return overs > 2 ? Math.floor(at / 6) : Math.floor((at * size) / balls);
}

/** Puts the batter of the next ball at the bat. */
export function face(m: Score, view: View, at: number) {
  const i = now(m);
  const size = view.size[i.side];
  const n = turn(size, i.balls, rulesOf(view));
  i.striker = view.bat?.(i.side, at, n) ?? n % size;
  i.other =
    view.run?.(i.side, i.striker) ?? (size > 1 ? (i.striker + 1) % size : 1);
}
/** Everybody is in the list from the start: nobody "comes in". */
function open(m: Score, view: View, at: number) {
  const i = now(m);
  i.batters = view.names[i.side].map((name) => ({ name, runs: 0, balls: 0 }));
  face(m, view, at);
}

/** Counts a log; `used` is how many balls of it could have been bowled. */
function tally(log: string, view: View): { score: Score; used: number } {
  const score = newMatch(rulesOf(view), view.first, view.names);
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

/** What follows from a log alone, whoever plays. */
interface Stand {
  /** Balls of it that could have been bowled. */
  used: number;
  over: boolean;
  /** Before the next ball: is it the second innings, and its legal balls. */
  second: boolean;
  balls: number;
  helped: boolean;
}
const stands = new Map<string, Stand>();
/** Asked many times a second and always about the same few logs: they are kept. */
function standOf(log: string, rules: Rules): Stand {
  const key = `${rules.overs}/${rules.wickets}/${log}`;
  const known = stands.get(key);
  if (known) return known;
  const names = Array.from({ length: rules.wickets + 1 }, () => '');
  const { score, used } = tally(log, {
    first: 'you',
    names: { you: names, them: names },
    size: { you: 1, them: 1 },
    rules,
  });
  const over = matchOver(score);
  if (!over && inningsOver(score)) nextInnings(score);
  const i = now(score);
  const stand = {
    used,
    over,
    second: score.innings.length > 1,
    balls: i.balls,
    helped:
      i.marks.length >= EXTRAS &&
      i.marks.slice(-EXTRAS).every((x) => /^(nb|wd)/.test(x)),
  };
  if (stands.size > 600) stands.clear();
  stands.set(key, stand);
  return stand;
}
/** Without balls that cannot have been bowled. */
export const clean = (log: string, rules = RULES) =>
  log.slice(0, standOf(log, rules).used);
export const isOver = (log: string, rules = RULES) => standOf(log, rules).over;
/** His word counts for the balls he knows; what he has not seen yet stays. */
export const merge = (mine: string, his: string, rules = RULES) =>
  clean(his + mine.slice(his.length), rules);

/** What a friend can do in a match. */
export type Role = 'bat' | 'run' | 'wait' | 'bowl' | 'field' | 'keep';
/** What the players of a team have asked for, by their place in the team. */
export type Wishes = readonly (Role | null | undefined)[];
export const BATTING = ['bat', 'run', 'wait'] as const;
export const FIELDING = ['bowl', 'field', 'keep'] as const;

/**
 * Who runs at the other end: the friend who asked for it, else the next friend
 * after the batter who does not want to wait. Undefined: a computer player runs, and the batter decides.
 */
export function runnerOf(
  team: readonly Member[],
  bat: number,
  wishes: Wishes = [],
): number | undefined {
  const after = team
    .map((_, i) => (bat + 1 + i) % team.length)
    .filter((i) => i !== bat && 'id' in team[i]!);
  return (
    after.find((i) => wishes[i] === 'run') ??
    after.find((i) => wishes[i] !== 'wait') ??
    after[0]
  );
}
/**
 * Who comes in when the batter or the bowler wants another part: the friend who
 * has that part now, else the next friend, else the next of the computer.
 */
export function insteadOf(
  team: readonly Member[],
  who: number,
  role: Role,
  wishes: Wishes = [],
): number | undefined {
  if (team.length < 2) return undefined;
  const now =
    role === 'run'
      ? runnerOf(team, who, wishes)
      : role === 'keep'
        ? keeperOf(team, who, wishes)
        : undefined;
  return now ?? runnerOf(team, who) ?? (who + 1) % team.length;
}
/** Who keeps wicket; undefined: the computer, as long as no friend wants to. */
export function keeperOf(
  team: readonly Member[],
  bowl: number,
  wishes: Wishes = [],
): number | undefined {
  const i = team.findIndex(
    (m, k) => k !== bowl && 'id' in m && wishes[k] === 'keep',
  );
  return i < 0 ? undefined : i;
}
/** What everybody of a team does for this ball. */
export function partsOf(
  team: readonly Member[],
  first: number,
  second: number | undefined,
  bats: boolean,
): Role[] {
  const [one, two, rest] = bats
    ? BATTING
    : (['bowl', 'keep', 'field'] as const);
  return team.map((_, i) => (i === first ? one : i === second ? two : rest));
}
/** Somebody gets a part: whoever had asked for the same one has it no more. */
export const wished = (wishes: Wishes, who: number, role: Role): Wishes => {
  const list = Array.from(
    { length: Math.max(wishes.length, who + 1) },
    (_, i) =>
      wishes[i] === role && (role === 'run' || role === 'keep')
        ? null
        : (wishes[i] ?? null),
  );
  list[who] = role;
  return list;
};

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
  rules = RULES,
): Roles {
  const { second, balls, helped } = standOf(log, rules);
  const first = firstOf(seed);
  const side = !second ? first : first === 0 ? 1 : 0;
  const other = side === 0 ? 1 : 0;
  const place = (team: 0 | 1, role: 'bat' | 'bowl') => {
    const size = Math.max(1, teams[team].length);
    const n = turn(size, balls, rules);
    return placeFor(picks, team, role, log.length, n, size);
  };
  const bat = place(side, 'bat'),
    bowl = place(other, 'bowl');
  return {
    side,
    bat,
    bowl,
    batter: teams[side][bat] ?? { bot: 1 },
    bowler: teams[other][bowl] ?? { bot: 1 },
    helped,
  };
}
