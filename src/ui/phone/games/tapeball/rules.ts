// Tape-ball: street cricket with a taped tennis ball. The player bats and
// chases a target in three overs. Everything that decides a ball is here, pure
// and testable; TapeBall.tsx draws it. Distances in metres: x to the right,
// y up, z from the bat towards the bowler. Seen from behind a right-hander:
// leg side is on the left.

export const OVERS = 3,
  BALLS = 6,
  WICKETS = 3;
export type Length = 'yorker' | 'full' | 'good' | 'short';
export type Side = 'left' | 'straight' | 'right';
export type Shot = `ground-${'left' | 'right'}` | `loft-${Side}` | 'block';

export interface Delivery {
  length: Length;
  /** Where it reaches the bat. */
  x: number;
  /** Metres the tape moves it on the way (+ to the right). */
  swing: number;
  /** Release to bat (s). */
  time: number;
  slower: boolean;
}

/** A house rule for one over, called out before the first ball. */
export type Rule =
  | { id: 'aunty'; side: Side }
  | { id: 'double'; side: 'left' | 'right' }
  | { id: 'tip' }
  | { id: 'try' };

export function ruleText(rule: Rule): string {
  switch (rule.id) {
    case 'aunty':
      return rule.side === 'straight'
        ? 'Aunty is home at the end of the street. Over her wall on the full is OUT.'
        : `Aunty is home on the ${rule.side}. Over her wall on the full is OUT.`;
    case 'double':
      return `The ${rule.side} side is long today: fours and sixes there count double.`;
    case 'tip':
      return 'One tip, one hand: they may catch you with one hand after one bounce. Keep it down!';
    case 'try':
      return 'Try ball: you cannot be out on the first ball of this over.';
  }
}

export const BOUNCE: Record<Length, number> = {
  yorker: 0.5,
  full: 2.6,
  good: 5,
  short: 7.6,
};
/** Height at the bat. */
const HEIGHT: Record<Length, number> = {
  yorker: 0.08,
  full: 0.42,
  good: 0.72,
  short: 1.25,
};
export const RELEASE = { x: 0.32, y: 2.05, z: 14.5 } as const;
const STUMPS = { half: 0.17, top: 0.74 } as const;
const WIDE = 0.72;

/** The ball `t` of its way (0 release, 1 at the bat, a little more behind it). */
export function ballAt(d: Delivery, t: number): [number, number, number] {
  const z = RELEASE.z * (1 - t);
  const straight = RELEASE.x + (d.x - d.swing - RELEASE.x) * t;
  // The tape bites late.
  const x = straight + d.swing * Math.pow(Math.max(0, t), 2.6);
  const tb = 1 - BOUNCE[d.length] / RELEASE.z;
  let y: number;
  if (t <= tb) {
    const s = t / tb;
    y = RELEASE.y * (1 - s * s) + 0.35 * s * (1 - s);
  } else {
    // Up from the bounce, still rising or just over the top at the bat.
    const s = (t - tb) / (1 - tb);
    y = HEIGHT[d.length] * s * (1.7 - 0.7 * s);
  }
  return [x, Math.max(0.035, y), z];
}
export const onStumps = (d: Delivery): boolean =>
  Math.abs(d.x) < STUMPS.half && HEIGHT[d.length] < STUMPS.top;

const pick = <T>(list: readonly T[], random: () => number): T =>
  list[Math.floor(random() * list.length)]!;

/** The next ball. Later matches bring pace, swing and more variety. */
export function bowl(
  match: number,
  random: () => number = Math.random,
): Delivery {
  const hard = Math.min(1, match / 5);
  const length = pick<Length>(
    ['full', 'full', 'good', 'good', 'good', 'short', 'short', 'yorker'],
    random,
  );
  const slower = random() < 0.12 + 0.16 * hard;
  const wide = random() < 0.06;
  return {
    length,
    x: wide
      ? (random() < 0.5 ? -1 : 1) * (0.8 + random() * 0.15)
      : (random() * 2 - 1) * 0.5,
    swing:
      random() < 0.35 + 0.35 * hard
        ? (random() < 0.5 ? -1 : 1) * (0.3 + 0.4 * random())
        : 0,
    time: slower ? 1.7 + random() * 0.2 : 1.22 - 0.26 * hard + random() * 0.12,
    slower,
  };
}

