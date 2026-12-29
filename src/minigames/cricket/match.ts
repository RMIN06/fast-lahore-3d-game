// A match of two sides on a small ground: toss, overs, wickets, target. Pure
// counting, no pictures and no luck. The laws are the usual ones, only shorter:
// five wickets, 2, 5 or 10 overs, a no-ball gives a run and a free hit.

export type Side = 'you' | 'them';
export type OutBy = 'bowled' | 'caught' | 'runout' | 'lbw';
export type Extra = 'noball' | 'wide';

/** What one ball brought. */
export interface BallResult {
  /** Runs off the bat or run between the wickets. */
  runs: number;
  /** Boundary, when that is where the runs came from. */
  boundary?: 4 | 6 | undefined;
  out?: OutBy | undefined;
  /** Caught by the keeper. */
  by?: 'keeper' | undefined;
  /** Run out: was it the partner? */
  partner?: boolean | undefined;
  extra?: Extra | undefined;
}

export interface Card {
  name: string;
  runs: number;
  balls: number;
  out?: OutBy | undefined;
}
export interface Innings {
  side: Side;
  runs: number;
  wickets: number;
  /** Legal balls. */
  balls: number;
  extras: number;
  freeHit: boolean;
  /** Short marks of every ball: "4", "•", "W", "nb1", "wd". */
  marks: string[];
  batters: Card[];
  /** Who faces and who waits at the other end (index in `batters`). */
  striker: number;
  other: number;
}
export interface MatchRules {
  overs: number;
  wickets: number;
}
export interface Match {
  rules: MatchRules;
  /** One or two innings; the last one is being played. */
  innings: Innings[];
  first: Side;
  names: Record<Side, readonly string[]>;
  /** A given target instead of a first innings (the quick game). */
  given?: number | undefined;
}

export const other = (s: Side): Side => (s === 'you' ? 'them' : 'you');

const newInnings = (side: Side, names: readonly string[]): Innings => ({
  side,
  runs: 0,
  wickets: 0,
  balls: 0,
  extras: 0,
  freeHit: false,
  marks: [],
  batters: names.slice(0, 2).map((name) => ({ name, runs: 0, balls: 0 })),
  striker: 0,
  other: 1,
});

export function newMatch(
  rules: MatchRules,
  first: Side,
  names: Record<Side, readonly string[]>,
  given?: number,
): Match {
  if (names[first].length <= rules.wickets)
    throw new Error('cricket: a side needs one batter more than wickets');
  return {
    rules,
    first,
    names,
    given,
    innings: [newInnings(first, names[first])],
  };
}

export const now = (m: Match): Innings => m.innings[m.innings.length - 1]!;

/** Runs that win for the side batting now; none in the first innings. */
export const target = (m: Match): number | undefined =>
  m.given ?? (m.innings.length === 2 ? m.innings[0]!.runs + 1 : undefined);

export const ballsLeft = (m: Match) => m.rules.overs * 6 - now(m).balls;
export const needed = (m: Match) => {
  const t = target(m);
  return t === undefined ? undefined : Math.max(0, t - now(m).runs);
};

export function inningsOver(m: Match): boolean {
  const i = now(m);
  return (
    i.wickets >= m.rules.wickets ||
    i.balls >= m.rules.overs * 6 ||
    i.runs >= (target(m) ?? Infinity)
  );
}
const last = (m: Match) => m.innings.length === 2 || m.given !== undefined;
export const matchOver = (m: Match) => last(m) && inningsOver(m);

/** The other side comes in to bat. */
export function nextInnings(m: Match): Innings {
  if (last(m) || !inningsOver(m))
    throw new Error('cricket: the innings is not over');
  const side = other(m.first);
  const i = newInnings(side, m.names[side]);
  m.innings.push(i);
  return i;
}

const swap = (i: Innings) => {
  const s = i.striker;
  i.striker = i.other;
  i.other = s;
};

export const markOf = (r: BallResult): string =>
  r.extra === 'wide'
    ? 'wd'
    : (r.extra === 'noball' ? 'nb' : '') +
      (r.out ? 'W' : r.runs ? String(r.runs) : r.extra ? '' : '•');

