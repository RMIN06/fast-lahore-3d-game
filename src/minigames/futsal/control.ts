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
/** Legs push so hard (m/s²): setting off, with the ball, back with it, stopping. */
export const GRIP = { start: 13, ball: 15, turn: 19, stop: 18 } as const;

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
    grace: 0.2,
    tackle: 0.37,
    reach: 0.76,
    soft: 0.25,
    over: true,
    corner: 0.5,
    cut: 0.9,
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
      // Of two about there the one who can get it; the own keeper only when
      // you really mean him.
      n =
        off +
        d * 0.012 -
        Math.max(-1, Math.min(1, free(i))) * 0.13 +
        (d < 1.8 ? 0.3 : 0) +
        (o.keeper ? 0.55 : 0);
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

/** Held for longer than this (s), a pass goes into the run ... */
const THROUGH = 0.2,
  /** ... the longer, the further; from here on it goes by itself. */
  FURTHEST = 0.7;
/** How far into the run a pass goes that was held so long (0..1); 0: to his feet. */
export const intoRun = (held: number) =>
  held < THROUGH
    ? 0
    : Math.min(1, 0.25 + (0.75 * (held - THROUGH)) / (FURTHEST - THROUGH));

/**
 * The pass key: a tap plays to the feet, holding it plays into the run. It
 * counts when it is let go. Pressed just before the ball is there it waits for
 * it; pressed for something else (winning the ball) it is no pass.
 */
export class PassKey {
  /** Seconds it is held while the ball could be kicked. */
  held = 0;
  private armed = false;
  private left = 0;

  /** A pass is on its way out: the key is down, or it waits for the ball. */
  get waits() {
    return this.armed;
  }
  reset() {
    this.armed = false;
    this.held = this.left = 0;
  }
  /** Every frame. Returns how long it was held when the pass shall go now. */
  fire(
    input: InputState,
    can: boolean,
    keep: number,
    dt: number,
  ): number | undefined {
    const press = input.take('pass', keep) ?? input.take('secondary', keep);
    if (press) {
      this.armed = true;
      this.held = 0;
      this.left = keep - press.ago + dt;
    }
    if (!this.armed) return undefined;
    if (!can) {
      this.held = 0;
      this.left -= dt;
      if (this.left <= 0) this.reset();
      return undefined;
    }
    const down = Math.max(input.heldFor('pass'), input.heldFor('secondary'));
    if (down > 0 && this.held < FURTHEST) {
      this.held = Math.min(down, this.held + dt);
      return undefined;
    }
    const { held } = this;
    this.reset();
    return held;
  }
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
