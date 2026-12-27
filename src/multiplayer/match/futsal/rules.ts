// Futsal rules (GAMEPLAY_SPEC §7): two halves with a clock, a golden goal and
// penalties after a draw, and what happens when the ball leaves the court
// (lines.ts finds that). Pure logic.

export type Team = 0 | 1;
export const other = (team: Team): Team => (team === 0 ? 1 : 0);

/** How the ball comes back into play. */
export type RestartKind =
  'kickoff' | 'kickin' | 'corner' | 'clearance' | 'free';

export interface Restart {
  kind: RestartKind;
  /** The side that takes it. */
  team: Team;
  /** Where the ball is put (court metres along and across). */
  a: number;
  b: number;
  /** The ball is still being fetched, or lies there and may be kicked. */
  ready: boolean;
  /** Seconds left to kick it once it is ready. */
  left: number;
}

export interface Match {
  score: [number, number];
  /** 3 is the golden goal. */
  half: 1 | 2 | 3;
  /** Seconds left in the half. */
  clock: number;
  halfSeconds: number;
  /** Seconds of golden goal after a draw; 0 = a draw is a draw. */
  extra: number;
  phase: 'play' | 'restart' | 'goal' | 'halftime' | 'over';
  /** Team taking the next kick-off. */
  kickoff: Team;
  /** Seconds left of the goal/half-time pause. */
  pause: number;
  restart: Restart | undefined;
  /** The way team 0 attacks: +1 or −1 along the court. */
  ends: 1 | -1;
}

export const GOAL_PAUSE = 2;
export const HALFTIME_PAUSE = 3;
/** Seconds to take a kick-in, corner, clearance or free kick. */
export const RESTART_SECONDS = 4;
/** The others keep this far away from it (m). */
export const AWAY = 3;

export const newMatch = (halfSeconds: number, extra = 0): Match => ({
  score: [0, 0],
  half: 1,
  clock: halfSeconds,
  halfSeconds,
  extra,
  phase: 'play',
  kickoff: 0,
  pause: 0,
  restart: undefined,
  ends: 1,
});

/** The way a team attacks now. */
export const attacks = (m: Match, team: Team): 1 | -1 =>
  (team === 0) === (m.ends === 1) ? 1 : -1;

export type MatchEvent =
  /** Players line up for a kick-off. */
  | 'kickoff'
  | 'halftime'
  /** Level after two halves: golden goal. */
  | 'extra'
  | 'over'
  /** The four seconds are gone: `late` says who gets the ball. */
  | 'late';

/** The time of this half is up. */
function endHalf(m: Match): MatchEvent {
  m.clock = 0;
  m.restart = undefined;
  const level = m.score[0] === m.score[1];
  if (m.half === 1 || (m.half === 2 && level && m.extra > 0)) {
    const first = m.half === 1;
    m.half = first ? 2 : 3;
    m.clock = first ? m.halfSeconds : m.extra;
    m.phase = 'halftime';
    m.pause = HALFTIME_PAUSE;
    // The other team kicks off the second half, and both change ends.
    m.kickoff = first ? 1 : 0;
    if (first) m.ends = -1;
    return first ? 'halftime' : 'extra';
  }
  m.phase = 'over';
  return 'over';
}

/**
 * Advance the clock. `flying` is true while a shot is on its way to the goal:
 * then the half ends only when it is over.
 */
export function tick(
  m: Match,
  dt: number,
  flying = false,
): MatchEvent | undefined {
  if (m.phase === 'over') return undefined;
  if (m.phase === 'goal' || m.phase === 'halftime') {
    m.pause -= dt;
    if (m.pause > 0) return undefined;
    // Scored with the last kick of the half, or the golden goal.
    if (m.phase === 'goal' && (m.clock <= 0 || m.half === 3)) return endHalf(m);
    m.phase = 'play';
    return 'kickoff';
  }
  m.clock = Math.max(0, m.clock - dt);
  if (m.clock <= 0 && !(flying && m.phase === 'play')) return endHalf(m);
  const r = m.restart;
  if (m.phase === 'restart' && r?.ready && r.kind !== 'kickoff') {
    r.left = Math.max(0, r.left - dt);
    if (r.left === 0) return 'late';
  }
  return undefined;
}

