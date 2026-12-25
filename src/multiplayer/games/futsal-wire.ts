import { z } from 'zod';
import type { RestartKind } from '../../minigames/futsal/rules';
import type { Match } from '../protocol';

// What friends on one futsal pitch tell each other, in whole numbers:
// centimetres, hundredths of a radian and centimetres a second, along and
// across the court. Pure logic; the match itself is in futsal.ts.

/** Messages a second, from the leading computer and from everybody else. */
export const PER_SECOND = 12;
/** Nobody runs faster than this, whatever his computer says (m/s). */
export const FAST = 9;
/** Guessing where somebody has run to ends here (s). */
export const GUESS = 0.3;

export const PHASES = ['play', 'restart', 'goal', 'halftime', 'over'] as const;
export const KINDS: readonly RestartKind[] = [
  'kickoff',
  'kickin',
  'corner',
  'clearance',
  'free',
];

const int = (min: number, max: number) => z.number().int().min(min).max(max);
const flag = int(0, 1);
const cm = int(-6000, 6000);
const speed = int(-4000, 4000);
const spin = int(-999, 999);
const angle = int(-700, 700);
const pace = int(-1500, 1500);
const man = int(-1, 9);
const count = int(0, 1e7);
/** The sender's own clock (ms). */
const stamp = int(0, 1e9);
/** Where a kick shall go: along, across, height. */
const mark = z.tuple([cm, cm, int(0, 700)]);

export const futsalEvent = z.discriminatedUnion('k', [
  /** The match as the leading computer has it. */
  z.strictObject({
    k: z.literal('s'),
    /** Grows with every one: the newest is right, whoever sent it. */
    n: count,
    t: stamp,
    /** Kick-offs so far. */
    c: count,
    /**
     * Goals, goals, half (3 is the golden goal), clock and pause (1/100 s),
     * phase, who kicks off, does the first team attack the far end, has it begun.
     */
    g: z.tuple([
      int(0, 999),
      int(0, 999),
      int(1, 3),
      int(0, 30_000),
      int(0, 1000),
      int(0, PHASES.length - 1),
      flag,
      flag,
      flag,
    ]),
    /** Ball: along, across, height; its speed the same way; spin (rad/s). */
    b: z.tuple([cm, cm, cm, speed, speed, speed, spin, spin, spin]),
    /**
     * Rolls, is in a goal; who has it, who holds it, who kicked it last; the
     * team that touched it last; is it carried, or does it come back by itself.
     */
    h: z.tuple([flag, int(-1, 1), man, man, man, flag, flag, flag]),
    /** The restart: kind, team, place, may it be kicked, seconds left (1/100), who takes it. */
    r: z
      .tuple([int(0, KINDS.length - 1), flag, cm, cm, flag, int(0, 1000), man])
      .nullable(),
    /** Every man: along, across, facing, his speed, his motion and how far it is (1/100 s). */
    m: z
      .array(z.tuple([cm, cm, angle, pace, pace, int(0, 20), int(0, 1000)]))
      .min(4)
      .max(10),
    /** Sounds since the last one, and how loud (0 to 100). */
    s: z.array(z.tuple([int(0, 20), int(0, 100)])).max(8),
  }),
  /** Where my own man is. */
  z.strictObject({
    k: z.literal('me'),
    t: stamp,
    c: count,
    p: z.tuple([cm, cm, angle, pace, pace]),
  }),
  /** My own man kicks: where it goes and how fast (cm/s). */
  z.strictObject({
    k: z.literal('shot'),
    c: count,
    to: mark,
    v: int(750, 1650),
  }),
  z.strictObject({
    k: z.literal('pass'),
    c: count,
    to: mark,
    v: int(700, 1200),
  }),
  /** His foot goes for the ball; or he asks for it. */
  z.strictObject({ k: z.literal('tackle'), c: count }),
  z.strictObject({ k: z.literal('call'), c: count }),
]);
export type FutsalEvent = z.infer<typeof futsalEvent>;
export type FutsalState = Extract<FutsalEvent, { k: 's' }>;

/** Hundredths, at most `most` of them. */
export const whole = (x: number, most: number) =>
  Math.round(Math.min(most, Math.max(-most, x * 100))) || 0;
/** The same angle between -PI and PI. */
export const turned = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

/**
 * Men in a team: the friends, and the computer only in goal. Three of them
 * have a keeper of their own; only 5 v 5 is filled up with the computer.
 */
export const sizeOf = ({
  mode,
  teams,
}: Pick<Match, 'mode' | 'teams'>): 2 | 3 | 5 => {
  const most = Math.max(...teams.map((t) => t.length));
  if (mode === '5v5' || most > 3) return 5;
  return most > 1 ? 3 : 2;
};

/**
 * Who moves which man, in the order of the game: team A from its keeper to its
 * striker, then team B. Friends come first in front, so only the third one of
 * three is a keeper. Undefined: the computer.
 */
export function drivers(
  match: Pick<Match, 'mode' | 'teams'>,
): (string | undefined)[] {
  const size = sizeOf(match);
  return match.teams.flatMap((team) =>
    Array.from({ length: size }, (_, i) => {
      const m = team[size - 1 - i];
      return m && 'id' in m ? m.id : undefined;
    }),
  );
}

/**
 * How old a message is, measured by the quickest one of the same sender in the
 * last second: a game that stood still for a moment is behind from then on, and
 * its messages must not count as old for longer than that.
 */
export class Age {
  private readonly offs: number[] = [];
  /** Both in seconds: when it was sent on his clock, and now on ours. */
  of(sent: number, now: number): number {
    const { offs } = this;
    const off = now - sent;
    // His page was loaded again: his clock starts anew.
    if (off > Math.min(...offs) + 1) offs.length = 0;
    if (offs.push(off) > PER_SECOND) offs.shift();
    return Math.min(GUESS, off - Math.min(...offs));
  }
}

/** Metres to go in dt, towards a place `gap` away that moves on with `velocity`. */
export function glide(gap: number, velocity: number, dt: number): number {
  const step = velocity * dt + gap * (1 - Math.exp(-10 * dt));
  return Math.min(FAST * dt, Math.max(-FAST * dt, step));
}

/** May he kick a ball so far away? Ball or man have moved on while his word was on its way. */
export const canReach = (far: number, speed: number) =>
  far <= 1.6 + Math.min(1, speed * 0.2);