// How well a shot suits the ball, 0..1: by line, then by length.
const LINE: Record<Exclude<Shot, 'block'>, Record<Side, number>> = {
  'ground-left': { left: 1, straight: 0.75, right: 0.3 },
  'ground-right': { left: 0.25, straight: 0.7, right: 1 },
  'loft-left': { left: 1, straight: 0.75, right: 0.3 },
  'loft-straight': { left: 0.65, straight: 1, right: 0.65 },
  'loft-right': { left: 0.2, straight: 0.65, right: 1 },
};
const LONG: Record<Shot, Record<Length, number>> = {
  block: { yorker: 1, full: 0.95, good: 1, short: 0.65 },
  'ground-left': { yorker: 0.25, full: 0.85, good: 0.88, short: 1 },
  'ground-right': { yorker: 0.25, full: 0.95, good: 0.9, short: 0.95 },
  'loft-left': { yorker: 0.1, full: 0.85, good: 0.72, short: 1 },
  'loft-straight': { yorker: 0.15, full: 1, good: 0.8, short: 0.45 },
  'loft-right': { yorker: 0.1, full: 0.88, good: 0.72, short: 0.85 },
};
export const lineOf = (x: number): Side =>
  x < -0.2 ? 'left' : x > 0.2 ? 'right' : 'straight';
export const suits = (shot: Shot, d: Delivery): number =>
  LONG[shot][d.length] * (shot === 'block' ? 1 : LINE[shot][lineOf(d.x)]);

/** Timing 0..1 from how early (−) or late (+) the bat came, in seconds. */
export function timing(error: number, shot: Shot): number {
  const most = shot === 'block' ? 0.24 : 0.17,
    sweet = shot === 'block' ? 0.07 : 0.032;
  const e = Math.abs(error);
  return e <= sweet ? 1 : Math.max(0, 1 - (e - sweet) / (most - sweet));
}

export interface Outcome {
  runs: number;
  out: boolean;
  wide?: boolean;
  /** Where the ball goes from the bat; undefined when it was not hit. */
  hit?: { side: Side; air: boolean; power: number };
  text: string;
  /** Early or late, for the next one. */
  note?: string;
}

const sideOf = (shot: Shot): Side =>
  shot === 'block' ? 'straight' : (shot.split('-')[1] as Side);

/** What becomes of a ball. `error` is undefined when no shot was played. */
export function resolve(
  d: Delivery,
  shot: Shot | undefined,
  error: number | undefined,
  rule: Rule,
  ball: number,
  random: () => number = Math.random,
): Outcome {
  const safe = rule.id === 'try' && ball === 0;
  const out = (text: string, rest: Partial<Outcome> = {}): Outcome =>
    safe
      ? { runs: 0, out: false, ...rest, text: `${text} But it was a try ball!` }
      : { runs: 0, out: true, ...rest, text };
  if (!shot || error === undefined) {
    if (Math.abs(d.x) > WIDE)
      return { runs: 1, out: false, wide: true, text: 'Wide! One run.' };
    return onStumps(d)
      ? out('Bowled! The crate is flying.')
      : { runs: 0, out: false, text: 'Left alone.' };
  }
  const t = timing(error, shot);
  const note =
    Math.abs(error) < 0.035 ? 'Perfect timing' : error < 0 ? 'Early' : 'Late';
  if (t === 0)
    return onStumps(d)
      ? out('Bowled!', { note })
      : { runs: 0, out: false, text: 'Beaten!', note };
  const side = sideOf(shot);
  if (shot === 'block')
    return t > 0.75 && random() < 0.4
      ? {
          runs: 1,
          out: false,
          hit: { side, air: false, power: 0.3 },
          text: 'Soft hands, quick single.',
          note,
        }
      : {
          runs: 0,
          out: false,
          hit: { side, air: false, power: 0.12 },
          text: 'Blocked.',
          note,
        };
  const air = shot.startsWith('loft');
  const c = 0.5 * suits(shot, d) + 0.5 * t + (random() - 0.5) * 0.1;
  const hit = { side, air, power: Math.max(0.15, Math.min(1, c)) };
  const twice = rule.id === 'double' && rule.side === side ? 2 : 1;
  const runs = (n: number, text: string): Outcome => ({
    runs: n >= 4 ? n * twice : n,
    out: false,
    hit,
    text: n >= 4 && twice === 2 ? `${text} Counts double: ${n * 2}!` : text,
    note,
  });
  const tip = rule.id === 'tip' ? 0.25 : 0;
  if (air) {
    if (c >= 0.7 && rule.id === 'aunty' && rule.side === side)
      return out('Into Aunty’s house! Out, and you get the ball.', {
        hit,
        note,
      });
    if (c >= 0.85) return runs(6, 'SIX! Over the wall!');
    if (c >= 0.72) return runs(4, 'Four! One bounce, into the wall.');
    if (c >= 0.6) return runs(2, 'Over the fielder, two runs.');
    if (random() < (c >= 0.45 ? 0.5 : 0.75) + tip)
      return out('In the air… and caught!', { hit, note });
    return runs(
      c >= 0.45 ? 1 : 0,
      c >= 0.45 ? 'Dropped! One run.' : 'Dropped!',
    );
  }
  if (c >= 0.85) return runs(4, 'Four! Straight past them.');
  if (c >= 0.7) return runs(2, 'Into the gap, two runs.');
  if (c >= 0.52) return runs(1, 'Pushed for one.');
  if (c >= 0.36) return runs(0, 'Straight to the fielder.');
  return random() < 0.3 + tip
    ? out(
        rule.id === 'tip'
          ? 'One tip, one hand… caught!'
          : 'Edged and caught behind!',
        { hit: { ...hit, air: true }, note },
      )
    : runs(0, 'Edged, but safe.');
}

