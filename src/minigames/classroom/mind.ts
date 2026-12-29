import type { Habits, Tell } from './teachers';

// What the teacher does next in "Don't get caught", and how suspicion grows.
// Pure logic: the moving body (teacher.ts) follows these steps, and whether the
// phone is seen depends on where that body really looks.

export type Step =
  | { do: 'write'; seconds: number }
  /** The sign before a turn. `true` when a turn follows. */
  | { do: 'tell'; tell: Tell; seconds: number; honest: boolean }
  /** Half round and back to the board. */
  | { do: 'half' }
  | { do: 'look'; seconds: number; quick: boolean }
  | { do: 'walk' };

type Random = () => number;
const between = ([a, b]: readonly [number, number], r: Random) =>
  a + (b - a) * r();

export class Mind {
  private readonly plan: Step[] = [];
  /** Looks so far; the first ones are kept simple so that a player can learn. */
  looks = 0;

  constructor(
    private readonly habits: Habits,
    private readonly random: Random,
  ) {}

  /**
   * The next thing to do. `progress` is how much of the class is over (0..1):
   * towards the end the teacher turns more often.
   */
  next(progress: number): Step {
    if (!this.plan.length) this.round(progress);
    return this.plan.shift()!;
  }

  /** Somebody told on the player, or there was a noise: turn right now. */
  alarm() {
    this.plan.length = 0;
    this.looks += 1;
    this.plan.push({ do: 'look', seconds: 2.6, quick: true });
  }

  /** From writing to being back at the board. */
  private round(progress: number) {
    const { habits: h, random: r, plan } = this;
    const [slow, fast] = h.write;
    const k = Math.min(1, Math.max(0, progress));
    const write = (share = 1) =>
      plan.push({
        do: 'write',
        seconds:
          share *
          between(
            [
              slow[0] + (fast[0] - slow[0]) * k,
              slow[1] + (fast[1] - slow[1]) * k,
            ],
            r,
          ),
      });
    const tell = (honest: boolean) =>
      plan.push({
        do: 'tell',
        tell: h.tells[Math.floor(r() * h.tells.length)]!,
        seconds: between(h.lead, r),
        honest,
      });
    const learning = this.looks < 2;
    write();
    if (!learning && r() < h.bluff) {
      tell(false);
      write(0.6);
    }
    if (!learning && r() < h.half) {
      plan.push({ do: 'half' });
      write(0.5);
    }
    if (learning || r() >= h.silent) tell(true);
    this.looks += 1;
    if (!learning && r() < h.walk) plan.push({ do: 'walk' });
    else plan.push({ do: 'look', seconds: between(h.look, r), quick: false });
    if (!learning && r() < h.again) {
      write(0.22);
      plan.push({
        do: 'look',
        seconds: between(h.look, r) * 0.6,
        quick: true,
      });
    }
  }
}

/** Half the angle in which the phone is noticed at once, and where nothing is seen any more (rad). */
export const SHARP = 0.62,
  BLIND = 1.35;

/**
 * How well the teacher sees the player, 0..1.
 * @param angle between where the head looks and where the player is (rad)
 * @param distance in metres
 */
export function sight(angle: number, distance: number): number {
  const a = Math.abs(angle);
  if (a >= BLIND) return 0;
  const side = a <= SHARP ? 1 : 1 - (a - SHARP) / (BLIND - SHARP);
  // From the back row a phone is harder to notice; close by it never is.
  const far = Math.min(1.25, Math.max(0.55, 1.35 - distance * 0.075));
  return side * side * far;
}

/** The hand needs this long to hide the phone or to take it out (s). */
export const HIDE_SECONDS = 0.26;
const FORGET = 0.13;

export interface Watch {
  /** 0 calm … 1 caught. */
  suspicion: number;
  /** 0 hidden … 1 in front of the face. */
  phone: number;
  /** Where the phone is going. */
  wanted: boolean;
}
export const newWatch = (): Watch => ({
  suspicion: 0,
  phone: 0,
  wanted: false,
});

/**
 * One step of time. True at the moment the player is caught. `forget`: how fast
 * suspicion falls (per s).
 */
export function tickWatch(
  w: Watch,
  dt: number,
  seen: number,
  eyes: number,
  forget = FORGET,
): boolean {
  const go = dt / HIDE_SECONDS;
  w.phone = w.wanted ? Math.min(1, w.phone + go) : Math.max(0, w.phone - go);
  if (seen > 0.02 && w.phone > 0.15) {
    w.suspicion += seen * eyes * (0.45 + 0.55 * w.phone) * dt;
    if (w.suspicion >= 1) {
      w.suspicion = 1;
      return true;
    }
  } else
    // Eyes on an honest face calm down quicker than a back does.
    w.suspicion = Math.max(
      0,
      w.suspicion - forget * (seen > 0.3 ? 1.5 : 1) * dt,
    );
  return false;
}

/** The longer the phone stays out without a break, the more each point counts. */
export const NERVE_STEP = 3.2,
  NERVE_TOP = 4;
export const nerve = (secondsOut: number) =>
  Math.min(NERVE_TOP, 1 + Math.floor(secondsOut / NERVE_STEP));
/** Share of the points of this class that stays after being caught. */
export const KEPT = 0.5;
/** So often the phone may be seen: the second time ends the class. */
export const LIVES = 2;

export const starsFor = (
  points: number,
  goals: readonly [number, number, number],
) => goals.filter((g) => points >= g).length;
