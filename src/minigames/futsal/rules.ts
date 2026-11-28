// Futsal / football rules (GAMEPLAY_SPEC §7): two halves, goals, kick-offs,
// and a penalty shootout (best of five, then sudden death). Pure logic.

export type Team = 0 | 1;

export interface Match {
  score: [number, number];
  half: 1 | 2;
  /** Seconds left in the half. */
  clock: number;
  halfSeconds: number;
  phase: 'play' | 'goal' | 'halftime' | 'over';
  /** Team taking the next kick-off. */
  kickoff: Team;
  /** Seconds left of the goal/half-time pause. */
  pause: number;
}

export const GOAL_PAUSE = 2;
export const HALFTIME_PAUSE = 3;

export const newMatch = (halfSeconds: number): Match => ({
  score: [0, 0],
  half: 1,
  clock: halfSeconds,
  halfSeconds,
  phase: 'play',
  kickoff: 0,
  pause: 0,
});

/** Advance the clock. Returns "kickoff" when play restarts after a pause. */
export function tick(
  m: Match,
  dt: number,
): 'kickoff' | 'halftime' | 'over' | undefined {
  if (m.phase === 'over') return undefined;
  if (m.phase === 'goal' || m.phase === 'halftime') {
    m.pause -= dt;
    if (m.pause > 0) return undefined;
    m.phase = 'play';
    return 'kickoff';
  }
  m.clock = Math.max(0, m.clock - dt);
  if (m.clock > 0) return undefined;
  if (m.half === 1) {
    m.half = 2;
    m.clock = m.halfSeconds;
    m.phase = 'halftime';
    m.pause = HALFTIME_PAUSE;
    // The other team kicks off the second half.
    m.kickoff = 1;
    return 'halftime';
  }
  m.phase = 'over';
  return 'over';
}

/** A goal for `team` (ignored outside play). The other team kicks off. */
export function goal(m: Match, team: Team): boolean {
  if (m.phase !== 'play') return false;
  m.score[team] += 1;
  m.phase = 'goal';
  m.pause = GOAL_PAUSE;
  m.kickoff = team === 0 ? 1 : 0;
  return true;
}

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