/** Counts one ball. A free hit can only end in a run out. */
export function count(m: Match, r: BallResult): BallResult {
  const i = now(m);
  if (inningsOver(m)) return r;
  const free = i.freeHit || r.extra === 'noball';
  const out = r.out && (r.out === 'runout' || !free) ? r.out : undefined;
  const real: BallResult = out === r.out ? r : { ...r, out };
  const man = i.batters[i.striker]!;
  const extra = r.extra ? 1 : 0;
  i.runs += r.runs + extra;
  i.extras += extra;
  if (r.extra !== 'wide') {
    man.runs += r.runs;
    man.balls += 1;
  }
  if (!r.extra) i.balls += 1;
  i.freeHit = r.extra === 'noball' || (i.freeHit && r.extra === 'wide');
  i.marks.push(markOf(real));
  // Runs that were really run change the ends; boundaries do not.
  if (!r.boundary && r.runs % 2) swap(i);
  if (out) {
    i.wickets += 1;
    // `partner` was the partner when the ball was bowled; the runs may have
    // changed the names since.
    const goes = Boolean(r.partner) !== (!r.boundary && r.runs % 2 === 1);
    const seat = goes ? 'other' : 'striker';
    i.batters[i[seat]]!.out = out;
    const next = m.names[i.side][i.batters.length];
    if (i.wickets < m.rules.wickets && next) {
      i.batters.push({ name: next, runs: 0, balls: 0 });
      i[seat] = i.batters.length - 1;
    }
  }
  if (!r.extra && i.balls % 6 === 0 && !inningsOver(m)) swap(i);
  return real;
}

export type Ending =
  | { winner: Side; by: 'runs' | 'wickets'; margin: number }
  | { winner?: undefined; by: 'tie'; margin: 0 };

export function ending(m: Match): Ending | undefined {
  if (!matchOver(m)) return undefined;
  const i = now(m);
  const goal = target(m)!;
  if (i.runs >= goal)
    return {
      winner: i.side,
      by: 'wickets',
      margin: m.rules.wickets - i.wickets,
    };
  if (i.runs === goal - 1) return { by: 'tie', margin: 0 };
  return { winner: other(i.side), by: 'runs', margin: goal - 1 - i.runs };
}

/** "1.4" style overs. */
export const overs = (balls: number) => `${Math.floor(balls / 6)}.${balls % 6}`;
export const scoreOf = (i: Innings) => `${i.runs}/${i.wickets}`;

/** The marks of the over that is being bowled. */
export function thisOver(i: Innings): string[] {
  // Count back to the last legal ball that ended an over.
  let legal = i.balls % 6 || (i.marks.length ? 6 : 0);
  if (i.balls % 6 === 0 && /^(nb|wd)/.test(i.marks.at(-1) ?? '')) legal = 0;
  const list: string[] = [];
  for (let k = i.marks.length - 1; k >= 0; k -= 1) {
    const m = i.marks[k]!;
    if (!/^(nb|wd)/.test(m)) {
      if (legal === 0) break;
      legal -= 1;
    }
    list.unshift(m);
  }
  return list;
}

/** Runs of these balls, with their extras. */
export const runsOf = (marks: readonly string[]): number =>
  marks.reduce(
    (sum, m) =>
      sum + (/^(nb|wd)/.test(m) ? 1 : 0) + Number(/\d+$/.exec(m)?.[0] ?? 0),
    0,
  );

const s = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;

/** "14 needed from 8 balls", or how the first innings stands. */
export function situation(m: Match): string {
  const n = needed(m);
  const left = ballsLeft(m);
  return n === undefined
    ? `${s(left, 'ball')} left`
    : `${n} needed from ${s(left, 'ball')}`;
}

/** The yellow end of the strip: what is still needed, in two short lines. */
export function toGo(m: Match): readonly [big: string, small: string] {
  if (matchOver(m)) return ['Result', 'match over'];
  if (inningsOver(m)) return ['Break', 'innings over'];
  const left = ballsLeft(m),
    runs = needed(m);
  const balls = `${left} ball${left === 1 ? '' : 's'}`;
  if (now(m).freeHit) return ['Free hit', balls];
  return runs === undefined
    ? [String(left), left === 1 ? 'ball left' : 'balls left']
    : [`Need ${runs}`, `from ${balls}`];
}

/** `names`: what the two teams are called, when they have names. */
export function verdict(
  m: Match,
  names?: Readonly<Record<Side, string>>,
): string {
  const e = ending(m);
  if (!e) return '';
  if (!e.winner) return 'A tie! Nobody wins, nobody carries the bags';
  const who = names
    ? `${names[e.winner]} win`
    : e.winner === 'you'
      ? 'You win'
      : 'They win';
  return e.by === 'runs'
    ? `${who} by ${s(e.margin, 'run')}`
    : `${who} with ${s(e.margin, 'wicket')} in hand`;
}
