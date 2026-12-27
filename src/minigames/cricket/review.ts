import { BALLS, Flight, STEP } from '../sports/flight';
import type { Vec3 } from '../types';
import { Bowled, WICKET } from './bowling';
import type { Forecast } from './bowling';
import type { BallResult, OutBy } from './match';
import { Play } from './play';

// The umpire, the review and the truth. The umpire sees a ball a little wrong
// now and then; a review looks at the way the ball really went. No pictures, no
// luck and no clock: every number that is left to chance comes in from outside.

/** What the fielders ask for. `Play` tells the facts, not who is right. */
export interface Appeal {
  kind: 'lbw' | 'behind';
  /** Bat and ball met. */
  touched: boolean;
  pad?: Touch | undefined;
  bat?: Touch | undefined;
  /** How clear the sound at the bat was: 0 a whisper, 1 a crack. */
  loud?: number | undefined;
}
export interface Touch {
  at: Vec3;
  /** Seconds after the hand let go. */
  t: number;
}

export type ReviewReason =
  /** Nobody asked. */
  | 'field'
  | 'edge'
  | 'no edge'
  | 'bat first'
  | 'pitched outside leg'
  | 'impact outside'
  | 'missing'
  | 'hitting'
  | "umpire's call";

/** One of the three lines: in the zone, not, or only touching it. */
export type Check = 'in' | 'out' | 'call' | 'none';
export interface Lines {
  /** 'none': it had not landed yet when it hit the pad. */
  pitching: Exclude<Check, 'call'>;
  impact: Exclude<Check, 'none'>;
  wickets: Exclude<Check, 'none'>;
}
export interface ReviewResult {
  kind: Appeal['kind'];
  touched: boolean;
  /** What the umpire had said. */
  onField: boolean;
  /** What counts now. */
  out: boolean;
  /** How he is out. */
  by?: OutBy | undefined;
  changed: boolean;
  /** Whoever asked does not lose the review. */
  kept: boolean;
  reason: ReviewReason;
  /** Only when leg before wicket had to be looked at. */
  lines?: Lines | undefined;
}
export interface Decision {
  out: boolean;
  reviewed: boolean;
  changed: boolean;
  reason: ReviewReason;
  by?: OutBy | undefined;
}

/** The outer edge of the outer stump: `WICKET` has the ball's own size in it. */
const R = BALLS.cricket.radius;
export const ZONE = {
  half: WICKET.half - R,
  touch: WICKET.half,
  high: WICKET.high - R,
  top: WICKET.high,
} as const;
/** Seconds to ask for a review. */
export const ASK = 5;
/** Reviews of each side in an innings. */
export const reviews = (overs: number) => (overs >= 10 ? 2 : 1);
/** Free hits cannot be out in this way: nothing to ask. */
export const reviewable = (
  a: Appeal | undefined,
  { freeHit = false, noball = false } = {},
): a is Appeal => a !== undefined && !freeHit && !noball;

// ------------------------------------------------------------------ the truth

const across = (z: number): Exclude<Check, 'none'> => {
  const d = Math.abs(z);
  return d <= ZONE.half ? 'in' : d < ZONE.touch ? 'call' : 'out';
};
/** The bat was there before the pad. */
const batFirst = (a: Appeal) =>
  a.touched && !(a.bat && a.pad && a.bat.t > a.pad.t);

export function linesOf(a: Appeal, plan: Forecast): Lines {
  const { land, atStumps } = plan;
  const side = across(atStumps.line);
  const h = atStumps.height;
  const up = h <= ZONE.high ? 'in' : h < ZONE.top ? 'call' : 'out';
  const landed = land && (!a.pad || land.t <= a.pad.t);
  return {
    pitching: !landed ? 'none' : land.z > ZONE.half ? 'out' : 'in',
    impact: across(a.pad?.at[2] ?? plan.line),
    wickets:
      side === 'out' || up === 'out'
        ? 'out'
        : side === 'call' || up === 'call'
          ? 'call'
          : 'in',
  };
}

