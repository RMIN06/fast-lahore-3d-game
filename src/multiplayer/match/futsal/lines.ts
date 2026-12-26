import { other } from './rules';
import type { RestartKind, Team } from './rules';

// The referee's eyes: has the whole ball gone over a line, over which one
// first, and who gets it. Pure logic in court metres (a along, b across, h up).

export interface Lines {
  /** Middle of the court to the outer edge of a goal line and a side line. */
  end: number;
  side: number;
  /** Radius of the ball. */
  r: number;
  /** Half the width of the goal between the posts, and its height. */
  post: number;
  bar: number;
}

export interface Out {
  over: 'side' | 'end' | 'goal';
  /** Which one: −1 or +1. */
  s: -1 | 1;
  /** Where the ball was when the whole of it was over. */
  a: number;
  b: number;
  h: number;
}

/**
 * Between two places of the ball (one step or a whole slow frame apart): the
 * first moment the whole ball is over a line, on the ground or in the air.
 * Writes to `out` and returns it, or undefined while the ball is in play.
 */
export function crossed(
  l: Lines,
  a0: number,
  b0: number,
  h0: number,
  a1: number,
  b1: number,
  h1: number,
  out: Out,
): Out | undefined {
  const end = l.end + l.r,
    side = l.side + l.r;
  const byEnd = Math.abs(a1) > end,
    bySide = Math.abs(b1) > side;
  if (!byEnd && !bySide) return undefined;
  // Share of the way at which each line was passed; 0 when it began outside.
  const at = (from: number, to: number, line: number) => {
    const s = to < 0 ? -1 : 1;
    const before = line - from * s,
      after = line - to * s;
    return before <= 0 ? 0 : before / (before - after);
  };
  const ta = byEnd ? at(a0, a1, end) : Infinity,
    tb = bySide ? at(b0, b1, side) : Infinity;
  const t = Math.min(ta, tb);
  out.a = a0 + (a1 - a0) * t;
  out.b = b0 + (b1 - b0) * t;
  out.h = h0 + (h1 - h0) * t;
  if (ta <= tb) {
    out.s = a1 < 0 ? -1 : 1;
    out.over = Math.abs(out.b) < l.post && out.h < l.bar ? 'goal' : 'end';
  } else {
    out.s = b1 < 0 ? -1 : 1;
    out.over = 'side';
  }
  return out;
}

export type Ruling =
  | { goal: Team }
  | { goal?: undefined; kind: RestartKind; team: Team; a: number; b: number };

/**
 * What the referee gives. `last` touched the ball last, `ends` is the way team
 * 0 attacks. `direct`: nobody has touched the ball since this restart; from a
 * kick-in no goal counts straight away.
 */
export function ruling(
  l: Lines,
  o: Out,
  last: Team,
  ends: 1 | -1,
  direct?: RestartKind,
): Ruling {
  if (o.over === 'side')
    return {
      kind: 'kickin',
      team: other(last),
      a: Math.max(-l.end + 0.3, Math.min(l.end - 0.3, o.a)),
      b: o.s * l.side,
    };
  // Whose goal is at this end?
  const defends: Team = o.s === ends ? 1 : 0;
  if (o.over === 'goal' && direct !== 'kickin') return { goal: other(defends) };
  if (last === defends)
    return {
      kind: 'corner',
      team: other(defends),
      a: o.s * l.end,
      b: (o.b < 0 ? -1 : 1) * l.side,
    };
  return { kind: 'clearance', team: defends, a: o.s * l.end, b: 0 };
}