/** A goal for `team` (ignored outside play). The other team kicks off. */
export function goal(m: Match, team: Team): boolean {
  if (m.phase !== 'play') return false;
  m.score[team] += 1;
  m.phase = 'goal';
  m.pause = GOAL_PAUSE;
  m.kickoff = other(team);
  return true;
}

/** The ball waits for a kick-in, corner, clearance, free kick or kick-off. */
export function stop(
  m: Match,
  kind: RestartKind,
  team: Team,
  a: number,
  b: number,
): Restart {
  m.phase = 'restart';
  return (m.restart = {
    kind,
    team,
    a,
    b,
    ready: false,
    left: RESTART_SECONDS,
  });
}

/** It has been kicked: the ball is in play. */
export function resume(m: Match): void {
  if (m.phase !== 'restart') return;
  m.phase = 'play';
  m.restart = undefined;
}

/** Who gets the ball when the four seconds are over. */
export function late(
  r: Restart,
  half: number,
): { kind: RestartKind; team: Team; a: number; b: number } {
  const team = other(r.team);
  const s = Math.sign(r.a) || 1;
  // A corner not taken: goal clearance.
  if (r.kind === 'corner') return { kind: 'clearance', team, a: r.a, b: 0 };
  // A keeper who waits: free kick in front of the goal area.
  if (r.kind === 'clearance')
    return { kind: 'free', team, a: s * (half - 6.5), b: r.b };
  return { kind: r.kind, team, a: r.a, b: r.b };
}

export const RESTART_NAME: Record<RestartKind, string> = {
  kickoff: 'Kick-off',
  kickin: 'Kick-in',
  corner: 'Corner',
  clearance: 'Goal clearance',
  free: 'Free kick',
};

/** 0:07, 4:59; full seconds are shown until they are over. */
export const clockText = (seconds: number) => {
  const s = Math.ceil(Math.max(0, seconds) - 1e-6);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};

export const matchSummary = (m: Match) =>
  m.score[0] > m.score[1]
    ? `You won ${m.score[0]}–${m.score[1]}`
    : m.score[0] < m.score[1]
      ? `You lost ${m.score[0]}–${m.score[1]}`
      : `Draw ${m.score[0]}–${m.score[1]}`;

// ---- Penalty shootout ----

export interface Shootout {
  /** Kicks in order, alternating: team 0 (you) first. */
  kicks: { team: Team; scored: boolean }[];
}

export const kicksOf = (s: Shootout, team: Team) =>
  s.kicks.filter((k) => k.team === team);
export const goalsOf = (s: Shootout, team: Team) =>
  kicksOf(s, team).filter((k) => k.scored).length;

/** Whose kick is next. */
export const nextKicker = (s: Shootout): Team =>
  s.kicks.length % 2 === 0 ? 0 : 1;

/**
 * Winner once decided: best of five (stopping early when one side can no
 * longer catch up), then sudden death in pairs.
 */
export function shootoutWinner(s: Shootout): Team | undefined {
  const a = kicksOf(s, 0).length,
    b = kicksOf(s, 1).length;
  const ga = goalsOf(s, 0),
    gb = goalsOf(s, 1);
  if (a <= 5 && b <= 5) {
    const leftA = 5 - a,
      leftB = 5 - b;
    if (ga > gb + leftB) return 0;
    if (gb > ga + leftA) return 1;
    if (a === 5 && b === 5 && ga !== gb) return ga > gb ? 0 : 1;
    return undefined;
  }
  // Sudden death: decided after each completed pair.
  if (a === b && ga !== gb) return ga > gb ? 0 : 1;
  return undefined;
}

/**
 * Does the keeper save it? `aim` and `dive` are across the goal (−1 left …
 * +1 right, as seen by the kicker); the keeper covers `reach` either side of
 * where they dive. Shots wider than the posts (|aim| > 1) miss.
 */
export function penaltyOutcome(
  aim: number,
  dive: number,
  reach = 0.45,
): 'goal' | 'saved' | 'wide' {
  if (Math.abs(aim) > 1) return 'wide';
  return Math.abs(aim - dive) <= reach ? 'saved' : 'goal';
}