/** What really happened, and what it makes of the umpire's decision. */
export function judge(
  a: Appeal,
  plan: Forecast,
  onField: boolean,
): ReviewResult {
  const end = (
    out: boolean,
    reason: ReviewReason,
    by: OutBy,
    lines?: Lines,
  ): ReviewResult => ({
    kind: a.kind,
    touched: a.touched,
    onField,
    out,
    by: out ? by : undefined,
    changed: out !== onField,
    kept: out !== onField || reason === "umpire's call",
    reason,
    lines,
  });
  if (a.kind === 'behind') {
    if (a.touched) return end(true, 'edge', 'caught');
    if (!a.pad) return end(false, 'no edge', 'caught');
  } else if (batFirst(a)) return end(false, 'bat first', 'lbw');
  const lines = linesOf(a, plan);
  const no: ReviewReason | undefined =
    lines.pitching === 'out'
      ? 'pitched outside leg'
      : lines.impact === 'out'
        ? 'impact outside'
        : lines.wickets === 'out'
          ? 'missing'
          : undefined;
  // Asked for a catch, there was no decision about the leg: it counts as not out.
  if (no) return end(false, a.kind === 'behind' ? 'no edge' : no, 'lbw', lines);
  if (lines.impact === 'call' || lines.wickets === 'call')
    return end(a.kind === 'lbw' && onField, "umpire's call", 'lbw', lines);
  return end(true, 'hitting', 'lbw', lines);
}

/** Reviews left after this one. */
export const lose = (left: number, r: ReviewResult): number =>
  r.kept ? left : Math.max(0, left - 1);

// --------------------------------------------------------- what somebody sees

/** The sight of one person: never the truth, only near it. */
export interface View {
  /** Heard the bat (before the pad, for leg before wicket). */
  heard: boolean;
  /** Undefined: it did not land before it hit him. */
  pitched: number | undefined;
  impact: number;
  line: number;
  height: number;
}
/** The umpire is at most this far wrong (m); the players stand worse. */
const BLUR = { umpire: 0.09, player: 0.12 } as const;

/**
 * `eye`, −1..1, is drawn once for each ball and each person. Most numbers
 * leave the sight almost true; the far ends move it by `blur` metres, and a
 * soft edge is not heard or a click is taken for one.
 */
export function look(
  a: Appeal,
  plan: Forecast,
  eye: number,
  blur: number = BLUR.umpire,
): View {
  const off = eye ** 3 * blur;
  const landed = plan.land && (!a.pad || plan.land.t <= a.pad.t);
  const meets = a.kind === 'behind' ? a.touched : batFirst(a);
  return {
    heard: meets ? eye < 0.62 + 0.8 * (a.loud ?? 0.2) : eye < -0.92,
    pitched: landed ? plan.land!.z + off : undefined,
    impact: (a.pad?.at[2] ?? plan.line) + off,
    line: plan.atStumps.line + off,
    height: plan.atStumps.height + off * 0.6,
  };
}
/** Where a person draws the line: the middle of "only touching". */
const SIDE = (ZONE.half + ZONE.touch) / 2,
  TOP = (ZONE.high + ZONE.top) / 2;
/** How far inside everything it looks (m); below 0 it misses somewhere. */
const inside = (v: View) =>
  Math.min(
    SIDE - (v.pitched ?? -9),
    SIDE - Math.abs(v.impact),
    SIDE - Math.abs(v.line),
    TOP - v.height,
  );

/** The decision on the field. It does not know who will ask. */
export function umpire(a: Appeal, plan: Forecast, eye: number): boolean {
  const v = look(a, plan, eye);
  if (a.kind === 'behind') return v.heard || (!!a.pad && inside(v) > 0);
  return !v.heard && inside(v) > 0;
}

/**
 * Does the computer's side ask? `out` is the decision it has just lost: the
 * batter asks after "out", the bowling side after "not out". It knows only what
 * it saw with its own `eye`; `nerve` 0..1 makes it ask for less.
 */