// ---- the match ----

export const TEAMS = [
  'Corner Shop XI',
  'Rooftop Rangers',
  'Water Tank United',
  'Samosa Strikers',
  'Back Gate Boys',
  'Night Bulb Eleven',
] as const;

export interface Match {
  /** 0 for the first team, then the next one… */
  number: number;
  target: number;
  runs: number;
  wickets: number;
  /** Balls bowled, wides not counted. */
  balls: number;
  /** One rule per over. */
  rules: Rule[];
  /** What each ball of this over brought: "4", "W", "wd". */
  over: string[];
  /** Runs of the overs that are finished. */
  overs: number[];
  /** Runs in all matches of this street tour. */
  total: number;
  state: 'on' | 'won' | 'lost';
}

function newRules(random: () => number): Rule[] {
  const sides: Side[] = ['left', 'straight', 'right'];
  const all: Rule[] = [
    { id: 'aunty', side: pick(sides, random) },
    { id: 'double', side: random() < 0.5 ? 'left' : 'right' },
    { id: 'tip' },
    { id: 'try' },
  ];
  // Three different ones, in any order.
  for (let i = all.length - 1; i > 0; i -= 1) {
    const j = Math.floor(random() * (i + 1));
    [all[i], all[j]] = [all[j]!, all[i]!];
  }
  return all.slice(0, OVERS);
}

export const newMatch = (
  number = 0,
  total = 0,
  random: () => number = Math.random,
): Match => ({
  number,
  target: 20 + number * 5 + Math.floor(random() * 5),
  runs: 0,
  wickets: 0,
  balls: 0,
  rules: newRules(random),
  over: [],
  overs: [],
  total,
  state: 'on',
});

export const overOf = (m: Match) => Math.min(OVERS - 1, m.overs.length);
export const ruleOf = (m: Match): Rule => m.rules[overOf(m)]!;
export const ballsLeft = (m: Match) => OVERS * BALLS - m.balls;

/** Writes a ball into the book. True when the over is finished. */
export function count(m: Match, o: Outcome): boolean {
  m.runs += o.runs;
  m.total += o.runs;
  m.over.push(o.wide ? 'wd' : o.out ? 'W' : String(o.runs));
  if (!o.wide) m.balls += 1;
  if (o.out) m.wickets += 1;
  if (m.runs >= m.target) m.state = 'won';
  else if (m.wickets >= WICKETS || m.balls >= OVERS * BALLS) m.state = 'lost';
  const done = !o.wide && m.balls % BALLS === 0;
  return done && m.state === 'on';
}
/** Starts the next over's page. */
export function nextOver(m: Match): void {
  m.overs.push(m.runs - m.overs.reduce((s, n) => s + n, 0));
  m.over = [];
}

/** "Won with 4 balls left", "Lost by 3 runs". */
export function verdict(m: Match): string {
  if (m.state === 'won') {
    const left = ballsLeft(m);
    return left
      ? `Won with ${left} ${left === 1 ? 'ball' : 'balls'} left`
      : 'Won off the last ball';
  }
  const short = m.target - 1 - m.runs;
  return short === 0
    ? 'A tie. In our street that is a loss!'
    : `Lost by ${short} ${short === 1 ? 'run' : 'runs'}`;
}
