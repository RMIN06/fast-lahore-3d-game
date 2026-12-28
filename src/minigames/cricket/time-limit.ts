// Nobody dawdles: whoever sets the field or chooses the ball has so long for
// it. At zero the field stands as it is and the bowler runs in. Pure logic; the
// game says when it runs (not in the pause, not while the teams walk in).

/** Seconds from the moment the bowler could begin. */
export const LIMITS = {
  /** Before an over: a new bowler looks at his whole field. */
  over: 20,
  /** Between two balls, as long as nothing is changed. */
  ball: 8,
  /** Another ball or another ready field. */
  change: 12,
  /** The plan of the field is open: as long as before an over. */
  plan: 20,
} as const;
/** From here on it warns (s). */
export const HURRY_UP = 5;

export class TimeLimit {
  limit: number = LIMITS.over;
  /** Seconds of it that are gone; goes on after zero. */
  spent = 0;

  begin(firstOfOver: boolean) {
    this.limit = firstOfOver ? LIMITS.over : LIMITS.ball;
    this.spent = 0;
  }
  /** Something is changed: a little more time, once, and never after zero. */
  more(what: 'change' | 'plan') {
    if (!this.over) this.limit = Math.max(this.limit, LIMITS[what]);
  }
  run(dt: number) {
    this.spent += dt;
  }
  /** What the clock of the host says; the longer limit is the newer one. */
  hear(left: number, limit: number) {
    this.limit = Math.max(this.limit, limit);
    this.spent = limit - left;
  }
  get left() {
    return Math.max(0, this.limit - this.spent);
  }
  get over() {
    return this.spent >= this.limit;
  }
  get hurries() {
    return this.left <= HURRY_UP;
  }
}
