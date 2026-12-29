import type { Play } from './play';

// The few seconds of a match that everybody remembers: a clean six, a catch at
// full stretch, a run-out by a foot. Whoever plays alone sees them slowly. With
// friends the clock is the same for all, so there it stays at normal speed.

export type Moment = 'six' | 'catch' | 'runout';

/** How fast time goes then, and how long it stays so after it is decided (s). */
const PACE: Record<Moment, number> = { six: 0.3, catch: 0.34, runout: 0.3 };
const TAIL: Record<Moment, number> = { six: 0.42, catch: 0.5, runout: 0.75 };
/** It begins so long before (s of the ball). */
const BEFORE = { catch: 0.3, runout: 0.24 };
/** Nearer than this to the line it is close (m). */
const CLOSE = 2.4;
/** Never longer than this, whatever happens (s). */
const MOST = 2.2;

/**
 * Is one just coming? `undefined`: an ordinary piece of play. A catch counts at
 * full stretch only: whether he holds it is not given away.
 */
export function momentOf(play: Play, crease: number): Moment | undefined {
  if (play.phase !== 'live') return undefined;
  const left = play.due - play.t;
  if (play.stroke?.sure === 6 && play.t - play.hitAt < 0.05) return 'six';
  if (play.holder < 0 && play.catching && play.diving && left < BEFORE.catch)
    return 'catch';
  if (play.flying && left < BEFORE.runout)
    for (const r of play.runners) {
      const way = Math.abs(r.end * crease - r.x);
      if (r.end === play.flying && r.v > 1 && way < CLOSE) return 'runout';
    }
  return undefined;
}

export class Moments {
  /** What is seen slowly now. */
  now: Moment | undefined;
  private rate = 1;
  private left = 0;
  private age = 0;
  /** The ball that has had its moment already. */
  private had: Play | undefined;

  /** How much of `dt` the match may use. */
  step(dt: number, play: Play, crease: number): number {
    if (this.had !== play) {
      const m = momentOf(play, crease);
      if (m) {
        this.had = play;
        this.now = m;
        this.left = TAIL[m];
        this.age = 0;
      }
    }
    if (this.now) {
      this.age += dt;
      const open =
        this.now !== 'six' && play.phase === 'live' && this.had === play
          ? play.holder < 0 || play.flying !== 0
          : false;
      if (!open) this.left -= dt;
      if (this.left <= 0 || this.age > MOST) this.now = undefined;
    }
    const to = this.now ? PACE[this.now] : 1;
    // Into it at once, out of it softly.
    this.rate += (to - this.rate) * Math.min(1, dt * (to < this.rate ? 26 : 7));
    if (!this.now && this.rate > 0.985) this.rate = 1;
    return dt * this.rate;
  }
  stop() {
    this.now = undefined;
    this.rate = 1;
  }
}