export function asks(
  a: Appeal,
  plan: Forecast,
  out: boolean,
  left: number,
  nerve: number,
  eye: number,
): boolean {
  if (left <= 0) return false;
  const v = look(a, plan, eye, BLUR.player);
  return wants(v, a.kind, !!a.pad, out, left, nerve);
}
/** The same without the ball: all that `asks` has to go by. */
export function wants(
  v: View,
  kind: Appeal['kind'],
  pad: boolean,
  out: boolean,
  left: number,
  nerve: number,
): boolean {
  // The last one is not given away.
  const sure = 0.045 * (1 - nerve) + (left === 1 ? 0.012 : 0);
  const legs = (kind === 'lbw' || pad) && inside(v) > sure;
  if (kind === 'behind') return out ? !v.heard && !legs : v.heard || legs;
  return out ? v.heard || inside(v) < -sure : !v.heard && legs;
}

// --------------------------------------------------------------- the decision

/** The end of it: without a review the umpire's word counts. */
export function decide(a: Appeal, out: boolean, r?: ReviewResult): Decision {
  if (r)
    return {
      out: r.out,
      reviewed: true,
      changed: r.changed,
      reason: r.reason,
      by: r.by,
    };
  return {
    out,
    reviewed: false,
    changed: false,
    reason: 'field',
    by: out ? (a.kind === 'lbw' ? 'lbw' : 'caught') : undefined,
  };
}

/** The ball as it is counted: the same one, with the last word about "out". */
export function settled<D extends BallResult & { word: string }>(
  done: D,
  d: Decision,
): D {
  if (d.out)
    return {
      ...done,
      runs: 0,
      out: d.by,
      by: d.by === 'caught' ? ('keeper' as const) : undefined,
      // Whoever is out off the bat has not let a wide go by.
      extra: done.extra === 'wide' ? undefined : done.extra,
      word: d.by === 'lbw' ? 'LBW! Leg before wicket' : 'CAUGHT!',
    };
  if (!done.out && !d.reviewed) return done;
  return { ...done, out: undefined, by: undefined, word: 'NOT OUT' };
}

// ------------------------------------------------------ the way the ball went

export interface Contact {
  what: 'ground' | 'bat' | 'pad' | 'glove' | 'stumps';
  t: number;
  at: Vec3;
}
/** One place for each step of `STEP` seconds, the first at the hand. */
export interface Trace {
  real: readonly Vec3[];
  contacts: readonly Contact[];
  /** As if there were neither bat nor pad, as far as the stumps. */
  ahead: readonly Vec3[];
}

/** The same ball once more: same setup, same inputs, so the same ball. */
export function again(old: Play): Play {
  const play = new Play(old.setup);
  play.inputs.push(...old.inputs);
  return play;
}
const SOUND = {
  land: 'ground',
  hit: 'bat',
  pads: 'pad',
  take: 'glove',
  pick: 'glove',
  stumps: 'stumps',
} as const;

/** Plays the ball again and writes down where it was and what it touched. */
export function traceOf(old: Play, most = 3): Trace {
  const play = again(old);
  const { ball } = play;
  const place = (b: Flight): Vec3 => [b.x, b.y, b.z];
  const real: Vec3[] = [place(ball)];
  const contacts: Contact[] = [];
  play.on = (e) => {
    if (e.type in SOUND)
      contacts.push({
        what: SOUND[e.type as keyof typeof SOUND],
        t: play.t,
        at: place(ball),
      });
  };
  while (play.phase !== 'dead' && play.t < most) {
    play.step();
    real.push(place(ball));
  }
  const { ground, delivery } = old.setup;
  const free = new Flight(BALLS.cricket);
  const bowled = new Bowled(free, ground, delivery).start();
  const ahead: Vec3[] = [place(free)];
  while (free.x < ground.half && ahead.length < 900) {
    bowled.step();
    ahead.push(place(free));
  }
  return { real, contacts, ahead };
}
/** Where it was `t` seconds after the hand let go. */
export function placeAt(way: readonly Vec3[], t: number, out: Vec3): Vec3 {
  const n = Math.min(way.length - 1, Math.max(0, t / STEP));
  const i = Math.floor(n),
    k = n - i;
  const a = way[i]!,
    b = way[Math.min(way.length - 1, i + 1)]!;
  for (let j = 0; j < 3; j += 1) out[j] = a[j]! + (b[j]! - a[j]!) * k;
  return out;
}
