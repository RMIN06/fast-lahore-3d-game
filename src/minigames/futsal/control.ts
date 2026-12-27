import type { InputAction, InputState } from '../../systems/input-map';
import { Charger } from '../kit';
import type { Shot } from '../kit';
import type { Pace } from '../../systems/player-controller';
import type { Body, Level } from './think';

// How you play with the view from the side line: keys only. Right on the
// screen is always right, the game aims, and it gives you the man who matters.
// Pure logic in court metres (a along the court, b across it).

/** The two ways to see a match. */
export const VIEWS = ['side', 'behind'] as const;
export type View = (typeof VIEWS)[number];

/** Which side line the camera is at: the one from which you attack to the right. */
export type Side = 1 | -1;

/** What the held keys mean on the court; (0, 0) when none is held. */
export interface Way {
  a: number;
  b: number;
}
export function wayOf(
  { forward, right }: { forward: number; right: number },
  side: Side,
  out: Way,
): Way {
  const l = Math.hypot(forward, right) || 1;
  out.a = (right / l) * side;
  // Up on the screen is away from the camera.
  out.b = (-forward / l) * side || 0;
  return out;
}

/** Your running (m/s); with the ball a little less, as everybody. */
export const PACES: Record<Level, Pace> = {
  easy: { walk: 3.3, sprint: 4.2 },
  normal: { walk: 3.5, sprint: 4.4 },
  hard: { walk: 3.5, sprint: 4.4 },
};
export const WITH_BALL = 0.93;
/** Legs push so hard (m/s²): setting off, turning with the ball, stopping. */
export const GRIP = { start: 11, ball: 13, stop: 15 } as const;

/** What the levels give: seconds they leave you alone, and how a tackle works. */
export const HELP: Record<
  Level,
  {
    /** They only stand in front of you for so long after you got the ball (s). */
    grace: number;
    /** So long you must be at the ball before the key takes it (s). */
    tackle: number;
    /** You reach the ball past the other one's body when it is so much nearer to him (m). */
    reach: number;
    /** A shot is never weaker than this, and never goes over the bar. */
    soft: number;
    over: boolean;
    /** Without a key the shot goes this far from the middle, away from the keeper (0..1). */
    corner: number;
    /** Their reach for a pass of yours that is on its way (times). */
    cut: number;
    /** The ball is not run over the side line. */
    lines: boolean;
  }
> = {
  easy: {
    grace: 1.1,
    tackle: 0.75,
    reach: 0.82,
    soft: 0.42,
    over: false,
    corner: 0.8,
    cut: 0.4,
    lines: true,
  },
  normal: {
    grace: 0.35,
    tackle: 0.34,
    reach: 0.76,
    soft: 0.25,
    over: true,
    corner: 0.5,
    cut: 0.75,
    lines: true,
  },
  hard: {
    grace: 0,
    tackle: 0.42,
    reach: 0.7,
    soft: 0.15,
    over: true,
    corner: 0.15,
    cut: 1,
    lines: false,
  },
};

/**
 * Who gets the pass: the mate nearest to the direction (da, db). Without a
 * direction the one who is most free. -1: nobody.
 */
export function mateFor(
  men: readonly Body[],
  me: number,
  da: number,
  db: number,
  free: (n: number) => number,
): number {
  const m = men[me]!;
  const asked = da !== 0 || db !== 0;
  let best = -1,
    least = Infinity;
  for (let i = 0; i < men.length; i += 1) {
    const o = men[i]!;
    if (i === me || o.team !== m.team) continue;
    const x = o.a - m.a,
      y = o.b - m.b,
      d = Math.hypot(x, y) || 1;
    let n: number;
    if (asked) {
      const off = Math.acos(Math.max(-1, Math.min(1, (x * da + y * db) / d)));
      // The own keeper only when you really mean him.
      n = off + d * 0.012 + (o.keeper ? 0.55 : 0);
    } else
      n =
        Math.abs(d - 6) * 0.12 -
        Math.max(-1, Math.min(1.5, free(i))) +
        (o.keeper ? 3 : 0);
    if (n < least) {
      least = n;
      best = i;
    }
  }
  return best;
}

/**
 * Where on the goal line a shot goes. `lift` is -1, 0 or 1 across the court:
 * the held key. `keeper` is where he stands, `corner` the help of the level.
 */
export function cornerFor(
  lift: number,
  keeper: number,
  ball: number,
  post: number,
  corner: number,
): number {
  const room = post - 0.3;
  if (lift) return Math.sign(lift) * room;
  // The bigger half beside him; he stands in the middle: the far one.
  const to = Math.abs(keeper) > 0.12 ? -Math.sign(keeper) : -Math.sign(ball);
  return (to || 1) * room * corner;
}

/** Seconds until `m` can stand between the ball and his own goal. */
export function timeToBall(
  m: Body,
  a: number,
  b: number,
  dir: number,
  chase: number,
): number {
  // Behind the ball he has to come round first.
  const wrong = (m.a - a) * dir > 0.3 ? 0.55 : 0;
  // Who already runs there is there sooner.
  const x = a - m.a,
    y = b - m.b,
    d = Math.hypot(x, y) || 1;
  return (d - (m.va * x + m.vb * y) * (0.25 / d)) / chase + wrong;
}

/** Holds a key or a mouse button for power: whichever is used. */
export class Power {
  private readonly all: Charger[];
  constructor(seconds: number, actions: readonly InputAction[]) {
    this.all = actions.map((a) => new Charger(seconds, a));
  }
  reset(input: InputState) {
    for (const c of this.all) c.reset(input);
  }
  fire(input: InputState, can: boolean, keep: number): Shot | undefined {
    let shot: Shot | undefined;
    for (const c of this.all) shot = c.fire(input, can, keep) ?? shot;
    return shot;
  }
  get value() {
    return Math.max(...this.all.map((c) => c.value));
  }
}
